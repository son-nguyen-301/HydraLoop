// Tests added in review round 1 of HL-216, with real git and a local bare remote in temp
// folders (no network): a blank context line, a token in a file name, and a replace ref.
// Tokens are built at run time, so this file holds no token shape.
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { defaultRegistry } from '../../src/cli/commands.js'
import { runCli } from '../../src/cli/run.js'
import type { CliIo } from '../../src/cli/run.js'

const execFileAsync = promisify(execFile)

const BASIC = 'repo: acme/widgets\nowner: acme\nid: HL\n'
const ghToken = (): string => ['ghp', 'aB3dE5fG7hJ9kM2nP4qR6sT8uV0wZ1cLaB3d'].join('_')
const NAME_REFUSED =
  'hydraloop: USAGE: push refused (real-token): a file name in the diff holds what looks like a real token (github-token).\n'

const folders: string[] = []

afterEach(async () => {
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

interface Repo {
  work: string
  remote: string
  env: NodeJS.ProcessEnv
  userHome: string
  hydraHome: string
}

async function git(repo: Repo, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', ['-C', repo.work, ...args], { env: repo.env })
  return stdout.trim()
}

/** A bare remote and a clone with main pushed, so origin/main exists. */
async function realRepo(files: Record<string, string> = {}): Promise<Repo> {
  const root = await mkdtemp(join(tmpdir(), 'hl-216-review-'))
  folders.push(root)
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
  await execFileAsync('git', ['init', '--bare', '--initial-branch=main', remote], { env })
  await execFileAsync('git', ['clone', remote, work], { env })
  const repo = { work, remote, env, userHome, hydraHome }
  const local: [string, string][] = [
    ['user.name', 'HydraLoop Test'],
    ['user.email', 'test@example.invalid'],
    ['commit.gpgsign', 'false'],
    ['push.gpgSign', 'false'],
    ['push.negotiate', 'false'],
    ['core.hooksPath', hooks],
  ]
  for (const [key, value] of local) {
    await git(repo, ['config', key, value])
  }
  await git(repo, ['symbolic-ref', 'HEAD', 'refs/heads/main'])
  await commit(repo, { 'hydraloop.yaml': BASIC, ...files }, 'first')
  await git(repo, ['push', 'origin', 'refs/heads/main:refs/heads/main'])
  await git(repo, ['checkout', '-b', 'hl/1-a'])
  return repo
}

async function commit(repo: Repo, files: Record<string, string>, message: string): Promise<void> {
  for (const [name, text] of Object.entries(files)) {
    await writeFile(join(repo.work, name), text)
    await git(repo, ['add', name])
  }
  await git(repo, ['commit', '-m', message])
}

function fakeIo(): CliIo & { out: string; err: string } {
  const io = {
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

async function realPush(repo: Repo): Promise<{ code: number; out: string; err: string }> {
  const io = fakeIo()
  const registry = defaultRegistry({
    cwd: () => repo.work,
    env: { CLAUDE_CODE_REMOTE: 'true', HYDRALOOP_HOME: repo.hydraHome },
    userHome: repo.userHome,
  })
  const code = await runCli(['push'], { registry, version: '9.9.9', io })
  return { code, out: io.out, err: io.err }
}

async function remoteHeads(repo: Repo): Promise<string> {
  const { stdout } = await execFileAsync(
    'git',
    ['--git-dir', repo.remote, 'for-each-ref', '--format=%(refname)', 'refs/heads/'],
    { env: repo.env },
  )
  return stdout.trim()
}

const found = (path: string, line: number): string =>
  `hydraloop: USAGE: push refused (real-token): ${path} line ${line} holds what looks like a real token (github-token).\n`

describe('round 1: a blank context line does not hide later added lines', () => {
  it('with diff.suppressBlankEmpty and diff.interHunkContext, the token is found', async () => {
    const repo = await realRepo({ 'a.env': '1\n2\n\n4\n5\n6\n' })
    await git(repo, ['config', 'diff.suppressBlankEmpty', 'true'])
    await git(repo, ['config', 'diff.interHunkContext', '5'])
    await commit(repo, { 'a.env': `1\nTWO\n\n4\nT=${ghToken()}\n6\n` }, 'token')

    const ran = await realPush(repo)

    expect(ran).toEqual({ code: 23, out: '', err: found('a.env', 5) })
    expect(await remoteHeads(repo)).toBe('refs/heads/main')
  }, 30000)

  it('with GIT_DIFF_OPTS=-u3 and diff.suppressBlankEmpty, the token is found', async () => {
    const repo = await realRepo({ 'a.env': '1\n2\n\n4\n5\n6\n' })
    await git(repo, ['config', 'diff.suppressBlankEmpty', 'true'])
    await commit(repo, { 'a.env': `1\nTWO\n\n4\nT=${ghToken()}\n6\n` }, 'token')
    const before = process.env.GIT_DIFF_OPTS
    process.env.GIT_DIFF_OPTS = '-u3'
    try {
      const ran = await realPush(repo)
      expect(ran).toEqual({ code: 23, out: '', err: found('a.env', 5) })
    } finally {
      if (before === undefined) delete process.env.GIT_DIFF_OPTS
      else process.env.GIT_DIFF_OPTS = before
    }
    expect(await remoteHeads(repo)).toBe('refs/heads/main')
  }, 30000)
})

describe('round 1: file names are scanned and never printed', () => {
  it('an empty file named like a token is refused, and the line does not hold the name', async () => {
    const repo = await realRepo()
    await commit(repo, { [`${ghToken()}.txt`]: '' }, 'name')

    const ran = await realPush(repo)

    expect(ran).toEqual({ code: 23, out: '', err: NAME_REFUSED })
    expect(ran.err).not.toContain(ghToken())
    expect(await remoteHeads(repo)).toBe('refs/heads/main')
  }, 30000)

  it('a folder named like a token, with a token line in it, prints no token', async () => {
    const repo = await realRepo()
    await mkdir(join(repo.work, ghToken()))
    await commit(repo, { [join(ghToken(), 'a.env')]: `T=${ghToken()}\n` }, 'both')

    const ran = await realPush(repo)

    expect(ran).toEqual({ code: 23, out: '', err: NAME_REFUSED })
    expect(await remoteHeads(repo)).toBe('refs/heads/main')
  }, 30000)
})

describe('round 2: a name git quotes is scanned unquoted, and never printed', () => {
  it('a name with an accent right before the token is refused', async () => {
    const repo = await realRepo()
    await commit(repo, { [`\u00e9${ghToken()}.txt`]: '' }, 'accent')

    const ran = await realPush(repo)

    expect(ran).toEqual({ code: 23, out: '', err: NAME_REFUSED })
    expect(await remoteHeads(repo)).toBe('refs/heads/main')
  }, 30000)

  it('a name with a tab right before an sk- key is refused', async () => {
    const repo = await realRepo()
    const key = ['sk', 'aB3dE5fG7hJ9kM2nP4qR6sT8'].join('-')
    await commit(repo, { [`a\t${key}`]: '' }, 'tab')

    const ran = await realPush(repo)

    expect(ran).toEqual({
      code: 23,
      out: '',
      err: NAME_REFUSED.replace('(github-token)', '(sk-key)'),
    })
    expect(await remoteHeads(repo)).toBe('refs/heads/main')
  }, 30000)

  it('an accented token name with a token line in it prints no token', async () => {
    const repo = await realRepo()
    await commit(repo, { [`\u00e9${ghToken()}.env`]: `T=${ghToken()}\n` }, 'both')

    const ran = await realPush(repo)

    expect(ran).toEqual({ code: 23, out: '', err: NAME_REFUSED })
    expect(ran.err).not.toContain(ghToken())
  }, 30000)
})

describe('round 1: a replace ref does not change what the scan reads', () => {
  it('a branch tip replaced by a clean commit is still refused', async () => {
    const repo = await realRepo()
    await commit(repo, { 'a.env': `T=${ghToken()}\n` }, 'token')
    const tip = await git(repo, ['rev-parse', 'HEAD'])
    const clean = await git(repo, ['rev-parse', 'main'])
    await git(repo, ['replace', tip, clean])

    const ran = await realPush(repo)

    expect(ran).toEqual({ code: 23, out: '', err: found('a.env', 1) })
    expect(await remoteHeads(repo)).toBe('refs/heads/main')
  }, 30000)
})
