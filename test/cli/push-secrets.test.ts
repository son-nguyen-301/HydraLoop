// Acceptance tests for HL-216 items 8 and 9: hydraloop push scans the branch for real tokens
// before git push. The cases come from .hydraloop/specs/HL-216/spec.md.
//
// Item 8 uses a fake git runner that records each call and answers from a script. Item 9 runs
// real git against a bare remote in a temp folder, so no test touches the network or GitHub.
// Every token-shaped string is built at run time, so this file holds no token shape.
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { defaultRegistry } from '../../src/cli/commands.js'
import type { GitResult, GitRun, PushDeps } from '../../src/cli/commands/push.js'
import { runCli } from '../../src/cli/run.js'
import type { CliIo } from '../../src/cli/run.js'
import type { Env } from '../../src/core/env.js'

const execFileAsync = promisify(execFile)

const HEAD_ARGS = ['symbolic-ref', '--quiet', '--short', 'HEAD']
const pushArgs = (branch: string): string[] => [
  'push',
  '-u',
  'origin',
  `refs/heads/${branch}:refs/heads/${branch}`,
]
const branchArgs = (branch: string): string[] => [
  'rev-parse',
  '--verify',
  '--quiet',
  `refs/heads/${branch}^{commit}`,
]
const fromArgs = (base: string): string[] => [
  'rev-parse',
  '--verify',
  '--quiet',
  `refs/remotes/origin/${base}^{commit}`,
]
const FORMAT_ARGS = ['rev-parse', '--show-object-format']
const diffArgs = (from: string, branch: string): string[] => [
  '-c',
  'core.quotePath=true',
  'diff',
  '--no-color',
  '--no-ext-diff',
  '--no-textconv',
  '--no-relative',
  '-M',
  '-U0',
  '--src-prefix=a/',
  '--dst-prefix=b/',
  from,
  `refs/heads/${branch}`,
  '--',
]

/** The empty tree in a sha1 repo and in a sha256 repo. */
const EMPTY_SHA1 = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'
const EMPTY_SHA256 = '6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321'

const PROTECTED = 'hydraloop: USAGE: push refused: the branch is main or the default branch.\n'
const found = (path: string, line: number, kind: string, more = ''): string =>
  `hydraloop: USAGE: push refused (real-token): ${path} line ${line} holds what looks like a real token (${kind}).${more}\n`
const noDiff = (branch: string): string =>
  `hydraloop: USAGE: push refused: cannot read the diff of ${branch} for the token scan.\n`

/** The smallest good hydraloop.yaml: the prefix is hl, from id HL. */
const BASIC = 'repo: acme/widgets\nowner: acme\nid: HL\n'

// ---------------------------------------------------------------- tokens

const ALNUM = 'aB3dE5fG7hJ9kM2nP4qR6sT8uV0wZ1cL'
const mixed = (n: number): string => ALNUM.repeat(Math.ceil(n / ALNUM.length)).slice(0, n)
/** A classic GitHub token, put together at run time. */
const ghToken = (): string => ['ghp', mixed(36)].join('_')
/** A placeholder: ghp_ and 36 x. */
const ghPlaceholder = (): string => ['ghp', 'x'.repeat(36)].join('_')
const skKey = (): string => ['sk', mixed(24)].join('-')
const slackToken = (): string => ['xoxb', '1234567890', mixed(12)].join('-')
const awsKey = (): string => ['AK', 'IA', 'Q3R7T2W9Z4K8M1P6'].join('')
const hexKey = (): string => ['API', 'KEY='].join('_') + '0123456789abcdef'.repeat(2)

// ---------------------------------------------------------------- temp folders

const folders: string[] = []

afterEach(async () => {
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function tempRoot(name: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), `hl-216-${name}-`))
  folders.push(root)
  return root
}

// ---------------------------------------------------------------- fakes

interface FakeIo extends CliIo {
  out: string
  err: string
}

function fakeIo(): FakeIo {
  const io: FakeIo = {
    out: '',
    err: '',
    stdout(text: string) {
      io.out += text
    },
    stderr(text: string) {
      io.err += text
    },
  }
  return io
}

interface GitCall {
  args: string[]
  cwd: string
}

type Answer = GitResult | Error

interface Script {
  /** symbolic-ref. */
  head?: Answer
  /** rev-parse of refs/heads/<B>. */
  branch?: Answer
  /** rev-parse of refs/remotes/origin/<base>. */
  from?: Answer
  /** rev-parse --show-object-format. */
  format?: Answer
  /** The diff. */
  diff?: Answer
  /** push, one answer per try. */
  pushes?: Answer[]
}

/** A git runner that records each call and answers from the script; code 99 when unscripted. */
function fakeGit(script: Script): { run: GitRun; calls: GitCall[] } {
  const calls: GitCall[] = []
  const pushes = [...(script.pushes ?? [])]
  const run: GitRun = (args, cwd) => {
    calls.push({ args: [...args], cwd })
    let answer: Answer | undefined
    const last = args[args.length - 1] ?? ''
    if (args[0] === 'symbolic-ref') {
      answer = script.head
    } else if (args[0] === 'push') {
      answer = pushes.shift()
    } else if (args[0] === 'rev-parse' && last.startsWith('refs/heads/')) {
      answer = script.branch
    } else if (args[0] === 'rev-parse' && last.startsWith('refs/remotes/')) {
      answer = script.from
    } else if (args[0] === 'rev-parse' && last === '--show-object-format') {
      answer = script.format
    } else if (args.includes('diff')) {
      answer = script.diff
    }
    if (answer === undefined) {
      return Promise.resolve({ code: 99, stdout: '', stderr: 'fake git: no answer\n' })
    }
    if (answer instanceof Error) {
      return Promise.reject(answer)
    }
    return Promise.resolve(answer)
  }
  return { run, calls }
}

const ok = (stdout = ''): GitResult => ({ code: 0, stdout, stderr: '' })
const failed = (code: number, stderr = '', stdout = ''): GitResult => ({ code, stdout, stderr })
const onBranch = (name: string): GitResult => ok(`${name}\n`)
/** A rev-parse that found the commit. */
const commit = (): GitResult => ok('0123456789abcdef0123456789abcdef01234567\n')

interface FakeFile {
  path: string
  added?: string[]
  removed?: string[]
  /** The first new line number. Default 1. */
  start?: number
}

/** A git diff -U0 for these files, as git prints it. */
function diffOf(files: FakeFile[]): string {
  const out: string[] = []
  for (const file of files) {
    const added = file.added ?? []
    const removed = file.removed ?? []
    const start = file.start ?? 1
    out.push(`diff --git a/${file.path} b/${file.path}`, 'index 1111111..2222222 100644')
    out.push(`--- a/${file.path}`, `+++ b/${file.path}`)
    out.push(`@@ -${start},${removed.length} +${start},${added.length} @@`)
    out.push(...removed.map((line) => `-${line}`), ...added.map((line) => `+${line}`))
  }
  return out.length === 0 ? '' : `${out.join('\n')}\n`
}

/** The script of a clean branch hl/1-a: it exists, origin/main exists, the diff is clean. */
function clean(extra: Script = {}): Script {
  return {
    head: onBranch('hl/1-a'),
    branch: commit(),
    from: commit(),
    diff: ok(diffOf([{ path: 'src/a.ts', added: ['const a = 1'] }])),
    pushes: [ok()],
    ...extra,
  }
}

interface Ran {
  code: number
  out: string
  err: string
  dir: string
  calls: GitCall[]
  pushes: string[][]
}

async function place(yaml: string): Promise<{ dir: string; env: Env; userHome: string }> {
  const root = await tempRoot('push')
  const dir = join(root, 'repo')
  const home = join(root, 'home')
  const userHome = join(root, 'user')
  await Promise.all([mkdir(dir), mkdir(home), mkdir(userHome)])
  await writeFile(join(dir, 'hydraloop.yaml'), yaml)
  return { dir, env: { CLAUDE_CODE_REMOTE: 'true', HYDRALOOP_HOME: home }, userHome }
}

async function run(argv: string[], script: Script, yaml: string = BASIC): Promise<Ran> {
  const { dir, env, userHome } = await place(yaml)
  const git = fakeGit(script)
  const deps: PushDeps = {
    cwd: () => dir,
    env,
    userHome,
    git: git.run,
    sleep: () => Promise.resolve(),
  }
  const io = fakeIo()
  const code = await runCli(argv, { registry: defaultRegistry(deps), version: '9.9.9', io })
  return {
    code,
    out: io.out,
    err: io.err,
    dir,
    calls: git.calls,
    pushes: git.calls.filter((call) => call.args[0] === 'push').map((call) => call.args),
  }
}

/** The args of each call, in order. */
const argsOf = (ran: Ran): string[][] => ran.calls.map((call) => call.args)

const MAIN = 'refs/remotes/origin/main'

// ---------------------------------------------------------------- item 8

describe('item 8: the scan calls', () => {
  it('come after symbolic-ref and before the push, in order, with the exact args', async () => {
    const ran = await run(['push'], clean())

    expect(ran.code).toBe(0)
    expect(ran.out).toBe('pushed hl/1-a to origin\n')
    expect(ran.err).toBe('')
    expect(ran.calls).toEqual([
      { args: HEAD_ARGS, cwd: ran.dir },
      { args: branchArgs('hl/1-a'), cwd: ran.dir },
      { args: fromArgs('main'), cwd: ran.dir },
      { args: diffArgs(MAIN, 'hl/1-a'), cwd: ran.dir },
      { args: pushArgs('hl/1-a'), cwd: ran.dir },
    ])
  })

  it('with --branch there is no symbolic-ref call, and the JSON result does not change', async () => {
    const ran = await run(['push', '--json', '--branch', 'hl/7-x'], clean())

    expect(ran.code).toBe(0)
    expect(ran.err).toBe('')
    expect(argsOf(ran)).toEqual([
      branchArgs('hl/7-x'),
      fromArgs('main'),
      diffArgs(MAIN, 'hl/7-x'),
      pushArgs('hl/7-x'),
    ])
    expect(JSON.parse(ran.out)).toEqual({
      ok: true,
      text: 'pushed hl/7-x to origin',
      data: { branch: 'hl/7-x', remote: 'origin', args: pushArgs('hl/7-x'), tries: 1 },
    })
  })

  it('a branch refused by the HL-215 checks makes no scan call', async () => {
    const main = await run(['push'], clean({ head: onBranch('main') }))
    const prefix = await run(['push', '--branch', 'feature/x'], clean())
    // Built at run time: checkCommand refuses this branch name as real-token.
    const tokenBranch = await run(
      ['push', '--branch', `hl/${['ghp', 'a'.repeat(36)].join('_')}`],
      clean(),
    )

    expect(main.code).toBe(23)
    expect(main.err).toBe(PROTECTED)
    expect(argsOf(main)).toEqual([HEAD_ARGS])
    expect(prefix.code).toBe(23)
    expect(prefix.calls).toEqual([])
    expect(tokenBranch.code).toBe(23)
    expect(tokenBranch.err).toBe(
      'hydraloop: USAGE: push refused (real-token): the command holds what looks like a real GitHub token.\n',
    )
    expect(tokenBranch.calls).toEqual([])
  })
})

describe('item 8: a token in an added line', () => {
  it('refuses with the path and line, exit 23, and no push', async () => {
    const diff = diffOf([
      { path: 'README.md', added: ['# Title'] },
      {
        path: 'src/app.ts',
        start: 5,
        removed: ['const t = ""'],
        added: ['const a = 1', `const t = '${ghToken()}'`],
      },
    ])
    const ran = await run(['push'], clean({ diff: ok(diff) }))

    expect(ran.code).toBe(23)
    expect(ran.out).toBe('')
    expect(ran.err).toBe(found('src/app.ts', 6, 'github-token'))
    expect(ran.pushes).toEqual([])
    expect(argsOf(ran)).toEqual([
      HEAD_ARGS,
      branchArgs('hl/1-a'),
      fromArgs('main'),
      diffArgs(MAIN, 'hl/1-a'),
    ])
  })

  it('the refusal never holds the token', async () => {
    const token = ghToken()
    const ran = await run(['push'], clean({ diff: ok(diffOf([{ path: '.env', added: [token] }])) }))

    expect(ran.code).toBe(23)
    expect(ran.err).not.toContain(token)
    expect(ran.err).not.toContain(token.slice(-12))
  })

  const kinds: [string, string][] = [
    [ghToken(), 'github-token'],
    [skKey(), 'sk-key'],
    [slackToken(), 'slack-token'],
    [awsKey(), 'aws-key'],
    [hexKey(), 'named-hex'],
  ]
  for (const [text, kind] of kinds) {
    it(`names the kind ${kind}`, async () => {
      const diff = diffOf([{ path: 'config/app.env', start: 3, added: [text] }])
      const ran = await run(['push'], clean({ diff: ok(diff) }))

      expect(ran.code).toBe(23)
      expect(ran.err).toBe(found('config/app.env', 3, kind))
      expect(ran.pushes).toEqual([])
    })
  }

  it('a second and third finding add " 2 more found."', async () => {
    const diff = diffOf([
      { path: 'a.txt', added: ['clean', ghToken()] },
      { path: 'b.txt', added: [awsKey(), skKey()] },
    ])
    const ran = await run(['push'], clean({ diff: ok(diff) }))

    expect(ran.code).toBe(23)
    expect(ran.err).toBe(found('a.txt', 2, 'github-token', ' 2 more found.'))
    expect(ran.pushes).toEqual([])
  })

  it('a second finding adds " 1 more found."', async () => {
    const diff = diffOf([{ path: 'a.txt', added: [awsKey(), ghToken()] }])
    const ran = await run(['push'], clean({ diff: ok(diff) }))

    expect(ran.code).toBe(23)
    expect(ran.err).toBe(found('a.txt', 1, 'aws-key', ' 1 more found.'))
  })

  it('a quoted path is shown as git gives it', async () => {
    const diff = [
      'diff --git "a/sp\\303\\251cial.env" "b/sp\\303\\251cial.env"',
      'new file mode 100644',
      '--- /dev/null',
      '+++ "b/sp\\303\\251cial.env"',
      '@@ -0,0 +1 @@',
      `+${ghToken()}`,
      '',
    ].join('\n')
    const ran = await run(['push'], clean({ diff: ok(diff) }))

    expect(ran.code).toBe(23)
    expect(ran.err).toBe(found('"sp\\303\\251cial.env"', 1, 'github-token'))
  })
})

describe('item 8: what pushes', () => {
  it('a placeholder pushes', async () => {
    const diff = diffOf([{ path: '.env.example', added: [`GH_TOKEN=${ghPlaceholder()}`] }])
    const ran = await run(['push'], clean({ diff: ok(diff) }))

    expect(ran.code).toBe(0)
    expect(ran.out).toBe('pushed hl/1-a to origin\n')
    expect(ran.pushes).toEqual([pushArgs('hl/1-a')])
  })

  it('a token only on a removed line pushes', async () => {
    const diff = diffOf([
      { path: '.env', removed: [`GH_TOKEN=${ghToken()}`], added: ['GH_TOKEN='] },
    ])
    const ran = await run(['push'], clean({ diff: ok(diff) }))

    expect(ran.code).toBe(0)
    expect(ran.pushes).toEqual([pushArgs('hl/1-a')])
  })

  it('an empty diff pushes', async () => {
    const ran = await run(['push'], clean({ diff: ok('') }))

    expect(ran.code).toBe(0)
    expect(ran.pushes).toEqual([pushArgs('hl/1-a')])
  })
})

describe('item 8: no local branch', () => {
  for (const branch of [failed(1), failed(128, 'fatal: Needed a single revision\n')]) {
    it(`rev-parse exit ${branch.code} skips the diff and goes to the push`, async () => {
      const ran = await run(['push', '--branch', 'hl/1-a'], clean({ branch }))

      expect(ran.code).toBe(0)
      expect(argsOf(ran)).toEqual([branchArgs('hl/1-a'), pushArgs('hl/1-a')])
    })
  }

  it('git push then fails on the full refspec with exit 21', async () => {
    const ran = await run(
      ['push', '--branch', 'hl/1-a'],
      clean({
        branch: failed(1),
        pushes: [failed(1, 'error: src refspec refs/heads/hl/1-a does not match any\n')],
      }),
    )

    expect(ran.code).toBe(21)
    expect(argsOf(ran)).toEqual([branchArgs('hl/1-a'), pushArgs('hl/1-a')])
  })
})

describe('item 8: no origin/<base>', () => {
  it('a sha1 repo diffs from the empty tree', async () => {
    const ran = await run(
      ['push', '--branch', 'hl/1-a'],
      clean({ from: failed(1), format: ok('sha1\n') }),
    )

    expect(ran.code).toBe(0)
    expect(ran.calls).toEqual([
      { args: branchArgs('hl/1-a'), cwd: ran.dir },
      { args: fromArgs('main'), cwd: ran.dir },
      { args: FORMAT_ARGS, cwd: ran.dir },
      { args: diffArgs(EMPTY_SHA1, 'hl/1-a'), cwd: ran.dir },
      { args: pushArgs('hl/1-a'), cwd: ran.dir },
    ])
  })

  it('a sha256 repo diffs from the sha256 empty tree', async () => {
    const ran = await run(
      ['push', '--branch', 'hl/1-a'],
      clean({ from: failed(1), format: ok('sha256\n') }),
    )

    expect(ran.code).toBe(0)
    expect(argsOf(ran)).toEqual([
      branchArgs('hl/1-a'),
      fromArgs('main'),
      FORMAT_ARGS,
      diffArgs(EMPTY_SHA256, 'hl/1-a'),
      pushArgs('hl/1-a'),
    ])
  })

  it('the format is trimmed', async () => {
    const ran = await run(
      ['push', '--branch', 'hl/1-a'],
      clean({ from: failed(128), format: ok('  sha256 \n\n') }),
    )

    expect(argsOf(ran)).toContainEqual(diffArgs(EMPTY_SHA256, 'hl/1-a'))
  })

  it('a format call that fails uses the sha1 empty tree, even when it prints sha256', async () => {
    const ran = await run(
      ['push', '--branch', 'hl/1-a'],
      clean({ from: failed(1), format: failed(129, 'error: unknown option\n', 'sha256\n') }),
    )

    expect(ran.code).toBe(0)
    expect(argsOf(ran)).toContainEqual(diffArgs(EMPTY_SHA1, 'hl/1-a'))
  })

  it('a token in the whole new branch is refused', async () => {
    const diff = diffOf([{ path: 'hydraloop.yaml', added: [`# ${ghToken()}`] }])
    const ran = await run(
      ['push', '--branch', 'hl/1-a'],
      clean({ from: failed(1), format: ok('sha1\n'), diff: ok(diff) }),
    )

    expect(ran.code).toBe(23)
    expect(ran.err).toBe(found('hydraloop.yaml', 1, 'github-token'))
    expect(ran.pushes).toEqual([])
  })
})

describe('item 8: the base', () => {
  it('base: hl/release reads origin/hl/release', async () => {
    const ran = await run(['push', '--branch', 'hl/1-a'], clean(), `${BASIC}base: hl/release\n`)

    expect(ran.code).toBe(0)
    expect(argsOf(ran)).toEqual([
      branchArgs('hl/1-a'),
      fromArgs('hl/release'),
      diffArgs('refs/remotes/origin/hl/release', 'hl/1-a'),
      pushArgs('hl/1-a'),
    ])
  })

  it('base: default-branch reads origin/main', async () => {
    const ran = await run(['push', '--branch', 'hl/1-a'], clean(), `${BASIC}base: default-branch\n`)

    expect(argsOf(ran)).toEqual([
      branchArgs('hl/1-a'),
      fromArgs('main'),
      diffArgs(MAIN, 'hl/1-a'),
      pushArgs('hl/1-a'),
    ])
  })
})

describe('item 8: scan calls that fail', () => {
  for (const diff of [failed(128, 'fatal: bad revision\n'), failed(1, 'fatal: SECRET123\n')]) {
    it(`a diff exit ${diff.code} refuses with the fixed line and no push`, async () => {
      const ran = await run(['push'], clean({ diff }))

      expect(ran.code).toBe(23)
      expect(ran.out).toBe('')
      expect(ran.err).toBe(noDiff('hl/1-a'))
      expect(ran.err).not.toContain('SECRET123')
      expect(ran.pushes).toEqual([])
    })
  }

  const rejects: [string, Script][] = [
    ['the branch call', { branch: new Error('spawn git ENOENT') }],
    ['the origin call', { from: new Error('spawn git ENOENT') }],
    ['the format call', { from: failed(1), format: new Error('spawn git ENOENT') }],
    ['the diff call', { diff: new Error('spawn git ENOENT') }],
  ]
  for (const [name, script] of rejects) {
    it(`a runner that rejects on ${name} gives exit 22 and no push`, async () => {
      const ran = await run(['push'], clean(script))

      expect(ran.code).toBe(22)
      expect(ran.out).toBe('')
      expect(ran.err).toBe('hydraloop: INTERNAL: spawn git ENOENT\n')
      expect(ran.pushes).toEqual([])
    })
  }
})

// ---------------------------------------------------------------- item 9

describe('item 9: real git with a local bare remote', () => {
  interface RealRepo {
    work: string
    remote: string
    env: NodeJS.ProcessEnv
    userHome: string
    hydraHome: string
  }

  /** Runs git for the test's own setup and checks, with no user or system config. */
  async function git(env: NodeJS.ProcessEnv, args: string[]): Promise<string> {
    const { stdout } = await execFileAsync('git', args, { env })
    return stdout.trim()
  }

  /** A bare remote, and a clone of it with one commit on the first branch. */
  async function realRepo(first = 'main', files: Record<string, string> = {}): Promise<RealRepo> {
    const root = await tempRoot('git')
    const home = join(root, 'home')
    const hooks = join(root, 'hooks')
    const userHome = join(root, 'user')
    const hydraHome = join(root, 'hydra')
    const remote = join(root, 'remote.git')
    const work = join(root, 'work')
    await Promise.all([mkdir(home), mkdir(hooks), mkdir(userHome), mkdir(hydraHome)])
    const env: NodeJS.ProcessEnv = {
      PATH: process.env.PATH,
      HOME: home,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_TERMINAL_PROMPT: '0',
    }
    await git(env, ['init', '--bare', '--initial-branch=main', remote])
    await git(env, ['clone', remote, work])
    // The product's default runner uses process.env, so everything that matters is set in the
    // repo itself, where it wins over the user's global config.
    const local: [string, string][] = [
      ['user.name', 'HydraLoop Test'],
      ['user.email', 'test@example.invalid'],
      ['commit.gpgsign', 'false'],
      ['push.gpgSign', 'false'],
      ['push.negotiate', 'false'],
      ['core.hooksPath', hooks],
    ]
    for (const [key, value] of local) {
      await git(env, ['-C', work, 'config', key, value])
    }
    await git(env, ['-C', work, 'symbolic-ref', 'HEAD', `refs/heads/${first}`])
    const repo = { work, remote, env, userHome, hydraHome }
    await commitFiles(repo, { 'hydraloop.yaml': BASIC, ...files }, 'first')
    return repo
  }

  async function commitFiles(
    repo: RealRepo,
    files: Record<string, string>,
    message: string,
  ): Promise<void> {
    for (const [name, text] of Object.entries(files)) {
      await writeFile(join(repo.work, name), text)
      await git(repo.env, ['-C', repo.work, 'add', name])
    }
    await git(repo.env, ['-C', repo.work, 'commit', '-m', message])
  }

  /** Pushes main to the bare remote, as setup, so origin/main exists. */
  async function publishMain(repo: RealRepo): Promise<void> {
    await git(repo.env, ['-C', repo.work, 'push', 'origin', 'refs/heads/main:refs/heads/main'])
  }

  async function realPush(repo: RealRepo): Promise<{ code: number; out: string; err: string }> {
    const io = fakeIo()
    const registry = defaultRegistry({
      cwd: () => repo.work,
      env: { CLAUDE_CODE_REMOTE: 'true', HYDRALOOP_HOME: repo.hydraHome },
      userHome: repo.userHome,
    })
    const code = await runCli(['push'], { registry, version: '9.9.9', io })
    return { code, out: io.out, err: io.err }
  }

  async function remoteRefs(repo: RealRepo): Promise<string[]> {
    const text = await git(repo.env, [
      '--git-dir',
      repo.remote,
      'for-each-ref',
      '--format=%(refname)',
    ])
    return text === '' ? [] : text.split('\n')
  }

  it('a branch that adds a file with a token exits 23 and the remote gets no branch', async () => {
    const repo = await realRepo()
    await publishMain(repo)
    await git(repo.env, ['-C', repo.work, 'checkout', '-b', 'hl/1-a'])
    await commitFiles(repo, { 'app.env': `MODE=dev\nGH_TOKEN=${ghToken()}\n` }, 'add env')

    const ran = await realPush(repo)

    expect(ran).toEqual({ code: 23, out: '', err: found('app.env', 2, 'github-token') })
    expect(await remoteRefs(repo)).toEqual(['refs/heads/main'])
  }, 30000)

  it('a branch that adds a placeholder pushes', async () => {
    const repo = await realRepo()
    await publishMain(repo)
    await git(repo.env, ['-C', repo.work, 'checkout', '-b', 'hl/1-a'])
    await commitFiles(repo, { '.env.example': `GH_TOKEN=${ghPlaceholder()}\n` }, 'add example')

    const ran = await realPush(repo)

    expect(ran).toEqual({ code: 0, out: 'pushed hl/1-a to origin\n', err: '' })
    expect(await remoteRefs(repo)).toEqual(['refs/heads/hl/1-a', 'refs/heads/main'])
  }, 30000)

  it('with origin/main holding a token line, a branch that adds other lines pushes', async () => {
    const repo = await realRepo('main', { 'old.env': `GH_TOKEN=${ghToken()}\n` })
    await publishMain(repo)
    await git(repo.env, ['-C', repo.work, 'checkout', '-b', 'hl/1-a'])
    await commitFiles(repo, { 'notes.txt': 'plain notes\n' }, 'add notes')

    const ran = await realPush(repo)

    expect(ran).toEqual({ code: 0, out: 'pushed hl/1-a to origin\n', err: '' })
    expect(await remoteRefs(repo)).toEqual(['refs/heads/hl/1-a', 'refs/heads/main'])
  }, 30000)

  it('with no origin/main, a branch whose first commit holds a token exits 23', async () => {
    const repo = await realRepo('hl/1-a', { 'secret.txt': `${awsKey()}\n` })

    const ran = await realPush(repo)

    expect(ran).toEqual({ code: 23, out: '', err: found('secret.txt', 1, 'aws-key') })
    expect(await remoteRefs(repo)).toEqual([])
  }, 30000)

  it('with no origin/main, a clean first commit pushes', async () => {
    const repo = await realRepo('hl/1-a', { 'notes.txt': 'plain notes\n' })

    const ran = await realPush(repo)

    expect(ran).toEqual({ code: 0, out: 'pushed hl/1-a to origin\n', err: '' })
    expect(await remoteRefs(repo)).toEqual(['refs/heads/hl/1-a'])
  }, 30000)
})
