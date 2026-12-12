// Acceptance tests for HL-215 items 1 to 10: hydraloop push, run through runCli and
// defaultRegistry(deps) with a fake CliIo.
// The cases come from .hydraloop/specs/HL-215/spec.md.
//
// Items 1 to 8 and 10 use a fake git runner that records each call and answers from a
// script, and a fake sleep that records each wait. Item 9 runs real git against a bare
// remote in a temp folder, so no test touches the network or GitHub.
//
// Every run passes its own cloud env (so no global config is read) and its folder through
// deps.cwd. Each test makes fresh temp folders and removes them after.
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { defaultRegistry } from '../../src/cli/commands.js'
import { pushCommand } from '../../src/cli/commands/push.js'
import type { GitResult, GitRun, PushDeps } from '../../src/cli/commands/push.js'
import { runCli } from '../../src/cli/run.js'
import type { CliIo } from '../../src/cli/run.js'
import type { Env } from '../../src/core/env.js'

const execFileAsync = promisify(execFile)

const SUMMARY = 'push the task branch to origin'
const BRANCH_FLAGS = '--branch <name>'
const BRANCH_DESCRIPTION = 'the branch to push (default: the current branch)'

const HEAD_ARGS = ['symbolic-ref', '--quiet', '--short', 'HEAD']
/** The push args: the full refspec, so git pushes only the local branch, never a tag. */
const pushArgs = (branch: string): string[] => [
  'push',
  '-u',
  'origin',
  `refs/heads/${branch}:refs/heads/${branch}`,
]
/** The HL-216 token scan calls before the push: the branch, origin/main, the diff. */
const scanArgs = (branch: string): string[][] => [
  ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}^{commit}`],
  ['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main^{commit}'],
  [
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
    'refs/remotes/origin/main',
    `refs/heads/${branch}`,
    '--',
  ],
]

const NO_BRANCH = 'hydraloop: USAGE: push refused: no branch is checked out; pass --branch.\n'
const PROTECTED = 'hydraloop: USAGE: push refused: the branch is main or the default branch.\n'
const noPrefix = (prefix: string): string =>
  `hydraloop: USAGE: push refused: the branch does not start with ${prefix}/.\n`
const notPlain = (prefix: string): string =>
  `hydraloop: USAGE: push refused: the branch name after ${prefix}/ must be one part of letters, digits, dots, dashes and underscores.\n`
const pushFailed = (tries: number, exit: number, detail: string): string =>
  `hydraloop: GITHUB_ERROR: git push failed after ${tries} ${tries === 1 ? 'try' : 'tries'} (exit ${exit}): ${detail}\n`

/** The smallest good hydraloop.yaml: the prefix is hl, from id HL. */
const BASIC = 'repo: acme/widgets\nowner: acme\nid: HL\n'

/** The network list from the spec, as written there. */
const NETWORK = [
  'could not resolve host',
  'failed to connect',
  'connection timed out',
  'operation timed out',
  'connection reset',
  'connection refused',
  'the remote end hung up unexpectedly',
  'rpc failed',
  'early eof',
  'unexpected disconnect',
  'gnutls_handshake',
  'ssl_error_syscall',
  'the requested url returned error: 502',
  'the requested url returned error: 503',
  'the requested url returned error: 504',
]

const RESOLVE_LINE =
  "fatal: unable to access 'https://github.com/acme/widgets.git/': Could not resolve host: github.com"

const folders: string[] = []

afterEach(async () => {
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

/** A fresh temp root, removed after the test. */
async function tempRoot(name: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), `hl-215-${name}-`))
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

/** One recorded git call. */
interface GitCall {
  args: string[]
  cwd: string
}

/** What the fake git gives for one call: a result, or an Error to reject with. */
type Answer = GitResult | Error

interface Script {
  /** The answer to symbolic-ref. */
  head?: Answer
  /** The answers to push, one per try, in order. */
  pushes?: Answer[]
  /** The answer to rev-parse of refs/heads/<branch> (HL-216 scan). */
  branch?: Answer
  /** The answer to rev-parse of refs/remotes/origin/<base> (HL-216 scan). */
  from?: Answer
  /** The answer to the diff (HL-216 scan). */
  diff?: Answer
}

interface FakeGit {
  run: GitRun
  calls: GitCall[]
}

/** A git runner that records each call and answers from the script. */
function fakeGit(script: Script): FakeGit {
  const calls: GitCall[] = []
  const pushes = [...(script.pushes ?? [])]
  const run: GitRun = (args, cwd) => {
    calls.push({ args: [...args], cwd })
    let answer: Answer | undefined
    if (args[0] === 'symbolic-ref') {
      answer = script.head
    } else if (args[0] === 'push') {
      answer = pushes.shift()
    } else if (args[0] === 'rev-parse' && args[3]?.startsWith('refs/heads/') === true) {
      answer = script.branch
    } else if (args[0] === 'rev-parse' && args[3]?.startsWith('refs/remotes/') === true) {
      answer = script.from
    } else if (args[2] === 'diff') {
      answer = script.diff
    }
    if (answer === undefined) {
      // Not a network error, so an unscripted call fails the run at once.
      return Promise.resolve({
        code: 99,
        stdout: '',
        stderr: `fake git: no answer for git ${args.join(' ')}\n`,
      })
    }
    if (answer instanceof Error) {
      return Promise.reject(answer)
    }
    return Promise.resolve(answer)
  }
  return { run, calls }
}

/** symbolic-ref's answer when the branch is checked out. */
const onBranch = (name: string): GitResult => ({ code: 0, stdout: `${name}\n`, stderr: '' })
/** A git call that worked. */
const okPush = (): GitResult => ({ code: 0, stdout: '', stderr: '' })
/** A git call that failed. */
const failed = (code: number, stderr: string): GitResult => ({ code, stdout: '', stderr })
/** A push that failed on the network. */
const networkFail = (): GitResult => failed(128, `${RESOLVE_LINE}\n`)
/** The scan answers: the branch exists, origin/main exists, the diff is empty. */
const SCAN: Script = { branch: okPush(), from: okPush(), diff: okPush() }

interface Ran {
  code: number
  out: string
  err: string
  /** The folder that holds hydraloop.yaml. */
  dir: string
  calls: GitCall[]
  /** The args of each push call. */
  pushes: string[][]
  waits: number[]
}

/** A temp repo folder with hydraloop.yaml, and the cloud env and user home to run in. */
async function place(yaml: string): Promise<{ dir: string; env: Env; userHome: string }> {
  const root = await tempRoot('push')
  const dir = join(root, 'repo')
  const home = join(root, 'home')
  const userHome = join(root, 'user')
  await Promise.all([mkdir(dir), mkdir(home), mkdir(userHome)])
  await writeFile(join(dir, 'hydraloop.yaml'), yaml)
  return { dir, env: { CLAUDE_CODE_REMOTE: 'true', HYDRALOOP_HOME: home }, userHome }
}

/** Runs the CLI on argv in a temp repo with the fake git and sleep. */
async function run(argv: string[], script: Script = {}, yaml: string = BASIC): Promise<Ran> {
  const { dir, env, userHome } = await place(yaml)
  const git = fakeGit(script)
  const waits: number[] = []
  const deps: PushDeps = {
    cwd: () => dir,
    env,
    userHome,
    git: git.run,
    sleep: (ms) => {
      waits.push(ms)
      return Promise.resolve()
    },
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
    waits,
  }
}

/** One JSON line on stdout, parsed. */
function oneJsonLine(out: string): unknown {
  expect(out.endsWith('\n')).toBe(true)
  const body = out.slice(0, -1)
  expect(body).not.toContain('\n')
  return JSON.parse(body) as unknown
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// True when one line of text holds the name, then later the summary.
function hasLine(text: string, name: string, summary: string): boolean {
  return new RegExp(`^\\s*${escape(name)}(?=\\s|$).*${escape(summary)}`, 'm').test(text)
}

// ---------------------------------------------------------------- items 1 to 3

describe('item 1: push on main is refused', () => {
  it('exits 23 with the one refusal line, empty stdout and no push call', async () => {
    const ran = await run(['push'], { head: onBranch('main'), pushes: [okPush()] })

    expect(ran.code).toBe(23)
    expect(ran.out).toBe('')
    expect(ran.err).toBe(PROTECTED)
    expect(ran.pushes).toEqual([])
    expect(ran.waits).toEqual([])
  })
})

describe('item 2: push on a task branch', () => {
  it('reads the branch, then runs git push -u origin <branch>, both in the config folder', async () => {
    const ran = await run(['push'], {
      ...SCAN,
      head: onBranch('hl/215-push-command'),
      pushes: [okPush()],
    })

    expect(ran.code).toBe(0)
    expect(ran.out).toBe('pushed hl/215-push-command to origin\n')
    expect(ran.err).toBe('')
    expect(ran.calls).toEqual([
      { args: HEAD_ARGS, cwd: ran.dir },
      ...scanArgs('hl/215-push-command').map((args) => ({ args, cwd: ran.dir })),
      { args: pushArgs('hl/215-push-command'), cwd: ran.dir },
    ])
    expect(ran.waits).toEqual([])
  })

  it('with --json, data is the branch, the remote, the args and one try', async () => {
    const ran = await run(['push', '--json'], {
      head: onBranch('hl/215-push-command'),
      pushes: [okPush()],
    })

    expect(ran.code).toBe(0)
    expect(ran.err).toBe('')
    expect(oneJsonLine(ran.out)).toEqual({
      ok: true,
      text: 'pushed hl/215-push-command to origin',
      data: {
        branch: 'hl/215-push-command',
        remote: 'origin',
        args: pushArgs('hl/215-push-command'),
        tries: 1,
      },
    })
  })

  it('trims the branch symbolic-ref prints', async () => {
    const ran = await run(['push'], {
      head: { code: 0, stdout: '  hl/1-a \n\n', stderr: '' },
      pushes: [okPush()],
    })

    expect(ran.code).toBe(0)
    expect(ran.out).toBe('pushed hl/1-a to origin\n')
    expect(ran.pushes).toEqual([pushArgs('hl/1-a')])
  })
})

describe('item 3: --branch', () => {
  it('pushes the named branch and makes no symbolic-ref call', async () => {
    const ran = await run(['push', '--branch', 'hl/7-x'], {
      ...SCAN,
      head: onBranch('main'),
      pushes: [okPush()],
    })

    expect(ran.code).toBe(0)
    expect(ran.out).toBe('pushed hl/7-x to origin\n')
    expect(ran.err).toBe('')
    expect(ran.calls).toEqual([
      ...scanArgs('hl/7-x').map((args) => ({ args, cwd: ran.dir })),
      { args: pushArgs('hl/7-x'), cwd: ran.dir },
    ])
  })

  it('takes the --branch=<name> form too', async () => {
    const ran = await run(['push', '--branch=hl/7-x'], { ...SCAN, pushes: [okPush()] })

    expect(ran.code).toBe(0)
    expect(ran.calls).toEqual([
      ...scanArgs('hl/7-x').map((args) => ({ args, cwd: ran.dir })),
      { args: pushArgs('hl/7-x'), cwd: ran.dir },
    ])
  })
})

// ---------------------------------------------------------------- item 4

describe('item 4: no branch checked out', () => {
  for (const head of [failed(1, ''), failed(128, 'fatal: not a git repository\n')]) {
    it(`symbolic-ref exit ${head.code} refuses with exit 23 and no push call`, async () => {
      const ran = await run(['push'], { head, pushes: [okPush()] })

      expect(ran.code).toBe(23)
      expect(ran.out).toBe('')
      expect(ran.err).toBe(NO_BRANCH)
      expect(ran.calls).toEqual([{ args: HEAD_ARGS, cwd: ran.dir }])
    })
  }
})

describe('item 4: protected branches', () => {
  it('main by --branch is refused, with no git call', async () => {
    const ran = await run(['push', '--branch', 'main'], { pushes: [okPush()] })

    expect(ran.code).toBe(23)
    expect(ran.out).toBe('')
    expect(ran.err).toBe(PROTECTED)
    expect(ran.calls).toEqual([])
  })

  it('the base name by --branch is refused (base: hl/release)', async () => {
    const ran = await run(
      ['push', '--branch', 'hl/release'],
      { pushes: [okPush()] },
      `${BASIC}base: hl/release\n`,
    )

    expect(ran.code).toBe(23)
    expect(ran.out).toBe('')
    expect(ran.err).toBe(PROTECTED)
    expect(ran.calls).toEqual([])
  })

  it('the base name as the current branch is refused (base: hl/release)', async () => {
    const ran = await run(
      ['push'],
      { head: onBranch('hl/release'), pushes: [okPush()] },
      `${BASIC}base: hl/release\n`,
    )

    expect(ran.code).toBe(23)
    expect(ran.err).toBe(PROTECTED)
    expect(ran.pushes).toEqual([])
  })

  it('a protected base wins over the prefix check (base: develop)', async () => {
    const ran = await run(
      ['push', '--branch', 'develop'],
      { pushes: [okPush()] },
      `${BASIC}base: develop\n`,
    )

    expect(ran.code).toBe(23)
    expect(ran.err).toBe(PROTECTED)
    expect(ran.calls).toEqual([])
  })

  it('with base set, another task branch still pushes', async () => {
    const ran = await run(
      ['push', '--branch', 'hl/1-a'],
      { pushes: [okPush()] },
      `${BASIC}base: hl/release\n`,
    )

    expect(ran.code).toBe(0)
    expect(ran.out).toBe('pushed hl/1-a to origin\n')
    expect(ran.pushes).toEqual([pushArgs('hl/1-a')])
  })

  it('base: default-branch adds no protected name: a task branch pushes, main is refused', async () => {
    const yaml = `${BASIC}base: default-branch\n`
    const task = await run(['push', '--branch', 'hl/1-a'], { pushes: [okPush()] }, yaml)
    const main = await run(['push', '--branch', 'main'], { pushes: [okPush()] }, yaml)

    expect(task.code).toBe(0)
    expect(task.out).toBe('pushed hl/1-a to origin\n')
    expect(task.pushes).toEqual([pushArgs('hl/1-a')])
    expect(main.code).toBe(23)
    expect(main.err).toBe(PROTECTED)
    expect(main.calls).toEqual([])
  })
})

describe('item 4: a branch without the prefix is refused', () => {
  // An empty --branch counts as given, and does not start with hl/.
  for (const branch of ['feature/x', 'hlx/1', 'hl', 'HL/1-a', '']) {
    it(`--branch ${JSON.stringify(branch)} exits 23 with no git call`, async () => {
      const ran = await run(['push', '--branch', branch], {
        head: onBranch('hl/1-a'),
        pushes: [okPush()],
      })

      expect(ran.code).toBe(23)
      expect(ran.out).toBe('')
      expect(ran.err).toBe(noPrefix('hl'))
      expect(ran.calls).toEqual([])
    })
  }

  it('the current branch feature/x is refused the same way', async () => {
    const ran = await run(['push'], { head: onBranch('feature/x'), pushes: [okPush()] })

    expect(ran.code).toBe(23)
    expect(ran.err).toBe(noPrefix('hl'))
    expect(ran.pushes).toEqual([])
  })
})

describe('item 4: the name after the prefix must be one plain part', () => {
  for (const branch of [
    'hl/',
    'hl/a:main',
    'hl/a/b',
    'hl/-f',
    'hl/+x',
    'hl/.x',
    'hl/_x',
    'hl/a..b',
    'hl/x.lock',
    'hl/x.',
    'hl/v1.0 x',
    'hl/a@{u}',
    'hl/a~1',
  ]) {
    it(`--branch ${JSON.stringify(branch)} exits 23 with no git call`, async () => {
      const ran = await run(['push', '--branch', branch], { pushes: [okPush()] })

      expect(ran.code).toBe(23)
      expect(ran.out).toBe('')
      expect(ran.err).toBe(notPlain('hl'))
      expect(ran.calls).toEqual([])
    })
  }

  it('the current branch hl/a/b is refused the same way', async () => {
    const ran = await run(['push'], { head: onBranch('hl/a/b'), pushes: [okPush()] })

    expect(ran.code).toBe(23)
    expect(ran.err).toBe(notPlain('hl'))
    expect(ran.pushes).toEqual([])
  })

  for (const branch of ['hl/9', 'hl/v1.0', 'hl/A_b-c.d', 'hl/x.locked', 'hl/a.b.c']) {
    it(`--branch ${branch} is one plain part and pushes`, async () => {
      const ran = await run(['push', '--branch', branch], { pushes: [okPush()] })

      expect(ran.code).toBe(0)
      expect(ran.out).toBe(`pushed ${branch} to origin\n`)
      expect(ran.pushes).toEqual([pushArgs(branch)])
    })
  }
})

// ---------------------------------------------------------------- item 5

describe('item 5: the prefix', () => {
  const HR_BRANCH = 'repo: acme/widgets\nowner: acme\nid: HL\nbranch: hr\n'
  const HR_ID = 'repo: acme/widgets\nowner: acme\nid: HR\n'

  it('with branch: hr, hr/31-x pushes', async () => {
    const ran = await run(['push', '--branch', 'hr/31-x'], { pushes: [okPush()] }, HR_BRANCH)

    expect(ran.code).toBe(0)
    expect(ran.out).toBe('pushed hr/31-x to origin\n')
    expect(ran.pushes).toEqual([pushArgs('hr/31-x')])
  })

  it('with branch: hr, hl/31-x is refused with the hr/ line', async () => {
    const ran = await run(['push', '--branch', 'hl/31-x'], { pushes: [okPush()] }, HR_BRANCH)

    expect(ran.code).toBe(23)
    expect(ran.out).toBe('')
    expect(ran.err).toBe(noPrefix('hr'))
    expect(ran.calls).toEqual([])
  })

  it('with branch: hr, the plain part line names hr/', async () => {
    const ran = await run(['push', '--branch', 'hr/a:main'], { pushes: [okPush()] }, HR_BRANCH)

    expect(ran.code).toBe(23)
    expect(ran.err).toBe(notPlain('hr'))
    expect(ran.calls).toEqual([])
  })

  it('with no branch key and id: HR, hr/31-x pushes and hl/31-x is refused', async () => {
    const good = await run(['push', '--branch', 'hr/31-x'], { pushes: [okPush()] }, HR_ID)
    const bad = await run(['push', '--branch', 'hl/31-x'], { pushes: [okPush()] }, HR_ID)

    expect(good.code).toBe(0)
    expect(good.out).toBe('pushed hr/31-x to origin\n')
    expect(good.pushes).toEqual([pushArgs('hr/31-x')])
    expect(bad.code).toBe(23)
    expect(bad.err).toBe(noPrefix('hr'))
    expect(bad.calls).toEqual([])
  })
})

// ---------------------------------------------------------------- item 6

describe('item 6: checkCommand runs on the built command', () => {
  it('a branch that holds a token shape is refused as real-token', async () => {
    // Built at run time, so this file holds no token shape.
    const branch = `hl/${'ghp_'}${'a'.repeat(36)}`
    const ran = await run(['push', '--branch', branch], { pushes: [okPush()] })

    expect(ran.code).toBe(23)
    expect(ran.out).toBe('')
    expect(ran.err).toBe(
      'hydraloop: USAGE: push refused (real-token): the command holds what looks like a real GitHub token.\n',
    )
    expect(ran.calls).toEqual([])
  })
})

// ---------------------------------------------------------------- item 7

describe('item 7: retries', () => {
  it('network, network, ok: exit 0, 3 tries, sleeps 2000 and 4000', async () => {
    const ran = await run(['push', '--json', '--branch', 'hl/1-a'], {
      pushes: [networkFail(), networkFail(), okPush()],
    })

    expect(ran.code).toBe(0)
    expect(ran.err).toBe('')
    expect(oneJsonLine(ran.out)).toEqual({
      ok: true,
      text: 'pushed hl/1-a to origin',
      data: { branch: 'hl/1-a', remote: 'origin', args: pushArgs('hl/1-a'), tries: 3 },
    })
    expect(ran.pushes).toEqual([pushArgs('hl/1-a'), pushArgs('hl/1-a'), pushArgs('hl/1-a')])
    expect(ran.waits).toEqual([2000, 4000])
  })

  it('every push try runs in the config folder', async () => {
    const ran = await run(['push', '--branch', 'hl/1-a'], {
      ...SCAN,
      pushes: [networkFail(), okPush()],
    })

    expect(ran.code).toBe(0)
    expect(ran.calls).toEqual([
      ...scanArgs('hl/1-a').map((args) => ({ args, cwd: ran.dir })),
      { args: pushArgs('hl/1-a'), cwd: ran.dir },
      { args: pushArgs('hl/1-a'), cwd: ran.dir },
    ])
  })

  it('five network failures: exit 21, 5 push calls, 4 sleeps, the last stderr line', async () => {
    const ran = await run(['push', '--branch', 'hl/1-a'], {
      pushes: [networkFail(), networkFail(), networkFail(), networkFail(), networkFail(), okPush()],
    })

    expect(ran.code).toBe(21)
    expect(ran.out).toBe('')
    expect(ran.err).toBe(pushFailed(5, 128, RESOLVE_LINE))
    expect(ran.pushes).toHaveLength(5)
    expect(ran.waits).toEqual([2000, 4000, 8000, 16000])
  })

  it('a non-network failure stops at once: 1 push call, no sleep, after 1 try', async () => {
    const stderr = [
      'To https://github.com/acme/widgets.git',
      ' ! [rejected]        hl/1-a -> hl/1-a (fetch first)',
      "error: failed to push some refs to 'https://github.com/acme/widgets.git'",
      '',
      '',
    ].join('\n')
    const ran = await run(['push', '--branch', 'hl/1-a'], {
      pushes: [failed(1, stderr), okPush()],
    })

    expect(ran.code).toBe(21)
    expect(ran.out).toBe('')
    expect(ran.err).toBe(
      pushFailed(1, 1, "error: failed to push some refs to 'https://github.com/acme/widgets.git'"),
    )
    expect(ran.pushes).toHaveLength(1)
    expect(ran.waits).toEqual([])
  })

  it('a network failure then a non-network one: 2 tries, one sleep, the last exit code', async () => {
    const ran = await run(['push', '--branch', 'hl/1-a'], {
      pushes: [networkFail(), failed(1, 'error: src refspec hl/1-a does not match any\n')],
    })

    expect(ran.code).toBe(21)
    expect(ran.err).toBe(pushFailed(2, 1, 'error: src refspec hl/1-a does not match any'))
    expect(ran.pushes).toHaveLength(2)
    expect(ran.waits).toEqual([2000])
  })

  for (const stderr of [
    "fatal: unable to access 'https://github.com/acme/widgets.git/': The requested URL returned error: 403\n",
    "fatal: unable to access 'https://github.com/acme/widgets.git/': The requested URL returned error: 500\n",
    'git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository.\n',
    'error: src refspec hl/1-a does not match any\n',
  ]) {
    it(`is not a network error, so no retry: ${JSON.stringify(stderr)}`, async () => {
      const ran = await run(['push', '--branch', 'hl/1-a'], {
        pushes: [failed(128, stderr), okPush()],
      })

      expect(ran.code).toBe(21)
      expect(ran.pushes).toHaveLength(1)
      expect(ran.waits).toEqual([])
      expect(ran.err).toMatch(
        /^hydraloop: GITHUB_ERROR: git push failed after 1 try \(exit 128\): /,
      )
    })
  }

  it('the detail is the last line that is not blank, trimmed', async () => {
    const ran = await run(['push', '--branch', 'hl/1-a'], {
      pushes: [failed(1, 'error: one\n   error: two   \n  \n\n')],
    })

    expect(ran.code).toBe(21)
    expect(ran.err).toBe(pushFailed(1, 1, 'error: two'))
  })

  it('masks credentials in a URL in the detail', async () => {
    const stderr =
      "fatal: unable to access 'https://x-access-token:abc123@github.com/acme/widgets.git/': The requested URL returned error: 403\n"
    const ran = await run(['push', '--branch', 'hl/1-a'], { pushes: [failed(128, stderr)] })

    expect(ran.code).toBe(21)
    expect(ran.err).toBe(
      pushFailed(
        1,
        128,
        "fatal: unable to access 'https://***@github.com/acme/widgets.git/': The requested URL returned error: 403",
      ),
    )
    expect(ran.err).not.toContain('abc123')
    expect(ran.err).not.toContain('x-access-token')
  })

  it('masks each credential on the line', async () => {
    const ran = await run(['push', '--branch', 'hl/1-a'], {
      pushes: [failed(1, 'error: https://u:p@a.example and ssh://git@b.example\n')],
    })

    expect(ran.err).toBe(pushFailed(1, 1, 'error: https://***@a.example and ssh://***@b.example'))
  })

  it('masks up to the last @ before a / or a space', async () => {
    const ran = await run(['push', '--branch', 'hl/1-a'], {
      pushes: [failed(1, 'fatal: https://u:p@ss@host/x\n')],
    })

    expect(ran.err).toBe(pushFailed(1, 1, 'fatal: https://***@host/x'))
    expect(ran.err).not.toContain('ss@')
  })

  it('leaves an @ alone when a / or a space comes before it', async () => {
    const line = 'remote: see https://example.com/a@b and ftp://x y@z'
    const ran = await run(['push', '--branch', 'hl/1-a'], { pushes: [failed(1, `${line}\n`)] })

    expect(ran.err).toBe(pushFailed(1, 1, line))
  })

  for (const stderr of ['', '  \n\n \t \n']) {
    it(`blank stderr ${JSON.stringify(stderr)} gives no output`, async () => {
      const ran = await run(['push', '--branch', 'hl/1-a'], { pushes: [failed(1, stderr)] })

      expect(ran.code).toBe(21)
      expect(ran.out).toBe('')
      expect(ran.err).toBe(pushFailed(1, 1, 'no output'))
      expect(ran.waits).toEqual([])
    })
  }
})

describe('item 7: each pattern in the network list is retried, in any case', () => {
  for (const pattern of NETWORK) {
    for (const text of [pattern, pattern.toUpperCase()]) {
      it(`retries on ${JSON.stringify(text)}`, async () => {
        // The pattern is not on the last line: anywhere in stderr counts.
        const stderr = `remote: ${text}\nerror: failed to push some refs\n`
        const ran = await run(['push', '--json', '--branch', 'hl/1-a'], {
          pushes: [failed(128, stderr), okPush()],
        })

        expect(ran.code).toBe(0)
        expect(ran.err).toBe('')
        expect(ran.pushes).toHaveLength(2)
        expect(ran.waits).toEqual([2000])
        expect(oneJsonLine(ran.out)).toMatchObject({ ok: true, data: { tries: 2 } })
      })
    }
  }
})

// ---------------------------------------------------------------- item 8

describe('item 8: a runner that rejects, and a bad config', () => {
  it('a reject on push gives exit 22, one stderr line, and no retry', async () => {
    const ran = await run(['push', '--branch', 'hl/1-a'], {
      pushes: [new Error('spawn git ENOENT'), okPush()],
    })

    expect(ran.code).toBe(22)
    expect(ran.out).toBe('')
    expect(ran.err).toBe('hydraloop: INTERNAL: spawn git ENOENT\n')
    expect(ran.pushes).toHaveLength(1)
    expect(ran.waits).toEqual([])
  })

  it('a reject on symbolic-ref gives exit 22, one stderr line, and no push call', async () => {
    const ran = await run(['push'], { head: new Error('spawn git ENOENT'), pushes: [okPush()] })

    expect(ran.code).toBe(22)
    expect(ran.out).toBe('')
    expect(ran.err).toBe('hydraloop: INTERNAL: spawn git ENOENT\n')
    expect(ran.pushes).toEqual([])
  })

  it('a bad config gives exit 20 and runs no git', async () => {
    const bad = 'repo: acme/widgets\nowner: acme\nid: hl\n'
    const plain = await run(['push'], { head: onBranch('hl/1-a'), pushes: [okPush()] }, bad)
    const named = await run(['push', '--branch', 'hl/1-a'], { pushes: [okPush()] }, bad)

    for (const ran of [plain, named]) {
      expect(ran.code).toBe(20)
      expect(ran.out).toBe('')
      expect(ran.err).toMatch(/^hydraloop: CONFIG_INVALID: [^\n]+\n$/)
      expect(ran.calls).toEqual([])
    }
  })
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

  /** A bare remote, and a clone of it with one commit on main and the remote as origin. */
  async function realRepo(): Promise<RealRepo> {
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
    // The product's default runner uses process.env, so everything that matters is set
    // in the repo itself, where it wins over the user's global config.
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
    await git(env, ['-C', work, 'symbolic-ref', 'HEAD', 'refs/heads/main'])
    await writeFile(join(work, 'hydraloop.yaml'), BASIC)
    await git(env, ['-C', work, 'add', 'hydraloop.yaml'])
    await git(env, ['-C', work, 'commit', '-m', 'first'])
    return { work, remote, env, userHome, hydraHome }
  }

  /** Runs hydraloop push in the clone with the default git runner and sleep. */
  async function realPush(
    repo: RealRepo,
    argv: string[] = ['push'],
  ): Promise<{ code: number; out: string; err: string }> {
    const io = fakeIo()
    const registry = defaultRegistry({
      cwd: () => repo.work,
      env: { CLAUDE_CODE_REMOTE: 'true', HYDRALOOP_HOME: repo.hydraHome },
      userHome: repo.userHome,
    })
    const code = await runCli(argv, { registry, version: '9.9.9', io })
    return { code, out: io.out, err: io.err }
  }

  /** Every ref the bare remote holds: branches and tags. */
  async function remoteRefs(repo: RealRepo): Promise<string[]> {
    const text = await git(repo.env, [
      '--git-dir',
      repo.remote,
      'for-each-ref',
      '--format=%(refname)',
    ])
    return text === '' ? [] : text.split('\n')
  }

  it('on hl/1-a it pushes the branch to origin and sets the upstream', async () => {
    const repo = await realRepo()
    await git(repo.env, ['-C', repo.work, 'checkout', '-b', 'hl/1-a'])
    const local = await git(repo.env, ['-C', repo.work, 'rev-parse', 'HEAD'])

    const ran = await realPush(repo)

    expect(ran).toEqual({ code: 0, out: 'pushed hl/1-a to origin\n', err: '' })
    expect(await remoteRefs(repo)).toEqual(['refs/heads/hl/1-a'])
    expect(await git(repo.env, ['--git-dir', repo.remote, 'rev-parse', 'refs/heads/hl/1-a'])).toBe(
      local,
    )
    expect(
      await git(repo.env, [
        '-C',
        repo.work,
        'rev-parse',
        '--abbrev-ref',
        '--symbolic-full-name',
        '@{u}',
      ]),
    ).toBe('origin/hl/1-a')
  }, 30000)

  it('on main it exits 23 and the remote gets no main', async () => {
    const repo = await realRepo()

    const ran = await realPush(repo)

    expect(ran).toEqual({ code: 23, out: '', err: PROTECTED })
    expect(await remoteRefs(repo)).toEqual([])
  }, 30000)

  it('with a tag hl/1-t and no branch hl/1-t, --branch hl/1-t exits 21 and pushes nothing', async () => {
    const repo = await realRepo()
    await git(repo.env, ['-C', repo.work, 'tag', 'hl/1-t'])

    const ran = await realPush(repo, ['push', '--branch', 'hl/1-t'])

    expect(ran.code).toBe(21)
    expect(ran.out).toBe('')
    expect(ran.err).toMatch(
      /^hydraloop: GITHUB_ERROR: git push failed after 1 try \(exit \d+\): [^\n]+\n$/,
    )
    const refs = await remoteRefs(repo)
    expect(refs).not.toContain('refs/tags/hl/1-t')
    expect(refs).not.toContain('refs/heads/hl/1-t')
    expect(refs).toEqual([])
  }, 30000)
})

// ---------------------------------------------------------------- item 10

describe('item 10: the push command in the registry', () => {
  const NOWHERE: PushDeps = {
    cwd: () => join(tmpdir(), 'hl-215-no-such-folder'),
    env: { CLAUDE_CODE_REMOTE: 'true', HYDRALOOP_HOME: join(tmpdir(), 'hl-215-no-such-home') },
    userHome: join(tmpdir(), 'hl-215-no-such-user'),
  }

  it('defaultRegistry().get("push") has the summary and the --branch option', () => {
    const command = defaultRegistry(NOWHERE).get('push')

    expect(command).toBeDefined()
    expect(command?.name).toBe('push')
    expect(command?.summary).toBe(SUMMARY)
    expect(command?.options).toEqual([
      expect.objectContaining({ flags: BRANCH_FLAGS, description: BRANCH_DESCRIPTION }),
    ])
  })

  it('pushCommand gives the same command on its own', () => {
    const command = pushCommand(NOWHERE)

    expect(command.name).toBe('push')
    expect(command.summary).toBe(SUMMARY)
  })

  it('is registered after the config commands', () => {
    const names = defaultRegistry(NOWHERE)
      .list()
      .map((command) => command.name)

    expect(names.indexOf('push')).toBeGreaterThan(names.indexOf('config show'))
    expect(names.indexOf('config show')).toBeGreaterThan(-1)
  })

  it('--help lists push with its summary', async () => {
    const io = fakeIo()
    const code = await runCli(['--help'], { registry: defaultRegistry(NOWHERE), version: '1', io })

    expect(code).toBe(0)
    expect(hasLine(io.out, 'push', SUMMARY)).toBe(true)
  })

  it('push --help shows the summary and the --branch option', async () => {
    const io = fakeIo()
    const code = await runCli(['push', '--help'], {
      registry: defaultRegistry(NOWHERE),
      version: '1',
      io,
    })

    expect(code).toBe(0)
    expect(io.out).toContain(SUMMARY)
    expect(hasLine(io.out, BRANCH_FLAGS, BRANCH_DESCRIPTION)).toBe(true)
  })
})
