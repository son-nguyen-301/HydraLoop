// Acceptance tests for HL-315 items 1 to 6: the smoke script's lines, skips, failures, bad
// arguments, the proxy note and one-line text. Every client is a FakeGitHub, wrapped where a call
// must reject. No test calls GitHub, the network or a real gh.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HydraError } from '../../src/core/errors.js'
import type { Env } from '../../src/core/env.js'
import type { GitHubClient } from '../../src/core/github/client.js'
import { main, runSmoke, SMOKE_USAGE } from '../../scripts/smoke-github.js'
import type { SmokeDeps } from '../../scripts/smoke-github.js'
import { FakeGitHub } from '../support/fake-github.js'

const USAGE =
  'usage: npm run smoke:github -- --repo <owner/name> [--issue <n>] [--pull <n>] [--record]'
const PROXY_NOTE =
  'smoke-github: note: HTTPS_PROXY is set but NODE_USE_ENV_PROXY is not 1, so fetch does not use the proxy. Run with NODE_USE_ENV_PROXY=1 (Node 22.21 or newer).'
const SHA = 'abcdef0123456789abcdef0123456789abcdef01'
const REPO = 'test-owner/test-repo'

/** The 12 read calls, in the order the spec table gives. */
const CALLS = [
  'whoAmI',
  'listRepoLabels',
  'listIssues',
  'getIssue',
  'listComments',
  'listBlockedBy',
  'freshBlockers',
  'listPullRequests',
  'getPullRequest',
  'getCiState',
  'listMilestones',
  'currentMilestone',
] as const

/** The lines of the full scene below, in order. */
const FULL_LINES = [
  'ok   whoAmI: smoke-bot',
  'ok   listRepoLabels: 3 labels',
  'ok   listIssues: 2 open issues',
  'ok   getIssue: #2',
  'ok   listComments: 3 comments on #2',
  'ok   listBlockedBy: 2 blockers of #2',
  'ok   freshBlockers: 1 open blockers of #2',
  'ok   listPullRequests: 2 pull requests',
  'ok   getPullRequest: #5',
  'ok   getCiState: success for abcdef0',
  'ok   listMilestones: 2 open milestones',
  'ok   currentMilestone: Sprint 2',
  '12 ok, 0 failed, 0 skipped',
]

/**
 * A fake that answers every call. Issues #1 (open), #2 (open) and #3 (closed); #2 has 3 comments
 * and is blocked by #1 and #3. PRs #4 (merged) and #5 (open, CI success). Milestones Sprint 1
 * (closed), Sprint 2 and Sprint 3 (open). The fake's clock is 2026-12-11.
 */
function fullFake(): FakeGitHub {
  const fake = new FakeGitHub({ repo: REPO, login: 'smoke-bot' })
  fake.seedLabel({ name: 'task', color: '0e8a16', description: '' })
  fake.seedLabel({ name: 'manual', color: 'd93f0b', description: '' })
  fake.seedLabel({ name: 'P1', color: 'b60205', description: 'High' })
  fake.seedIssue({ title: 'HL-1 blocker' })
  fake.seedIssue({ title: 'HL-2 task' })
  fake.seedIssue({ title: 'HL-3 done', state: 'closed' })
  fake.seedComment(2, { body: 'one' })
  fake.seedComment(2, { body: 'two' })
  fake.seedComment(2, { body: 'three' })
  fake.seedComment(1, { body: 'not on the first issue' })
  fake.seedBlockedBy(2, 1)
  fake.seedBlockedBy(2, 3)
  fake.seedPullRequest({ title: 'HL-0 old', head: 'hl/0-old', merged: true })
  fake.seedPullRequest({ title: 'HL-2 task', head: 'hl/2-task', head_sha: SHA })
  fake.seedCi(SHA, { check_runs: [{ name: 'test', status: 'completed', conclusion: 'success' }] })
  fake.seedMilestone({ title: 'Sprint 1', state: 'closed', due_on: '2026-12-04T07:00:00Z' })
  fake.seedMilestone({ title: 'Sprint 2', due_on: '2026-12-25T07:00:00Z' })
  fake.seedMilestone({ title: 'Sprint 3', due_on: '2027-01-08T07:00:00Z' })
  return fake
}

/** Replaces one method of the fake with fn, on this object only. */
function override<K extends keyof GitHubClient>(
  fake: FakeGitHub,
  name: K,
  fn: GitHubClient[K],
): void {
  Object.defineProperty(fake, name, { value: fn, configurable: true, writable: true })
}

/** Makes one call of the fake reject with reason. */
function reject(fake: FakeGitHub, name: (typeof CALLS)[number], reason: unknown): void {
  // The tests reject with non-Errors on purpose.
  // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
  override(fake, name, () => Promise.reject(reason))
}

/** Counts the calls of one method, still answering through the fake. */
function spy(fake: FakeGitHub, name: (typeof CALLS)[number]): { count: number } {
  const seen = { count: 0 }
  const original = (fake[name] as (...args: unknown[]) => Promise<unknown>).bind(fake)
  override(fake, name, ((...args: unknown[]) => {
    seen.count += 1
    return original(...args)
  }) as never)
  return seen
}

/** True when text has no line break and no ESC. */
function oneLineOnly(text: string): boolean {
  return !['\r', '\n', '\u2028', '\u2029', '\x1b'].some((c) => text.includes(c))
}

/** One line as io gave it, with one trailing LF taken off. */
function line(text: string): string {
  return text.endsWith('\n') ? text.slice(0, -1) : text
}

interface Run {
  readonly out: string[]
  readonly err: string[]
  /** Both streams in the order written, each line tagged out or err. */
  readonly both: string[]
  readonly made: string[]
  readonly deps: SmokeDeps
}

/** Deps that log every line and every makeClient call. makeClient gives client. */
function harness(client: GitHubClient | (() => GitHubClient), env: Env = {}): Run {
  const out: string[] = []
  const err: string[] = []
  const both: string[] = []
  const made: string[] = []
  const deps: SmokeDeps = {
    io: {
      out(text: string) {
        out.push(line(text))
        both.push(`out ${line(text)}`)
      },
      err(text: string) {
        err.push(line(text))
        both.push(`err ${line(text)}`)
      },
    },
    env,
    makeClient(repo: string) {
      made.push(repo)
      return typeof client === 'function' ? client() : client
    },
  }
  return { out, err, both, made, deps }
}

/** Runs runSmoke on client and gives the lines and the counts. */
async function smoke(client: GitHubClient) {
  const lines: string[] = []
  const counts = await runSmoke(client, (text) => lines.push(line(text)))
  return { lines, counts }
}

describe('HL-315 item 1: every call answers', () => {
  it('runSmoke prints the 12 lines and the count line in order', async () => {
    const fake = fullFake()
    const { lines, counts } = await smoke(fake)
    expect(lines).toEqual(FULL_LINES)
    expect(counts).toEqual({ ok: 12, failed: 0, skipped: 0 })
  })

  it('main exits 0, builds one client for the repo and prints nothing to stderr', async () => {
    const fake = fullFake()
    const run = harness(fake)
    const code = await main(['--repo', REPO], run.deps)
    expect(code).toBe(0)
    expect(run.made).toEqual([REPO])
    expect(run.out).toEqual(FULL_LINES)
    expect(run.err).toEqual([])
  })

  it('accepts --repo=<owner/name>', async () => {
    const run = harness(fullFake())
    expect(await main([`--repo=${REPO}`], run.deps)).toBe(0)
    expect(run.made).toEqual([REPO])
    expect(run.out).toEqual(FULL_LINES)
  })

  it('makes no write call', async () => {
    const fake = fullFake()
    await main(['--repo', REPO], harness(fake).deps)
    expect(fake.writes).toEqual([])
  })

  it('makes each read call once', async () => {
    const fake = fullFake()
    const seen = CALLS.map((name) => spy(fake, name))
    await runSmoke(fake, () => undefined)
    expect(seen.map((s) => s.count)).toEqual(CALLS.map(() => 1))
    expect(fake.writes).toEqual([])
  })

  it('reads every pull request, not only open ones', async () => {
    const fake = new FakeGitHub({ repo: REPO, login: 'smoke-bot' })
    fake.seedPullRequest({ title: 'only', head: 'hl/1-only', state: 'closed', head_sha: SHA })
    const { lines } = await smoke(fake)
    expect(lines).toContain('ok   listPullRequests: 1 pull requests')
    expect(lines).toContain('ok   getPullRequest: #1')
    expect(lines).toContain('ok   getCiState: none for abcdef0')
  })
})

describe('HL-315 item 2: a call that rejects', () => {
  it('prints a fail line with the message made one line, goes on, and exits 1', async () => {
    const fake = fullFake()
    reject(fake, 'listRepoLabels', new Error('GitHub said no\nline two\r\x1b[2Jcleared'))
    const run = harness(fake)
    const code = await main(['--repo', REPO], run.deps)
    expect(code).toBe(1)
    const want = [...FULL_LINES]
    want[1] = 'fail listRepoLabels: GitHub said no line two [2Jcleared'
    want[12] = '11 ok, 1 failed, 0 skipped'
    expect(run.out).toEqual(want)
    expect(run.err).toEqual([])
    for (const text of run.out) expect(oneLineOnly(text)).toBe(true)
    expect(fake.writes).toEqual([])
  })

  it('prints a HydraError message as it is', async () => {
    const fake = fullFake()
    reject(fake, 'getPullRequest', new HydraError('GITHUB_ERROR', 'GitHub gave 404 for #5'))
    const { lines, counts } = await smoke(fake)
    expect(lines[8]).toBe('fail getPullRequest: GitHub gave 404 for #5')
    expect(lines[9]).toBe('ok   getCiState: success for abcdef0')
    expect(counts).toEqual({ ok: 11, failed: 1, skipped: 0 })
  })

  it('a failed getIssue does not stop calls 5 to 7', async () => {
    const fake = fullFake()
    reject(fake, 'getIssue', new Error('gone'))
    const { lines } = await smoke(fake)
    expect(lines.slice(3, 7)).toEqual([
      'fail getIssue: gone',
      'ok   listComments: 3 comments on #2',
      'ok   listBlockedBy: 2 blockers of #2',
      'ok   freshBlockers: 1 open blockers of #2',
    ])
  })

  it('counts each failure', async () => {
    const fake = fullFake()
    reject(fake, 'whoAmI', new Error('a'))
    reject(fake, 'listMilestones', new Error('b'))
    reject(fake, 'currentMilestone', new Error('c'))
    const run = harness(fake)
    expect(await main(['--repo', REPO], run.deps)).toBe(1)
    expect(run.out[0]).toBe('fail whoAmI: a')
    expect(run.out[10]).toBe('fail listMilestones: b')
    expect(run.out[11]).toBe('fail currentMilestone: c')
    expect(run.out[12]).toBe('9 ok, 3 failed, 0 skipped')
  })

  it('a thrown string prints on one line', async () => {
    const fake = fullFake()
    reject(fake, 'getCiState', 'plain\ntext')
    const { lines, counts } = await smoke(fake)
    expect(lines[9]).toBe('fail getCiState: plain text')
    expect(lines).toHaveLength(13)
    expect(counts.failed).toBe(1)
  })

  it('a thrown value that cannot be made text still prints one line', async () => {
    const fake = fullFake()
    reject(fake, 'listComments', Object.create(null))
    const { lines } = await smoke(fake)
    expect(lines[4]).toBe('fail listComments: unknown error')
    expect(lines[12]).toBe('11 ok, 1 failed, 0 skipped')
  })
})

describe('HL-315 item 3: skips', () => {
  it('an empty repo skips calls 4 to 7, 9 and 10, and exits 0', async () => {
    const fake = new FakeGitHub({ repo: REPO })
    const run = harness(fake)
    expect(await main(['--repo', REPO], run.deps)).toBe(0)
    expect(run.out).toEqual([
      'ok   whoAmI: test-bot',
      'ok   listRepoLabels: 0 labels',
      'ok   listIssues: 0 open issues',
      'skip getIssue: no open issue',
      'skip listComments: no open issue',
      'skip listBlockedBy: no open issue',
      'skip freshBlockers: no open issue',
      'ok   listPullRequests: 0 pull requests',
      'skip getPullRequest: no pull request',
      'skip getCiState: no pull request',
      'ok   listMilestones: 0 open milestones',
      'ok   currentMilestone: none',
      '6 ok, 0 failed, 6 skipped',
    ])
    expect(run.err).toEqual([])
    expect(fake.writes).toEqual([])
  })

  it('a repo with only closed issues has no open issue', async () => {
    const fake = new FakeGitHub({ repo: REPO })
    fake.seedIssue({ title: 'closed', state: 'closed' })
    fake.seedPullRequest({ title: 'open', head: 'hl/2-open', head_sha: SHA })
    const { lines, counts } = await smoke(fake)
    expect(lines.slice(2, 10)).toEqual([
      'ok   listIssues: 0 open issues',
      'skip getIssue: no open issue',
      'skip listComments: no open issue',
      'skip listBlockedBy: no open issue',
      'skip freshBlockers: no open issue',
      'ok   listPullRequests: 1 pull requests',
      'ok   getPullRequest: #2',
      'ok   getCiState: none for abcdef0',
    ])
    expect(counts).toEqual({ ok: 8, failed: 0, skipped: 4 })
  })

  it('makes none of calls 4 to 7 when listIssues fails', async () => {
    const fake = fullFake()
    reject(fake, 'listIssues', new Error('down'))
    const seen = (['getIssue', 'listComments', 'listBlockedBy', 'freshBlockers'] as const).map(
      (name) => spy(fake, name),
    )
    const run = harness(fake)
    expect(await main(['--repo', REPO], run.deps)).toBe(1)
    expect(run.out.slice(2, 7)).toEqual([
      'fail listIssues: down',
      'skip getIssue: needs listIssues',
      'skip listComments: needs listIssues',
      'skip listBlockedBy: needs listIssues',
      'skip freshBlockers: needs listIssues',
    ])
    expect(run.out[12]).toBe('7 ok, 1 failed, 4 skipped')
    expect(seen.map((s) => s.count)).toEqual([0, 0, 0, 0])
  })

  it('no pull request skips calls 9 and 10', async () => {
    const fake = fullFake()
    override(fake, 'listPullRequests', () => Promise.resolve([]))
    const { lines, counts } = await smoke(fake)
    expect(lines.slice(7, 10)).toEqual([
      'ok   listPullRequests: 0 pull requests',
      'skip getPullRequest: no pull request',
      'skip getCiState: no pull request',
    ])
    expect(counts).toEqual({ ok: 10, failed: 0, skipped: 2 })
  })

  it('makes neither call 9 nor 10 when listPullRequests fails', async () => {
    const fake = fullFake()
    reject(fake, 'listPullRequests', new Error('down'))
    const seen = (['getPullRequest', 'getCiState'] as const).map((name) => spy(fake, name))
    const run = harness(fake)
    expect(await main(['--repo', REPO], run.deps)).toBe(1)
    expect(run.out.slice(7, 10)).toEqual([
      'fail listPullRequests: down',
      'skip getPullRequest: needs listPullRequests',
      'skip getCiState: needs listPullRequests',
    ])
    expect(run.out[12]).toBe('9 ok, 1 failed, 2 skipped')
    expect(seen.map((s) => s.count)).toEqual([0, 0])
  })

  it('skips alone give exit code 0', async () => {
    const fake = fullFake()
    override(fake, 'listIssues', () => Promise.resolve([]))
    override(fake, 'listPullRequests', () => Promise.resolve([]))
    const run = harness(fake)
    expect(await main(['--repo', REPO], run.deps)).toBe(0)
    expect(run.out[12]).toBe('6 ok, 0 failed, 6 skipped')
  })
})

describe('HL-315 item 4: bad arguments', () => {
  const cases: [string, string[]][] = [
    ['no arguments', []],
    ['--repo with no value', ['--repo']],
    ['an empty --repo', ['--repo', '']],
    ['an empty --repo=', ['--repo=']],
    ['a blank --repo', ['--repo', '   ']],
    ['an unknown option', ['--repo', REPO, '--recorder']],
    ['a short unknown option', ['--repo', REPO, '-x']],
    ['a positional', [REPO]],
    ['a positional after --repo', ['--repo', REPO, 'extra']],
  ]

  it('SMOKE_USAGE is the usage line', () => {
    expect(SMOKE_USAGE).toBe(USAGE)
  })

  for (const [name, argv] of cases) {
    it(`${name}: two stderr lines, no client, exit 2`, async () => {
      const fake = fullFake()
      const run = harness(fake)
      const code = await main(argv, run.deps)
      expect(code).toBe(2)
      expect(run.made).toEqual([])
      expect(run.out).toEqual([])
      expect(run.err).toHaveLength(2)
      expect(run.err[0]).toMatch(/^smoke-github: \S/)
      expect(run.err[0]).not.toMatch(/[\r\n]/)
      expect(run.err[1]).toBe(USAGE)
      expect(fake.writes).toEqual([])
    })
  }

  it('a repo that createClient refuses: two stderr lines, no call, exit 2', async () => {
    const run = harness(() => {
      throw new TypeError('createClient: config.repo must be owner/name')
    })
    const code = await main(['--repo', 'not-a-repo'], run.deps)
    expect(code).toBe(2)
    expect(run.made).toEqual(['not-a-repo'])
    expect(run.out).toEqual([])
    expect(run.err).toEqual(['smoke-github: createClient: config.repo must be owner/name', USAGE])
  })
})

describe('HL-315 item 5: the proxy note', () => {
  const proxy = 'http://proxy.example:8080'

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  const prints: [string, Env][] = [
    ['HTTPS_PROXY set', { HTTPS_PROXY: proxy }],
    ['https_proxy set', { https_proxy: proxy }],
    ['HTTPS_PROXY blank, https_proxy set', { HTTPS_PROXY: ' ', https_proxy: proxy }],
    ['NODE_USE_ENV_PROXY=0', { HTTPS_PROXY: proxy, NODE_USE_ENV_PROXY: '0' }],
    ['NODE_USE_ENV_PROXY=true', { HTTPS_PROXY: proxy, NODE_USE_ENV_PROXY: 'true' }],
    ['NODE_USE_ENV_PROXY with a space', { HTTPS_PROXY: proxy, NODE_USE_ENV_PROXY: ' 1' }],
    ['NODE_USE_ENV_PROXY empty', { https_proxy: proxy, NODE_USE_ENV_PROXY: '' }],
  ]

  for (const [name, env] of prints) {
    it(`prints with ${name}, first, then goes on`, async () => {
      const run = harness(fullFake(), env)
      expect(await main(['--repo', REPO], run.deps)).toBe(0)
      expect(run.err).toEqual([PROXY_NOTE])
      expect(run.both[0]).toBe(`err ${PROXY_NOTE}`)
      expect(run.out).toEqual(FULL_LINES)
    })
  }

  const silent: [string, Env][] = [
    ['no proxy env', {}],
    ['an empty HTTPS_PROXY', { HTTPS_PROXY: '' }],
    ['a blank HTTPS_PROXY', { HTTPS_PROXY: '  \t' }],
    ['a blank https_proxy', { https_proxy: ' ' }],
    ['HTTPS_PROXY and NODE_USE_ENV_PROXY=1', { HTTPS_PROXY: proxy, NODE_USE_ENV_PROXY: '1' }],
    ['https_proxy and NODE_USE_ENV_PROXY=1', { https_proxy: proxy, NODE_USE_ENV_PROXY: '1' }],
    ['only NODE_USE_ENV_PROXY=0', { NODE_USE_ENV_PROXY: '0' }],
  ]

  for (const [name, env] of silent) {
    it(`does not print with ${name}`, async () => {
      const run = harness(fullFake(), env)
      expect(await main(['--repo', REPO], run.deps)).toBe(0)
      expect(run.err).toEqual([])
      expect(run.out).toEqual(FULL_LINES)
    })
  }

  it('reads deps.env, not process.env', async () => {
    vi.stubEnv('HTTPS_PROXY', proxy)
    vi.stubEnv('NODE_USE_ENV_PROXY', '')
    const run = harness(fullFake(), {})
    expect(await main(['--repo', REPO], run.deps)).toBe(0)
    expect(run.err).toEqual([])
  })

  it('the note does not hold the proxy value', async () => {
    const run = harness(fullFake(), { HTTPS_PROXY: 'http://user:secret@proxy.example:8080' })
    await main(['--repo', REPO], run.deps)
    expect(run.err.join('\n')).not.toContain('secret')
  })
})

describe('HL-315 item 6: milestone none and one-line text', () => {
  it('prints none when there is no current milestone', async () => {
    const fake = fullFake()
    override(fake, 'currentMilestone', () => Promise.resolve(null))
    const { lines, counts } = await smoke(fake)
    expect(lines[11]).toBe('ok   currentMilestone: none')
    expect(counts).toEqual({ ok: 12, failed: 0, skipped: 0 })
  })

  it('prints none when only past or closed milestones exist', async () => {
    const fake = new FakeGitHub({ repo: REPO })
    fake.seedMilestone({ title: 'Old', due_on: '2026-11-01T07:00:00Z' })
    fake.seedMilestone({ title: 'Closed', state: 'closed', due_on: '2027-01-01T07:00:00Z' })
    const { lines } = await smoke(fake)
    expect(lines[10]).toBe('ok   listMilestones: 1 open milestones')
    expect(lines[11]).toBe('ok   currentMilestone: none')
  })

  it('prints a login with line breaks on one line', async () => {
    const fake = fullFake()
    override(fake, 'whoAmI', () => Promise.resolve('smoke\nbot\r\n\u2028x\x1b[0m'))
    const { lines } = await smoke(fake)
    expect(lines[0]).toBe('ok   whoAmI: smoke bot x [0m')
    expect(lines).toHaveLength(13)
  })

  it('prints a milestone title with line breaks on one line', async () => {
    const fake = new FakeGitHub({ repo: REPO })
    fake.seedMilestone({ title: 'Sprint\r\n2\u2029end\x1b', due_on: '2026-12-25T07:00:00Z' })
    const run = harness(fake)
    expect(await main(['--repo', REPO], run.deps)).toBe(0)
    expect(run.out[11]).toBe('ok   currentMilestone: Sprint 2 end')
    expect(run.out).toHaveLength(13)
    for (const text of run.out) expect(oneLineOnly(text)).toBe(true)
  })
})
