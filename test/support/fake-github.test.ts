// Acceptance tests for HL-316: FakeGitHub, the in-memory GitHubClient for tests. The cases come
// from .hydraloop/specs/HL-316/spec.md, one describe per item with proof "test" (2 to 10, 14, 15).
// Item 1 is the typed assignment below, proved by `npm run typecheck`, not by vitest.
//
// No test calls GitHub or the network, and no test waits for real time. Every login, repo and
// sha is made up, and no test uses a token.
import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import { HydraError } from '../../src/core/errors.js'
import type { GitHubClient } from '../../src/core/github/client.js'
import { GitHubApiError } from '../../src/core/github/request.js'
import type { HttpMethod } from '../../src/core/github/request.js'
import type { Comment, Issue, Label, PullRequest } from '../../src/core/github/types.js'
import { FakeGitHub } from './fake-github.js'
import type {
  BlockedBySummary,
  FakeGitHubOptions,
  SeedComment,
  SeedIssue,
  SeedPullRequest,
  WriteCall,
  WriteEntry,
} from './fake-github.js'

/** The default start of the clock. */
const START = '2026-12-11T10:00:00Z'
const START_MS = Date.parse(START)
/** The path prefix of the default repo test-owner/test-repo. */
const REPO = '/repos/test-owner/test-repo'

/** The 9 keys of Issue, the 12 of PullRequest, the 5 of Comment, the 3 of Label. */
const ISSUE_KEYS = [
  'id',
  'number',
  'title',
  'body',
  'state',
  'author',
  'labels',
  'milestone',
  'total_blocked_by',
]
const PR_KEYS = [
  'number',
  'title',
  'state',
  'draft',
  'merged',
  'merged_at',
  'head_ref',
  'head_sha',
  'base_ref',
  'labels',
  'mergeable',
  'mergeable_state',
]
const COMMENT_KEYS = ['id', 'author', 'body', 'created_at', 'updated_at']
const LABEL_KEYS = ['name', 'color', 'description']

/** ISO UTC with no milliseconds. */
const ISO_SECONDS = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/

/** The nth made-up sha: n in hex, padded to 40 lower-case hex digits. */
function madeUpSha(n: number): string {
  return n.toString(16).padStart(40, '0')
}

/** A sha that is no made-up sha of these tests. */
const OTHER_SHA = 'f'.repeat(40)

/** GitHub's error line, as GitHubApiError has it. */
function answered(status: number, method: HttpMethod, path: string, text: string): string {
  return `GitHub answered ${status} to ${method} ${path}: ${text}.`
}

interface WantError {
  readonly status: number
  readonly method: HttpMethod
  readonly path: string
  readonly tries: number
  readonly message: string
}

/** A 404, path after the repo prefix. */
function notFound(method: HttpMethod, path: string): WantError {
  const full = `${REPO}${path}`
  return {
    status: 404,
    method,
    path: full,
    tries: 1,
    message: answered(404, method, full, 'Not Found'),
  }
}

/** A 422, path after the repo prefix. */
function invalid(method: HttpMethod, path: string): WantError {
  const full = `${REPO}${path}`
  return {
    status: 422,
    method,
    path: full,
    tries: 1,
    message: answered(422, method, full, 'Validation Failed'),
  }
}

/** The 405 of a merge GitHub refuses. */
function notMergeable(n: number): WantError {
  const path = `${REPO}/pulls/${n}/merge`
  return {
    status: 405,
    method: 'PUT',
    path,
    tries: 1,
    message: `GitHub did not merge #${n}: it is not mergeable. GitHub answered 405 to PUT ${path}: Pull Request is not mergeable.`,
  }
}

/** The 409 of a merge whose head moved. */
function headMoved(n: number): WantError {
  const path = `${REPO}/pulls/${n}/merge`
  return {
    status: 409,
    method: 'PUT',
    path,
    tries: 1,
    message: `GitHub did not merge #${n}: the head changed since the check. GitHub answered 409 to PUT ${path}: Head branch was modified. Review and try the merge again.`,
  }
}

/** The markReady refusal of a draft. */
function leftDraft(n: number): WantError {
  return {
    status: 200,
    method: 'PATCH',
    path: `${REPO}/pulls/${n}`,
    tries: 0,
    message: `GitHub left #${n} a draft: the REST API cannot mark a pull request ready. Mark it ready on github.com.`,
  }
}

function expectApiError(err: unknown, want: WantError): void {
  expect(err).toBeInstanceOf(GitHubApiError)
  const e = err as GitHubApiError
  expect(e).toBeInstanceOf(HydraError)
  expect(e.code).toBe('GITHUB_ERROR')
  expect(e.message).toBe(want.message)
  expect({ status: e.status, method: e.method, path: e.path, tries: e.tries }).toEqual({
    status: want.status,
    method: want.method,
    path: want.path,
    tries: want.tries,
  })
}

function expectTypeError(err: unknown, message: string): void {
  expect(err).toBeInstanceOf(TypeError)
  expect(err).not.toBeInstanceOf(HydraError)
  expect((err as TypeError).message).toBe(message)
}

function expectUsage(err: unknown, message: string): void {
  expect(err).toBeInstanceOf(HydraError)
  expect(err).not.toBeInstanceOf(GitHubApiError)
  expect((err as HydraError).code).toBe('USAGE')
  expect((err as HydraError).message).toBe(message)
}

/** Runs a call: it must not throw, must give a promise, and the promise must reject. */
async function rejectionOf(run: () => Promise<unknown>): Promise<unknown> {
  let promise: Promise<unknown> | undefined
  expect(() => {
    promise = run()
  }).not.toThrow()
  expect(promise).toBeInstanceOf(Promise)
  try {
    await promise
  } catch (err) {
    return err
  }
  throw new Error('the call resolved, but it should reject')
}

/** Runs a call: it must not throw, must give a promise, and the promise must resolve. */
async function resultOf<T>(run: () => Promise<T>): Promise<T> {
  let promise: Promise<T> | undefined
  expect(() => {
    promise = run()
  }).not.toThrow()
  expect(promise).toBeInstanceOf(Promise)
  return (await promise) as T
}

/** Frozen, with exactly these keys. */
function expectShape(value: unknown, keys: readonly string[]): void {
  expect(Object.isFrozen(value)).toBe(true)
  expect(Object.keys(value as object).sort()).toEqual([...keys].sort())
}

function expectIssueShape(value: Issue): void {
  expectShape(value, ISSUE_KEYS)
  expect(Object.isFrozen(value.labels)).toBe(true)
}

function expectPullShape(value: PullRequest): void {
  expectShape(value, PR_KEYS)
  expect(Object.isFrozen(value.labels)).toBe(true)
}

function numbers(list: readonly { readonly number: number }[]): number[] {
  return list.map((item) => item.number)
}

function names(list: readonly Label[]): string[] {
  return list.map((label) => label.name)
}

describe('item 1: FakeGitHub is a GitHubClient (npm run typecheck)', () => {
  it('assigns to a GitHubClient and has every call', () => {
    const client: GitHubClient = new FakeGitHub()
    const calls = [
      'listIssues',
      'getIssue',
      'createIssue',
      'updateIssue',
      'closeIssue',
      'addLabels',
      'removeLabel',
      'listRepoLabels',
      'ensureLabels',
      'openPullRequest',
      'getPullRequest',
      'listPullRequests',
      'markReady',
      'mergePullRequest',
      'listComments',
      'createComment',
      'updateComment',
      'listBlockedBy',
      'addBlockedBy',
      'removeBlockedBy',
      'listMilestones',
      'currentMilestone',
      'closeMilestone',
    ] as const
    for (const call of calls) expect(typeof client[call]).toBe('function')
  })

  it('exports the types the spec names', () => {
    expectTypeOf<WriteCall>().toEqualTypeOf<
      | 'createIssue'
      | 'updateIssue'
      | 'closeIssue'
      | 'addLabels'
      | 'removeLabel'
      | 'ensureLabels'
      | 'openPullRequest'
      | 'markReady'
      | 'mergePullRequest'
      | 'createComment'
      | 'updateComment'
      | 'addBlockedBy'
      | 'removeBlockedBy'
      | 'closeMilestone'
    >()
    expectTypeOf<WriteEntry['call']>().toEqualTypeOf<WriteCall>()
    expectTypeOf<keyof BlockedBySummary>().toEqualTypeOf<'blocked_by' | 'total_blocked_by'>()
    expectTypeOf<BlockedBySummary['blocked_by']>().toEqualTypeOf<number>()
    expectTypeOf<BlockedBySummary['total_blocked_by']>().toEqualTypeOf<number>()

    const options: FakeGitHubOptions = {
      repo: 'test-owner/test-repo',
      login: 'test-bot',
      start: START,
    }
    const issue: SeedIssue = {
      title: 'HL-1 one',
      body: '',
      state: 'open',
      author: 'test-owner',
      labels: [],
      milestone: null,
    }
    const pull: SeedPullRequest = {
      title: 'HL-1 one',
      head: 'hl/1-one',
      base: 'main',
      body: '',
      draft: false,
      state: 'open',
      merged: false,
      author: 'test-owner',
      labels: [],
      head_sha: madeUpSha(1),
      mergeable: true,
      mergeable_state: 'clean',
    }
    const comment: SeedComment = { body: 'hi', author: 'test-owner', created_at: START }
    const fake = new FakeGitHub(options)
    fake.seedIssue(issue)
    fake.seedPullRequest(pull)
    fake.seedComment(1, comment)
    const summary: BlockedBySummary = fake.blockedBySummary(1)
    const entries: readonly WriteEntry[] = fake.writes
    expect(summary).toEqual({ blocked_by: 0, total_blocked_by: 0 })
    expect(entries).toEqual([])
  })
})

describe('item 2: one number sequence, ids, PRs on the issue calls', () => {
  it('gives issues and PRs one sequence from 1, seeded or created', async () => {
    const fake = new FakeGitHub()
    const a = fake.seedIssue({ title: 'HL-1 a' })
    const b = fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    const c = await fake.createIssue({ title: 'HL-2 c', body: '' })
    const d = await fake.openPullRequest({
      head: 'hl/2-c',
      base: 'main',
      title: 'HL-2 c',
      body: '',
    })
    const e = fake.seedIssue({ title: 'HL-3 e' })
    expect([a.number, b.number, c.number, d.number, e.number]).toEqual([1, 2, 3, 4, 5])
  })

  it('gives an issue or PR the id 1000000 + number', async () => {
    const fake = new FakeGitHub()
    const a = fake.seedIssue({ title: 'HL-1 a' })
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    const c = await fake.createIssue({ title: 'HL-2 c', body: '' })
    expect(a.id).toBe(1000001)
    expect(c.id).toBe(1000003)
    expect((await fake.getIssue(1)).id).toBe(1000001)
    expect((await fake.getIssue(2)).id).toBe(1000002)
  })

  it('gives comment ids from their own sequence, 2000001 up', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a' })
    const first = fake.seedComment(1, { body: 'one' })
    const second = await fake.createComment(1, 'two')
    const next = fake.seedIssue({ title: 'HL-2 b' })
    const third = await fake.createComment(2, 'three')
    expect([first.id, second.id, third.id]).toEqual([2000001, 2000002, 2000003])
    expect(next.number).toBe(2)
  })

  it('getIssue gives a PR as an issue', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a' })
    fake.seedPullRequest({
      title: 'HL-1 pr',
      head: 'hl/1-a',
      body: 'Closes #1',
      labels: ['loop-go'],
    })
    const issue = await resultOf(() => fake.getIssue(2))
    expect(issue).toEqual({
      id: 1000002,
      number: 2,
      title: 'HL-1 pr',
      body: 'Closes #1',
      state: 'open',
      author: 'test-owner',
      labels: ['loop-go'],
      milestone: null,
      total_blocked_by: null,
    })
    expectIssueShape(issue)
  })

  it('listIssues drops PRs, open, closed and all', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a' })
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    fake.seedIssue({ title: 'HL-2 b', state: 'closed' })
    fake.seedPullRequest({ title: 'HL-2 b', head: 'hl/2-b', merged: true })
    expect(numbers(await fake.listIssues())).toEqual([1])
    expect(numbers(await fake.listIssues({ state: 'closed' }))).toEqual([3])
    expect(numbers(await fake.listIssues({ state: 'all' }))).toEqual([3, 1])
  })

  it('getPullRequest on an issue number is a 404', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a' })
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    expectApiError(await rejectionOf(() => fake.getPullRequest(1)), notFound('GET', '/pulls/1'))
    expect((await fake.getPullRequest(2)).number).toBe(2)
  })
})

describe('item 3: blocker counts', () => {
  /** Issues 1 to 4; 1 and 2 block 3; 1 blocks 4. */
  function world(): FakeGitHub {
    const fake = new FakeGitHub()
    for (const n of [1, 2, 3, 4]) fake.seedIssue({ title: `HL-${n} issue` })
    fake.seedBlockedBy(3, 1)
    fake.seedBlockedBy(3, 2)
    fake.seedBlockedBy(4, 1)
    return fake
  }

  it('gives blocked_by (open) and total_blocked_by (all)', () => {
    const fake = world()
    expect(fake.blockedBySummary(3)).toEqual({ blocked_by: 2, total_blocked_by: 2 })
    expect(fake.blockedBySummary(4)).toEqual({ blocked_by: 1, total_blocked_by: 1 })
    expect(fake.blockedBySummary(1)).toEqual({ blocked_by: 0, total_blocked_by: 0 })
  })

  it('counts a closed blocker in the total only', () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a', state: 'closed' })
    fake.seedIssue({ title: 'HL-2 b', state: 'closed' })
    fake.seedIssue({ title: 'HL-3 c' })
    fake.seedBlockedBy(3, 1)
    fake.seedBlockedBy(3, 2)
    expect(fake.blockedBySummary(3)).toEqual({ blocked_by: 0, total_blocked_by: 2 })
  })

  it('closing a blocker lowers blocked_by of every issue it blocks; the total stays', async () => {
    const fake = world()
    await fake.closeIssue(1)
    expect(fake.blockedBySummary(3)).toEqual({ blocked_by: 1, total_blocked_by: 2 })
    expect(fake.blockedBySummary(4)).toEqual({ blocked_by: 0, total_blocked_by: 1 })
    await fake.closeIssue(2, 'not_planned')
    expect(fake.blockedBySummary(3)).toEqual({ blocked_by: 0, total_blocked_by: 2 })
  })

  it('addBlockedBy and removeBlockedBy change both counts', async () => {
    const fake = world()
    await resultOf(() => fake.addBlockedBy(4, 2))
    expect(fake.blockedBySummary(4)).toEqual({ blocked_by: 2, total_blocked_by: 2 })
    await resultOf(() => fake.removeBlockedBy(3, 1))
    expect(fake.blockedBySummary(3)).toEqual({ blocked_by: 1, total_blocked_by: 1 })
  })

  it('listBlockedBy gives each blocker with its state now, in the order linked', async () => {
    const fake = new FakeGitHub()
    for (const n of [1, 2, 3]) fake.seedIssue({ title: `HL-${n} issue` })
    fake.seedBlockedBy(3, 2)
    await fake.addBlockedBy(3, 1)
    let list = await resultOf(() => fake.listBlockedBy(3))
    expect(numbers(list)).toEqual([2, 1])
    expect(list.map((issue) => issue.state)).toEqual(['open', 'open'])
    expect(list.map((issue) => issue.id)).toEqual([1000002, 1000001])
    await fake.closeIssue(2)
    list = await fake.listBlockedBy(3)
    expect(list.map((issue) => issue.state)).toEqual(['closed', 'open'])
    expect(await fake.listBlockedBy(1)).toEqual([])
  })

  it('a repeat add is ok and changes nothing', async () => {
    const fake = world()
    await expect(fake.addBlockedBy(3, 1)).resolves.toBeUndefined()
    expect(numbers(await fake.listBlockedBy(3))).toEqual([1, 2])
    expect(fake.blockedBySummary(3)).toEqual({ blocked_by: 2, total_blocked_by: 2 })
  })

  it('a remove of a link that is not there is ok and changes nothing', async () => {
    const fake = world()
    await expect(fake.removeBlockedBy(4, 2)).resolves.toBeUndefined()
    await fake.removeBlockedBy(3, 1)
    await expect(fake.removeBlockedBy(3, 1)).resolves.toBeUndefined()
    expect(numbers(await fake.listBlockedBy(3))).toEqual([2])
    expect(numbers(await fake.listBlockedBy(4))).toEqual([1])
  })

  it('a self link is a 422 and adds nothing', async () => {
    const fake = world()
    const err = await rejectionOf(() => fake.addBlockedBy(3, 3))
    expectApiError(err, invalid('POST', '/issues/3/dependencies/blocked_by'))
    expect(fake.blockedBySummary(3)).toEqual({ blocked_by: 2, total_blocked_by: 2 })
  })

  it('blockedBySummary and seedBlockedBy throw on a missing issue; seedBlockedBy on a self link', () => {
    const fake = world()
    expect(() => fake.blockedBySummary(99)).toThrow()
    expect(() => fake.seedBlockedBy(99, 1)).toThrow()
    expect(() => fake.seedBlockedBy(1, 99)).toThrow()
    expect(() => fake.seedBlockedBy(2, 2)).toThrow()
  })
})

describe('item 4: merge state', () => {
  it('a merge closes the PR, sets merged and merged_at, and gives a made-up sha', async () => {
    const fake = new FakeGitHub()
    const pr = fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    expect(pr.head_sha).toBe(madeUpSha(1))
    fake.advance(90_000)
    const result = await resultOf(() =>
      fake.mergePullRequest(1, { sha: madeUpSha(1), title: 'HL-1 a (#1)' }),
    )
    expect(result).toEqual({ sha: madeUpSha(2) })
    expectShape(result, ['sha'])
    const after = await fake.getPullRequest(1)
    expect(after).toMatchObject({
      state: 'closed',
      merged: true,
      merged_at: '2026-12-11T10:01:30Z',
    })
    expect((await fake.getIssue(1)).state).toBe('closed')
    const next = await fake.openPullRequest({
      head: 'hl/2-b',
      base: 'main',
      title: 'HL-2 b',
      body: '',
    })
    expect(next.head_sha).toBe(madeUpSha(3))
  })

  it('takes each merge method', async () => {
    for (const method of ['merge', 'squash', 'rebase'] as const) {
      const fake = new FakeGitHub()
      const pr = fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
      await expect(
        fake.mergePullRequest(1, { sha: pr.head_sha, title: 't', method }),
      ).resolves.toEqual({
        sha: madeUpSha(2),
      })
      expect((await fake.getPullRequest(1)).merged).toBe(true)
    }
  })

  it('mergeable null does not refuse', async () => {
    const fake = new FakeGitHub()
    const pr = fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a', mergeable: null })
    await resultOf(() => fake.mergePullRequest(1, { sha: pr.head_sha, title: 't' }))
    expect((await fake.getPullRequest(1)).merged).toBe(true)
  })

  const refused: ReadonlyArray<readonly [string, Omit<SeedPullRequest, 'title' | 'head'>]> = [
    ['closed', { state: 'closed' }],
    ['merged', { merged: true }],
    ['a draft', { draft: true }],
    ['mergeable false', { mergeable: false }],
  ]
  for (const [what, seed] of refused) {
    it(`a PR that is ${what} rejects with the 405 and stays as it was`, async () => {
      const fake = new FakeGitHub()
      const pr = fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a', ...seed })
      const before = await fake.getPullRequest(1)
      const err = await rejectionOf(() =>
        fake.mergePullRequest(1, { sha: pr.head_sha, title: 't' }),
      )
      expectApiError(err, notMergeable(1))
      expect(await fake.getPullRequest(1)).toEqual(before)
    })
  }

  it('a second merge rejects with the 405', async () => {
    const fake = new FakeGitHub()
    const pr = fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    await fake.mergePullRequest(1, { sha: pr.head_sha, title: 't' })
    const err = await rejectionOf(() => fake.mergePullRequest(1, { sha: pr.head_sha, title: 't' }))
    expectApiError(err, notMergeable(1))
  })

  it('a sha that is not the head rejects with the 409 and does not merge', async () => {
    const fake = new FakeGitHub()
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    const err = await rejectionOf(() => fake.mergePullRequest(1, { sha: OTHER_SHA, title: 't' }))
    expectApiError(err, headMoved(1))
    expect(await fake.getPullRequest(1)).toMatchObject({
      state: 'open',
      merged: false,
      merged_at: null,
    })
  })

  it('the 405 comes before the sha check', async () => {
    const fake = new FakeGitHub()
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a', draft: true })
    const err = await rejectionOf(() => fake.mergePullRequest(1, { sha: OTHER_SHA, title: 't' }))
    expectApiError(err, notMergeable(1))
  })

  it('markReady on a draft rejects and the PR stays a draft', async () => {
    const fake = new FakeGitHub()
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a', draft: true })
    expectApiError(await rejectionOf(() => fake.markReady(1)), leftDraft(1))
    expect((await fake.getPullRequest(1)).draft).toBe(true)
  })

  it('markReady on a ready PR gives the PR', async () => {
    const fake = new FakeGitHub()
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    const pr = await resultOf(() => fake.markReady(1))
    expect(pr).toEqual(await fake.getPullRequest(1))
    expect(pr.draft).toBe(false)
  })
})

describe('item 5: the write log', () => {
  /** Login test-bot; issues 1 (by test-bot) and 2; PR 3; comment 2000001 on 1 by test-bot. */
  function world(): { fake: FakeGitHub; pr: PullRequest; comment: Comment } {
    const fake = new FakeGitHub({ login: 'test-bot' })
    fake.seedIssue({ title: 'HL-1 one', author: 'test-bot' })
    fake.seedIssue({ title: 'HL-2 two' })
    const pr = fake.seedPullRequest({ title: 'HL-1 one', head: 'hl/1-one' })
    const comment = fake.seedComment(1, { body: 'first', author: 'test-bot' })
    fake.seedLabel({ name: 'bug', color: 'd73a4a', description: '' })
    return { fake, pr, comment }
  }

  type Run = (fake: FakeGitHub, pr: PullRequest, comment: Comment) => Promise<unknown>

  const resolving: ReadonlyArray<
    readonly [WriteCall, Run, (pr: PullRequest, comment: Comment) => unknown[]]
  > = [
    [
      'createIssue',
      (f) => f.createIssue({ title: 'HL-9 new', body: 'b', labels: ['bug'] }),
      () => [{ title: 'HL-9 new', body: 'b', labels: ['bug'] }],
    ],
    [
      'updateIssue',
      (f) => f.updateIssue(2, { title: 'HL-2 new' }, { force: true }),
      () => [2, { title: 'HL-2 new' }, { force: true }],
    ],
    ['closeIssue', (f) => f.closeIssue(2, 'not_planned'), () => [2, 'not_planned']],
    ['addLabels', (f) => f.addLabels(1, ['bug', 'p1']), () => [1, ['bug', 'p1']]],
    ['removeLabel', (f) => f.removeLabel(1, 'bug'), () => [1, 'bug']],
    [
      'ensureLabels',
      (f) => f.ensureLabels([{ name: 'hl:task', color: '0e8a16', description: 'A task' }]),
      () => [[{ name: 'hl:task', color: '0e8a16', description: 'A task' }]],
    ],
    [
      'openPullRequest',
      (f) =>
        f.openPullRequest({
          head: 'hl/2-two',
          base: 'main',
          title: 'HL-2 two',
          body: '',
          draft: true,
        }),
      () => [{ head: 'hl/2-two', base: 'main', title: 'HL-2 two', body: '', draft: true }],
    ],
    ['markReady', (f) => f.markReady(3), () => [3]],
    [
      'mergePullRequest',
      (f, pr) =>
        f.mergePullRequest(3, { sha: pr.head_sha, title: 'HL-1 one (#3)', method: 'squash' }),
      (pr) => [3, { sha: pr.head_sha, title: 'HL-1 one (#3)', method: 'squash' }],
    ],
    ['createComment', (f) => f.createComment(1, 'hello'), () => [1, 'hello']],
    ['updateComment', (f, pr, c) => f.updateComment(c.id, 'changed'), (pr, c) => [c.id, 'changed']],
    ['addBlockedBy', (f) => f.addBlockedBy(2, 1), () => [2, 1]],
    ['removeBlockedBy', (f) => f.removeBlockedBy(2, 1), () => [2, 1]],
    [
      'closeMilestone',
      (f) => {
        f.seedMilestone({ title: 'Sprint 1' })
        return f.closeMilestone(1)
      },
      () => [1],
    ],
  ]

  it('covers the 14 write calls', () => {
    expect(new Set(resolving.map(([call]) => call)).size).toBe(14)
  })

  for (const [call, run, args] of resolving) {
    it(`${call} adds one entry with its arguments`, async () => {
      const { fake, pr, comment } = world()
      expect(fake.writes).toEqual([])
      await resultOf(() => run(fake, pr, comment))
      expect(fake.writes).toEqual([{ call, args: args(pr, comment) }])
    })
  }

  const rejecting: ReadonlyArray<readonly [string, WriteCall, Run, unknown[]]> = [
    [
      'updateIssue, a 404',
      'updateIssue',
      (f) => f.updateIssue(99, { milestone: null }),
      [99, { milestone: null }],
    ],
    ['updateIssue, no field', 'updateIssue', (f) => f.updateIssue(1, {}), [1, {}]],
    ['closeIssue, a 404', 'closeIssue', (f) => f.closeIssue(99), [99]],
    [
      'closeIssue, a bad reason',
      'closeIssue',
      (f) => f.closeIssue(1, 'later' as never),
      [1, 'later'],
    ],
    ['addLabels, a 404', 'addLabels', (f) => f.addLabels(99, ['bug']), [99, ['bug']]],
    ['removeLabel, a bad number', 'removeLabel', (f) => f.removeLabel(0, 'bug'), [0, 'bug']],
    [
      'openPullRequest, a 422',
      'openPullRequest',
      (f) => f.openPullRequest({ head: 'hl/1-one', base: 'main', title: 't', body: '' }),
      [{ head: 'hl/1-one', base: 'main', title: 't', body: '' }],
    ],
    ['markReady, a 404', 'markReady', (f) => f.markReady(99), [99]],
    [
      'mergePullRequest, a 409',
      'mergePullRequest',
      (f) => f.mergePullRequest(3, { sha: OTHER_SHA, title: 't' }),
      [3, { sha: OTHER_SHA, title: 't' }],
    ],
    ['createComment, a 404', 'createComment', (f) => f.createComment(99, 'x'), [99, 'x']],
    ['updateComment, a 404', 'updateComment', (f) => f.updateComment(2000099, 'x'), [2000099, 'x']],
    ['addBlockedBy, a 422', 'addBlockedBy', (f) => f.addBlockedBy(1, 1), [1, 1]],
    ['removeBlockedBy, a 404', 'removeBlockedBy', (f) => f.removeBlockedBy(1, 99), [1, 99]],
    ['closeMilestone, a 404', 'closeMilestone', (f) => f.closeMilestone(99), [99]],
  ]

  for (const [what, call, run, args] of rejecting) {
    it(`logs the entry when the call then rejects: ${what}`, async () => {
      const { fake, pr, comment } = world()
      await rejectionOf(() => run(fake, pr, comment))
      expect(fake.writes).toEqual([{ call, args }])
    })
  }

  it('logs a call the guard refuses', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a' })
    await rejectionOf(() => fake.updateIssue(1, { title: 'HL-1 b' }))
    expect(fake.writes).toEqual([{ call: 'updateIssue', args: [1, { title: 'HL-1 b' }] }])
  })

  it('keeps the entries oldest first', async () => {
    const { fake } = world()
    await fake.createComment(1, 'a')
    await fake.closeIssue(99).catch(() => undefined)
    await fake.addLabels(1, ['x'])
    expect(fake.writes.map((entry) => entry.call)).toEqual([
      'createComment',
      'closeIssue',
      'addLabels',
    ])
  })

  it('leaves out trailing arguments that are undefined', async () => {
    const { fake, comment } = world()
    await fake.closeIssue(2, undefined)
    await fake.updateIssue(1, { labels: [] }, undefined)
    await fake.updateComment(comment.id, 'b', undefined)
    await fake.closeIssue(1)
    expect(fake.writes.map((entry) => entry.args)).toEqual([
      [2],
      [1, { labels: [] }],
      [comment.id, 'b'],
      [1],
    ])
  })

  it('adds nothing for reads, seeds and fake-only reads', async () => {
    const { fake } = world()
    await fake.listIssues({ state: 'all' })
    await fake.getIssue(1)
    await fake.getIssue(99).catch(() => undefined)
    await fake.listRepoLabels()
    await fake.getPullRequest(3)
    await fake.listPullRequests()
    await fake.listComments(1)
    await fake.listBlockedBy(1)
    fake.seedIssue({ title: 'HL-5 five' })
    fake.seedPullRequest({ title: 'HL-5 five', head: 'hl/5-five' })
    fake.seedComment(1, { body: 'more' })
    fake.seedLabel({ name: 'p1', color: 'b60205', description: '' })
    fake.seedBlockedBy(2, 1)
    fake.blockedBySummary(2)
    fake.now()
    expect(fake.writes).toEqual([])
    expect(fake.writes).toEqual([])
  })

  it('gives frozen entries with frozen deep copies of the arguments', async () => {
    const { fake } = world()
    const input = { title: 'HL-9 new', body: 'b', labels: ['bug'] }
    await fake.createIssue(input)
    input.title = 'changed'
    input.labels.push('p1')
    const log = fake.writes
    expect(Object.isFrozen(log)).toBe(true)
    const entry = log[0]
    expect(Object.isFrozen(entry)).toBe(true)
    expect(Object.isFrozen(entry.args)).toBe(true)
    const arg = entry.args[0] as { title: string; labels: string[] }
    expect(arg).not.toBe(input)
    expect(Object.isFrozen(arg)).toBe(true)
    expect(Object.isFrozen(arg.labels)).toBe(true)
    expect(arg).toEqual({ title: 'HL-9 new', body: 'b', labels: ['bug'] })
  })

  it('a list read earlier does not grow', async () => {
    const { fake } = world()
    const before = fake.writes
    await fake.createComment(1, 'a')
    expect(before).toEqual([])
    expect(fake.writes).toHaveLength(1)
  })

  it('a call whose arguments cannot be copied rejects with the clone error and logs nothing', async () => {
    const { fake } = world()
    const body = (): string => 'x'
    let cloneError: unknown
    try {
      structuredClone(body)
    } catch (err) {
      cloneError = err
    }
    const err = await rejectionOf(() => fake.createComment(1, body as never))
    expect((err as Error).name).toBe((cloneError as Error).name)
    expect((err as Error).message).toBe((cloneError as Error).message)
    expect(fake.writes).toEqual([])
  })
})

describe('item 6: the clock', () => {
  it('starts at 2026-12-11T10:00:00Z by default, or at start', () => {
    expect(new FakeGitHub().now()).toBe(START_MS)
    expect(new FakeGitHub({ start: '2027-01-02T03:04:05Z' }).now()).toBe(
      Date.parse('2027-01-02T03:04:05Z'),
    )
  })

  it('works unbound and as a now option', () => {
    const fake = new FakeGitHub()
    const { now } = fake
    expect(now()).toBe(START_MS)
    const options = { now: fake.now }
    fake.advance(5000)
    expect(options.now()).toBe(START_MS + 5000)
    expect(now()).toBe(START_MS + 5000)
  })

  it('moves only through advance', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(Date.parse('2030-01-01T00:00:00Z'))
      const fake = new FakeGitHub()
      expect(fake.now()).toBe(START_MS)
      vi.advanceTimersByTime(60_000)
      expect(fake.now()).toBe(START_MS)
      fake.advance(0)
      expect(fake.now()).toBe(START_MS)
      fake.advance(1500)
      fake.advance(2500)
      expect(fake.now()).toBe(START_MS + 4000)
    } finally {
      vi.useRealTimers()
    }
  })

  it('advance refuses a negative or not finite value with a TypeError', () => {
    const fake = new FakeGitHub()
    for (const ms of [-1, -0.5, NaN, Infinity, -Infinity, '5', null, undefined]) {
      expect(() => fake.advance(ms as number)).toThrow(TypeError)
    }
    expect(fake.now()).toBe(START_MS)
  })

  it('a start that Date.parse cannot read throws a TypeError', () => {
    expect(() => new FakeGitHub({ start: 'not a time' })).toThrow(TypeError)
  })

  it('writes times as ISO UTC with no milliseconds, dropped and not rounded', async () => {
    const fake = new FakeGitHub({ login: 'test-bot' })
    fake.seedIssue({ title: 'HL-1 a' })
    fake.advance(1999)
    const made = await fake.createComment(1, 'a')
    expect(made.created_at).toBe('2026-12-11T10:00:01Z')
    expect(made.updated_at).toBe('2026-12-11T10:00:01Z')
    fake.advance(60_500)
    const changed = await fake.updateComment(made.id, 'b')
    expect(changed.updated_at).toBe('2026-12-11T10:01:02Z')
    const seeded = fake.seedComment(1, { body: 'c' })
    expect(seeded.created_at).toBe('2026-12-11T10:01:02Z')
    const pr = fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    await fake.mergePullRequest(pr.number, { sha: pr.head_sha, title: 't' })
    expect((await fake.getPullRequest(pr.number)).merged_at).toBe('2026-12-11T10:01:02Z')
    for (const time of [made.created_at, changed.updated_at, seeded.created_at]) {
      expect(time).toMatch(ISO_SECONDS)
    }
  })

  it('a start with milliseconds or an offset still writes ISO UTC with no milliseconds', () => {
    const ms = new FakeGitHub({ start: '2026-12-11T10:00:00.900Z' })
    expect(ms.now()).toBe(START_MS + 900)
    ms.seedIssue({ title: 'HL-1 a' })
    expect(ms.seedComment(1, { body: 'a' }).created_at).toBe('2026-12-11T10:00:00Z')
    ms.advance(100)
    expect(ms.seedComment(1, { body: 'b' }).created_at).toBe('2026-12-11T10:00:01Z')

    const offset = new FakeGitHub({ start: '2026-12-11T11:00:00+01:00' })
    expect(offset.now()).toBe(START_MS)
    offset.seedIssue({ title: 'HL-1 a' })
    expect(offset.seedComment(1, { body: 'a' }).created_at).toBe(START)
  })
})

describe('item 7: the updateIssue and updateComment guards', () => {
  const noLoginIssue = (n: number): string =>
    `updateIssue: HydraLoop does not know its own login, so it does not change the title or body of #${n}.`
  const otherIssue = (n: number): string =>
    `updateIssue: #${n} was written by another user, and HydraLoop never edits issue text it did not write.`
  const noLoginComment = (id: number): string =>
    `updateComment: HydraLoop does not know its own login, so it does not change comment ${id}.`
  const otherComment = (id: number): string =>
    `updateComment: comment ${id} was written by another user, and HydraLoop never edits text it did not write.`

  it('updateIssue with no login refuses a title or body change at once, even on a missing issue', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a' })
    expectUsage(await rejectionOf(() => fake.updateIssue(1, { title: 'HL-1 b' })), noLoginIssue(1))
    expectUsage(await rejectionOf(() => fake.updateIssue(1, { body: 'b' })), noLoginIssue(1))
    expectUsage(
      await rejectionOf(() => fake.updateIssue(1, { title: 'HL-1 b', labels: ['x'] })),
      noLoginIssue(1),
    )
    expectUsage(await rejectionOf(() => fake.updateIssue(99, { title: 'x' })), noLoginIssue(99))
    expect(await fake.getIssue(1)).toMatchObject({ title: 'HL-1 a', body: '', labels: [] })
  })

  it('updateIssue refuses an issue another user wrote, or with author empty', async () => {
    const fake = new FakeGitHub({ login: 'test-bot' })
    fake.seedIssue({ title: 'HL-1 a' })
    fake.seedIssue({ title: 'HL-2 b', author: '' })
    expectUsage(await rejectionOf(() => fake.updateIssue(1, { title: 'HL-1 x' })), otherIssue(1))
    expectUsage(await rejectionOf(() => fake.updateIssue(2, { body: 'x' })), otherIssue(2))
    expect((await fake.getIssue(1)).title).toBe('HL-1 a')
  })

  it('updateIssue folds only A-Z when it compares the login', async () => {
    const fake = new FakeGitHub({ login: 'Test-Bot' })
    fake.seedIssue({ title: 'HL-1 a', author: 'test-bot' })
    const changed = await resultOf(() => fake.updateIssue(1, { title: 'HL-1 b', body: 'new' }))
    expect(changed).toMatchObject({ title: 'HL-1 b', body: 'new' })

    const accent = new FakeGitHub({ login: 'bot-\u00e9' })
    accent.seedIssue({ title: 'HL-1 a', author: 'bot-\u00c9' })
    expectUsage(await rejectionOf(() => accent.updateIssue(1, { title: 'x' })), otherIssue(1))
  })

  it('updateIssue with force passes, with no login or another author', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a', author: 'someone' })
    const changed = await resultOf(() => fake.updateIssue(1, { title: 'HL-1 b' }, { force: true }))
    expect(changed.title).toBe('HL-1 b')
    expect(changed.author).toBe('someone')
  })

  it('updateIssue with labels or milestone alone skips the guard', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a', author: 'someone' })
    expect((await resultOf(() => fake.updateIssue(1, { labels: ['bug'] }))).labels).toEqual(['bug'])
    expect((await resultOf(() => fake.updateIssue(1, { milestone: 4 }))).milestone).toBe(4)
  })

  it('updateComment with no login refuses at once, even on a missing comment', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a' })
    const comment = fake.seedComment(1, { body: 'a' })
    expectUsage(
      await rejectionOf(() => fake.updateComment(comment.id, 'b')),
      noLoginComment(comment.id),
    )
    expectUsage(await rejectionOf(() => fake.updateComment(2000099, 'b')), noLoginComment(2000099))
    expect((await fake.listComments(1))[0].body).toBe('a')
  })

  it('updateComment refuses a comment another user wrote, or with author empty', async () => {
    const fake = new FakeGitHub({ login: 'test-bot' })
    fake.seedIssue({ title: 'HL-1 a' })
    const other = fake.seedComment(1, { body: 'a' })
    const empty = fake.seedComment(1, { body: 'b', author: '' })
    expectUsage(await rejectionOf(() => fake.updateComment(other.id, 'x')), otherComment(other.id))
    expectUsage(await rejectionOf(() => fake.updateComment(empty.id, 'x')), otherComment(empty.id))
    expect((await fake.listComments(1)).map((c) => c.body)).toEqual(['a', 'b'])
  })

  it('updateComment folds only A-Z when it compares the login', async () => {
    const fake = new FakeGitHub({ login: 'TEST-BOT' })
    fake.seedIssue({ title: 'HL-1 a' })
    const mine = fake.seedComment(1, { body: 'a', author: 'test-bot' })
    expect((await resultOf(() => fake.updateComment(mine.id, 'b'))).body).toBe('b')

    const accent = new FakeGitHub({ login: 'bot-\u00e9' })
    accent.seedIssue({ title: 'HL-1 a' })
    const theirs = accent.seedComment(1, { body: 'a', author: 'bot-\u00c9' })
    expectUsage(
      await rejectionOf(() => accent.updateComment(theirs.id, 'x')),
      otherComment(theirs.id),
    )
  })

  it('updateComment with force passes, with no login or another author', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a' })
    const comment = fake.seedComment(1, { body: 'a', author: 'someone' })
    const changed = await resultOf(() => fake.updateComment(comment.id, 'b', { force: true }))
    expect(changed).toMatchObject({ body: 'b', author: 'someone' })
  })
})

describe('item 8: labels', () => {
  it('a seed adds a label the repo does not have, with ededed', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a', labels: ['bug'] })
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a', labels: ['loop-go'] })
    expect(await fake.listRepoLabels()).toEqual([
      { name: 'bug', color: 'ededed', description: '' },
      { name: 'loop-go', color: 'ededed', description: '' },
    ])
  })

  it('addLabels adds a missing label to the repo with ededed, and uses the repo name when one matches folded', async () => {
    const fake = new FakeGitHub()
    fake.seedLabel({ name: 'Bug', color: 'd73a4a', description: 'Broken' })
    fake.seedIssue({ title: 'HL-1 a' })
    await resultOf(() => fake.addLabels(1, ['bug', 'p1']))
    expect((await fake.getIssue(1)).labels).toEqual(['Bug', 'p1'])
    expect(await fake.listRepoLabels()).toEqual([
      { name: 'Bug', color: 'd73a4a', description: 'Broken' },
      { name: 'p1', color: 'ededed', description: '' },
    ])
  })

  it('does not add a label twice to an item, folded', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a', labels: ['bug'] })
    await fake.addLabels(1, ['BUG', 'Bug', 'p1', 'P1'])
    expect((await fake.getIssue(1)).labels).toEqual(['bug', 'p1'])
    expect(names(await fake.listRepoLabels())).toEqual(['bug', 'p1'])
  })

  it('folds only A-Z', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a', labels: ['caf\u00e9'] })
    await fake.addLabels(1, ['CAF\u00c9'])
    expect((await fake.getIssue(1)).labels).toEqual(['caf\u00e9', 'CAF\u00c9'])
    expect(names(await fake.listRepoLabels())).toEqual(['caf\u00e9', 'CAF\u00c9'])
  })

  it('createIssue and updateIssue add missing labels the same way, deduped', async () => {
    const fake = new FakeGitHub()
    fake.seedLabel({ name: 'Bug', color: 'd73a4a', description: '' })
    const made = await fake.createIssue({
      title: 'HL-1 a',
      body: '',
      labels: ['bug', 'new', 'NEW'],
    })
    expect(made.labels).toEqual(['Bug', 'new'])
    const changed = await fake.updateIssue(1, { labels: ['other', 'BUG'] })
    expect(changed.labels).toEqual(['other', 'Bug'])
    expect(await fake.listRepoLabels()).toEqual([
      { name: 'Bug', color: 'd73a4a', description: '' },
      { name: 'new', color: 'ededed', description: '' },
      { name: 'other', color: 'ededed', description: '' },
    ])
  })

  it('addLabels works on a PR, and an empty list changes nothing', async () => {
    const fake = new FakeGitHub()
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    await fake.addLabels(1, ['loop-go'])
    expect((await fake.getPullRequest(1)).labels).toEqual(['loop-go'])
    await resultOf(() => fake.addLabels(1, []))
    expect((await fake.getPullRequest(1)).labels).toEqual(['loop-go'])
    expect(names(await fake.listRepoLabels())).toEqual(['loop-go'])
  })

  it('addLabels on a missing number is a 404', async () => {
    const fake = new FakeGitHub()
    expectApiError(
      await rejectionOf(() => fake.addLabels(9, ['bug'])),
      notFound('POST', '/issues/9/labels'),
    )
  })

  it('removeLabel takes the label off, folded, and keeps the repo label', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a', labels: ['Bug', 'p1'] })
    await resultOf(() => fake.removeLabel(1, 'BUG'))
    expect((await fake.getIssue(1)).labels).toEqual(['p1'])
    expect(names(await fake.listRepoLabels())).toEqual(['Bug', 'p1'])
  })

  it('removeLabel of a label not on it, or on a missing number, is ok', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a', labels: ['p1'] })
    await expect(fake.removeLabel(1, 'bug')).resolves.toBeUndefined()
    await expect(fake.removeLabel(99, 'p1')).resolves.toBeUndefined()
    expect((await fake.getIssue(1)).labels).toEqual(['p1'])
  })

  it('ensureLabels adds only the missing ones, in order, and gives their names', async () => {
    const fake = new FakeGitHub()
    fake.seedLabel({ name: 'Loop-Go', color: '000000', description: 'kept' })
    const added = await resultOf(() =>
      fake.ensureLabels([
        { name: 'loop-go', color: '0e8a16', description: 'Go' },
        { name: 'hl:task', color: '1d76db', description: 'A task' },
        { name: 'hl:manual', color: 'fbca04', description: 'Manual' },
        { name: 'HL:TASK', color: 'ffffff', description: 'twice' },
      ]),
    )
    expect(added).toEqual(['hl:task', 'hl:manual'])
    expect(await fake.listRepoLabels()).toEqual([
      { name: 'Loop-Go', color: '000000', description: 'kept' },
      { name: 'hl:task', color: '1d76db', description: 'A task' },
      { name: 'hl:manual', color: 'fbca04', description: 'Manual' },
    ])
    expect(
      await fake.ensureLabels([{ name: 'hl:task', color: '1d76db', description: '' }]),
    ).toEqual([])
  })

  it('seedLabel leaves a label that is there, folded, as it is', async () => {
    const fake = new FakeGitHub()
    fake.seedLabel({ name: 'bug', color: 'd73a4a', description: 'one' })
    fake.seedLabel({ name: 'BUG', color: '000000', description: 'two' })
    expect(await fake.listRepoLabels()).toEqual([
      { name: 'bug', color: 'd73a4a', description: 'one' },
    ])
  })
})

describe('item 9: errors', () => {
  /** Login test-bot; issue 1, PR 2. */
  function world(): FakeGitHub {
    const fake = new FakeGitHub({ login: 'test-bot' })
    fake.seedIssue({ title: 'HL-1 a', author: 'test-bot' })
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    return fake
  }

  type Run = (fake: FakeGitHub) => Promise<unknown>

  const missing: ReadonlyArray<readonly [string, Run, HttpMethod, string]> = [
    ['getIssue', (f) => f.getIssue(99), 'GET', '/issues/99'],
    ['updateIssue labels', (f) => f.updateIssue(99, { labels: ['x'] }), 'PATCH', '/issues/99'],
    ['updateIssue milestone', (f) => f.updateIssue(99, { milestone: null }), 'PATCH', '/issues/99'],
    [
      'updateIssue title, the guard read',
      (f) => f.updateIssue(99, { title: 'x' }),
      'GET',
      '/issues/99',
    ],
    [
      'updateIssue title with force',
      (f) => f.updateIssue(99, { title: 'x' }, { force: true }),
      'PATCH',
      '/issues/99',
    ],
    ['closeIssue', (f) => f.closeIssue(99), 'PATCH', '/issues/99'],
    ['addLabels', (f) => f.addLabels(99, ['x']), 'POST', '/issues/99/labels'],
    ['getPullRequest, missing', (f) => f.getPullRequest(99), 'GET', '/pulls/99'],
    ['getPullRequest, an issue', (f) => f.getPullRequest(1), 'GET', '/pulls/1'],
    ['markReady, missing', (f) => f.markReady(99), 'PATCH', '/pulls/99'],
    ['markReady, an issue', (f) => f.markReady(1), 'PATCH', '/pulls/1'],
    [
      'mergePullRequest, missing',
      (f) => f.mergePullRequest(99, { sha: madeUpSha(1), title: 't' }),
      'PUT',
      '/pulls/99/merge',
    ],
    [
      'mergePullRequest, an issue',
      (f) => f.mergePullRequest(1, { sha: madeUpSha(1), title: 't' }),
      'PUT',
      '/pulls/1/merge',
    ],
    ['listComments', (f) => f.listComments(99), 'GET', '/issues/99/comments?per_page=100'],
    ['createComment', (f) => f.createComment(99, 'x'), 'POST', '/issues/99/comments'],
    [
      'updateComment, the guard read',
      (f) => f.updateComment(2000099, 'x'),
      'GET',
      '/issues/comments/2000099',
    ],
    [
      'updateComment with force',
      (f) => f.updateComment(2000099, 'x', { force: true }),
      'PATCH',
      '/issues/comments/2000099',
    ],
    [
      'listBlockedBy',
      (f) => f.listBlockedBy(99),
      'GET',
      '/issues/99/dependencies/blocked_by?per_page=100',
    ],
    ['addBlockedBy, missing blocker', (f) => f.addBlockedBy(1, 99), 'GET', '/issues/99'],
    ['addBlockedBy, both missing', (f) => f.addBlockedBy(98, 99), 'GET', '/issues/99'],
    [
      'addBlockedBy, missing number',
      (f) => f.addBlockedBy(99, 1),
      'POST',
      '/issues/99/dependencies/blocked_by',
    ],
    ['removeBlockedBy, missing blocker', (f) => f.removeBlockedBy(1, 99), 'GET', '/issues/99'],
    [
      'removeBlockedBy, missing number',
      (f) => f.removeBlockedBy(99, 1),
      'GET',
      '/issues/99/dependencies/blocked_by?per_page=100',
    ],
  ]

  for (const [what, run, method, path] of missing) {
    it(`404: ${what}`, async () => {
      const fake = world()
      expectApiError(await rejectionOf(() => run(fake)), notFound(method, path))
    })
  }

  it('422: a second open PR with the same head and base', async () => {
    const fake = world()
    const err = await rejectionOf(() =>
      fake.openPullRequest({ head: 'hl/1-a', base: 'main', title: 't', body: '' }),
    )
    expectApiError(err, invalid('POST', '/pulls'))
  })

  it('422: a self link', async () => {
    const fake = world()
    expectApiError(
      await rejectionOf(() => fake.addBlockedBy(1, 1)),
      invalid('POST', '/issues/1/dependencies/blocked_by'),
    )
  })

  it('405 and 409: a merge GitHub refuses', async () => {
    const fake = world()
    fake.seedPullRequest({ title: 'HL-2 b', head: 'hl/2-b', mergeable: false })
    const pr = await fake.getPullRequest(3)
    expectApiError(
      await rejectionOf(() => fake.mergePullRequest(3, { sha: pr.head_sha, title: 't' })),
      notMergeable(3),
    )
    expectApiError(
      await rejectionOf(() => fake.mergePullRequest(2, { sha: OTHER_SHA, title: 't' })),
      headMoved(2),
    )
  })

  it('takes its paths from the repo option, and fake.repo is frozen', async () => {
    const plain = new FakeGitHub()
    expect(plain.repo).toEqual({ owner: 'test-owner', name: 'test-repo' })
    expect(Object.isFrozen(plain.repo)).toBe(true)
    expect(plain.seedIssue({ title: 'HL-1 a' }).author).toBe('test-owner')

    const fake = new FakeGitHub({ repo: 'acme/widgets' })
    expect(fake.repo).toEqual({ owner: 'acme', name: 'widgets' })
    expect(Object.isFrozen(fake.repo)).toBe(true)
    expect(fake.seedIssue({ title: 'HL-1 a' }).author).toBe('acme')
    const err = await rejectionOf(() => fake.getIssue(9))
    expect((err as GitHubApiError).path).toBe('/repos/acme/widgets/issues/9')
    expect((err as GitHubApiError).message).toBe(
      'GitHub answered 404 to GET /repos/acme/widgets/issues/9: Not Found.',
    )
  })

  it('a repo with no / throws a TypeError', () => {
    expect(() => new FakeGitHub({ repo: 'widgets' })).toThrow(TypeError)
  })

  const BAD_NUMBERS: readonly unknown[] = [0, -1, 1.5, NaN, Infinity, 2 ** 53, '1', null]

  const numberCalls: ReadonlyArray<
    readonly [string, (fake: FakeGitHub, n: number) => Promise<unknown>]
  > = [
    ['getIssue', (f, n) => f.getIssue(n)],
    ['updateIssue', (f, n) => f.updateIssue(n, { milestone: null })],
    ['closeIssue', (f, n) => f.closeIssue(n)],
    ['addLabels', (f, n) => f.addLabels(n, ['x'])],
    ['removeLabel', (f, n) => f.removeLabel(n, 'x')],
    ['getPullRequest', (f, n) => f.getPullRequest(n)],
    ['markReady', (f, n) => f.markReady(n)],
    ['mergePullRequest', (f, n) => f.mergePullRequest(n, { sha: madeUpSha(1), title: 't' })],
    ['listComments', (f, n) => f.listComments(n)],
    ['createComment', (f, n) => f.createComment(n, 'x')],
    ['listBlockedBy', (f, n) => f.listBlockedBy(n)],
    ['addBlockedBy', (f, n) => f.addBlockedBy(n, 1)],
    ['removeBlockedBy', (f, n) => f.removeBlockedBy(n, 1)],
  ]

  for (const [call, run] of numberCalls) {
    it(`${call}: a bad number rejects with the real TypeError`, async () => {
      const fake = world()
      for (const bad of BAD_NUMBERS) {
        const err = await rejectionOf(() => run(fake, bad as number))
        expectTypeError(err, `${call}: number must be a whole number of 1 or more`)
      }
    })
  }

  it('updateComment: a bad id rejects with the real TypeError', async () => {
    const fake = world()
    for (const bad of BAD_NUMBERS) {
      const err = await rejectionOf(() => fake.updateComment(bad as number, 'x', { force: true }))
      expectTypeError(err, 'updateComment: id must be a whole number of 1 or more')
    }
  })

  for (const call of ['addBlockedBy', 'removeBlockedBy'] as const) {
    it(`${call}: a bad blocker rejects with the real TypeError`, async () => {
      const fake = world()
      for (const bad of BAD_NUMBERS) {
        const err = await rejectionOf(() => fake[call](1, bad as number))
        expectTypeError(err, `${call}: blocker must be a whole number of 1 or more`)
      }
    })
  }

  it('a value outside a closed set rejects with the real TypeError', async () => {
    const fake = world()
    expectTypeError(
      await rejectionOf(() => fake.listIssues({ state: 'merged' as never })),
      'listIssues: query.state must be open, closed or all',
    )
    expectTypeError(
      await rejectionOf(() => fake.listPullRequests({ state: 'merged' as never })),
      'listPullRequests: query.state must be open, closed or all',
    )
    expectTypeError(
      await rejectionOf(() => fake.closeIssue(1, 'duplicate' as never)),
      'closeIssue: reason must be completed or not_planned',
    )
    expectTypeError(
      await rejectionOf(() =>
        fake.mergePullRequest(2, { sha: madeUpSha(1), title: 't', method: 'fast' as never }),
      ),
      'mergePullRequest: options.method must be merge, squash or rebase',
    )
    expectTypeError(
      await rejectionOf(() => fake.updateIssue(1, {})),
      'updateIssue: fields must change the title, body, labels or milestone',
    )
    expect((await fake.getIssue(1)).state).toBe('open')
    expect((await fake.getPullRequest(2)).merged).toBe(false)
  })
})

describe('item 10: given values are frozen, exact and fixed', () => {
  /** Login test-bot; issue 1 by test-bot with a label; PR 2 with a label; issue 3 blocks 1. */
  async function world(): Promise<{ fake: FakeGitHub; comment: Comment }> {
    const fake = new FakeGitHub({ login: 'test-bot' })
    fake.seedIssue({ title: 'HL-1 a', author: 'test-bot', labels: ['bug'] })
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a', labels: ['loop-go'] })
    fake.seedIssue({ title: 'HL-3 c' })
    fake.seedBlockedBy(1, 3)
    const comment = await fake.createComment(1, 'a')
    return { fake, comment }
  }

  it('every Issue a call gives is frozen with exactly the Issue keys', async () => {
    const { fake } = await world()
    const given: Issue[] = [
      await fake.getIssue(1),
      await fake.getIssue(2),
      ...(await fake.listIssues({ state: 'all' })),
      await fake.createIssue({ title: 'HL-4 d', body: '', labels: ['bug'] }),
      await fake.updateIssue(1, { labels: ['bug', 'p1'] }),
      await fake.closeIssue(4),
      ...(await fake.listBlockedBy(1)),
    ]
    expect(given).toHaveLength(8)
    for (const issue of given) expectIssueShape(issue)
  })

  it('every PullRequest a call gives is frozen with exactly the PullRequest keys', async () => {
    const { fake } = await world()
    const given: PullRequest[] = [
      await fake.getPullRequest(2),
      ...(await fake.listPullRequests({ state: 'all' })),
      await fake.openPullRequest({ head: 'hl/3-c', base: 'main', title: 'HL-3 c', body: '' }),
      await fake.markReady(2),
    ]
    expect(given).toHaveLength(4)
    for (const pr of given) expectPullShape(pr)
  })

  it('every Comment, Label and MergeResult a call gives is frozen with exactly its keys', async () => {
    const { fake, comment } = await world()
    expectShape(comment, COMMENT_KEYS)
    expectShape(await fake.updateComment(comment.id, 'b'), COMMENT_KEYS)
    const comments = await fake.listComments(1)
    expect(comments).toHaveLength(1)
    for (const c of comments) expectShape(c, COMMENT_KEYS)
    const labels = await fake.listRepoLabels()
    expect(labels).toHaveLength(2)
    for (const label of labels) expectShape(label, LABEL_KEYS)
    const pr = await fake.getPullRequest(2)
    expectShape(await fake.mergePullRequest(2, { sha: pr.head_sha, title: 't' }), ['sha'])
  })

  it('a value given before does not change when the fake changes', async () => {
    const { fake, comment } = await world()
    const issue = await fake.getIssue(1)
    const listed = await fake.listIssues()
    const pr = await fake.getPullRequest(2)
    const blockers = await fake.listBlockedBy(1)
    const labels = await fake.listRepoLabels()
    const comments = await fake.listComments(1)

    await fake.addLabels(1, ['p1'])
    await fake.updateIssue(1, { title: 'HL-1 changed', milestone: 7 })
    await fake.closeIssue(3)
    await fake.addLabels(2, ['p2'])
    await fake.mergePullRequest(2, { sha: pr.head_sha, title: 't' })
    await fake.updateComment(comment.id, 'changed')
    fake.advance(60_000)

    expect(issue).toMatchObject({ title: 'HL-1 a', labels: ['bug'], milestone: null })
    expect(listed.find((i) => i.number === 3)?.state).toBe('open')
    expect(pr).toMatchObject({ state: 'open', merged: false, merged_at: null, labels: ['loop-go'] })
    expect(blockers[0].state).toBe('open')
    expect(names(labels)).toEqual(['bug', 'loop-go'])
    expect(comments[0].body).toBe('a')
    expect(comment.body).toBe('a')
  })

  it('each call gives a new object', async () => {
    const { fake } = await world()
    expect(await fake.getIssue(1)).not.toBe(await fake.getIssue(1))
    expect(await fake.getPullRequest(2)).not.toBe(await fake.getPullRequest(2))
    expect((await fake.listComments(1))[0]).not.toBe((await fake.listComments(1))[0])
  })
})

describe('item 14: lists', () => {
  it('listIssues filters by state, default open, newest first', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a' })
    fake.seedIssue({ title: 'HL-2 b', state: 'closed' })
    fake.seedIssue({ title: 'HL-3 c' })
    await fake.createIssue({ title: 'HL-4 d', body: '' })
    await fake.closeIssue(3)
    expect(numbers(await resultOf(() => fake.listIssues()))).toEqual([4, 1])
    expect(numbers(await fake.listIssues({}))).toEqual([4, 1])
    expect(numbers(await fake.listIssues({ state: 'open' }))).toEqual([4, 1])
    expect(numbers(await fake.listIssues({ state: 'closed' }))).toEqual([3, 2])
    expect(numbers(await fake.listIssues({ state: 'all' }))).toEqual([4, 3, 2, 1])
  })

  it('listIssues keeps issues with every label asked, folded', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a', labels: ['Bug', 'p1'] })
    fake.seedIssue({ title: 'HL-2 b', labels: ['bug'] })
    fake.seedIssue({ title: 'HL-3 c', labels: ['p1'] })
    fake.seedIssue({ title: 'HL-4 d' })
    expect(numbers(await fake.listIssues({ labels: ['bug'] }))).toEqual([2, 1])
    expect(numbers(await fake.listIssues({ labels: ['BUG', 'P1'] }))).toEqual([1])
    expect(numbers(await fake.listIssues({ labels: ['bug', 'none'] }))).toEqual([])
    expect(numbers(await fake.listIssues({ labels: [] }))).toEqual([4, 3, 2, 1])
  })

  it('listIssues keeps issues in the milestone asked, with the other filters', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a', milestone: 2 })
    fake.seedIssue({ title: 'HL-2 b', milestone: 3 })
    fake.seedIssue({ title: 'HL-3 c', milestone: 2, state: 'closed' })
    fake.seedIssue({ title: 'HL-4 d', milestone: 2, labels: ['p1'] })
    fake.seedIssue({ title: 'HL-5 e' })
    expect(numbers(await fake.listIssues({ milestone: 2 }))).toEqual([4, 1])
    expect(numbers(await fake.listIssues({ milestone: 2, state: 'all' }))).toEqual([4, 3, 1])
    expect(numbers(await fake.listIssues({ milestone: 2, labels: ['P1'] }))).toEqual([4])
    expect(numbers(await fake.listIssues({ milestone: 9 }))).toEqual([])
  })

  it('listPullRequests filters by state, default open, newest first', async () => {
    const fake = new FakeGitHub()
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    fake.seedIssue({ title: 'HL-2 b' })
    fake.seedPullRequest({ title: 'HL-3 c', head: 'hl/3-c', state: 'closed' })
    fake.seedPullRequest({ title: 'HL-4 d', head: 'hl/4-d', merged: true })
    await fake.openPullRequest({ head: 'hl/5-e', base: 'main', title: 'HL-5 e', body: '' })
    expect(numbers(await resultOf(() => fake.listPullRequests()))).toEqual([5, 1])
    expect(numbers(await fake.listPullRequests({ state: 'open' }))).toEqual([5, 1])
    expect(numbers(await fake.listPullRequests({ state: 'closed' }))).toEqual([4, 3])
    expect(numbers(await fake.listPullRequests({ state: 'all' }))).toEqual([5, 4, 3, 1])
  })

  it('listPullRequests filters by head, exactly', async () => {
    const fake = new FakeGitHub()
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a', base: 'release' })
    fake.seedPullRequest({ title: 'HL-3 c', head: 'hl/3-c' })
    expect(numbers(await fake.listPullRequests({ head: 'hl/1-a' }))).toEqual([2, 1])
    expect(numbers(await fake.listPullRequests({ head: 'HL/1-A' }))).toEqual([])
    expect(numbers(await fake.listPullRequests({ head: 'hl/1' }))).toEqual([])
  })

  it('listPullRequests gives mergeable null and mergeable_state empty', async () => {
    const fake = new FakeGitHub()
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    fake.seedPullRequest({ title: 'HL-2 b', head: 'hl/2-b', draft: true })
    fake.seedPullRequest({
      title: 'HL-3 c',
      head: 'hl/3-c',
      mergeable: false,
      mergeable_state: 'dirty',
    })
    const list = await fake.listPullRequests()
    expect(list.map((pr) => [pr.mergeable, pr.mergeable_state])).toEqual([
      [null, ''],
      [null, ''],
      [null, ''],
    ])
    const one = await fake.getPullRequest(1)
    expect([one.mergeable, one.mergeable_state]).toEqual([true, 'clean'])
    const listed = list.find((pr) => pr.number === 1)
    expect(listed).toEqual({ ...one, mergeable: null, mergeable_state: '' })
  })

  it('listComments is oldest first by created_at; equal times keep the order made', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a' })
    fake.advance(600_000)
    await fake.createComment(1, 'now')
    fake.seedComment(1, { body: 'early', created_at: '2026-12-11T09:00:00Z' })
    fake.seedComment(1, { body: 'same 1', created_at: '2026-12-11T09:30:00Z' })
    fake.seedComment(1, { body: 'same 2', created_at: '2026-12-11T09:30:00Z' })
    await fake.createComment(1, 'now too')
    fake.seedComment(1, { body: 'earliest', created_at: '2026-12-10T00:00:00Z' })
    const list = await resultOf(() => fake.listComments(1))
    expect(list.map((c) => c.body)).toEqual([
      'earliest',
      'early',
      'same 1',
      'same 2',
      'now',
      'now too',
    ])
  })

  it('listComments works on a PR', async () => {
    const fake = new FakeGitHub()
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    await fake.createComment(1, 'on the PR')
    expect((await fake.listComments(1)).map((c) => c.body)).toEqual(['on the PR'])
  })

  it('listRepoLabels is in the order added', async () => {
    const fake = new FakeGitHub()
    fake.seedLabel({ name: 'zeta', color: '000000', description: '' })
    fake.seedLabel({ name: 'alpha', color: '111111', description: '' })
    fake.seedIssue({ title: 'HL-1 a', labels: ['mid'] })
    await fake.addLabels(1, ['beta'])
    await fake.ensureLabels([{ name: 'aaa', color: '222222', description: '' }])
    await fake.createIssue({ title: 'HL-2 b', body: '', labels: ['omega'] })
    expect(names(await resultOf(() => fake.listRepoLabels()))).toEqual([
      'zeta',
      'alpha',
      'mid',
      'beta',
      'aaa',
      'omega',
    ])
  })
})

describe('item 15: changes and seed defaults', () => {
  it('updateIssue labels replaces every label; milestone null clears it', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a', labels: ['bug', 'p1'], milestone: 2 })
    expect((await fake.updateIssue(1, { labels: ['p2'] })).labels).toEqual(['p2'])
    expect((await fake.updateIssue(1, { labels: [] })).labels).toEqual([])
    expect((await fake.updateIssue(1, { milestone: 5 })).milestone).toBe(5)
    const cleared = await fake.updateIssue(1, { milestone: null })
    expect(cleared.milestone).toBeNull()
    expect(await fake.getIssue(1)).toMatchObject({ title: 'HL-1 a', labels: [], milestone: null })
  })

  it('updateIssue changes title and body, and works on a PR number', async () => {
    const fake = new FakeGitHub({ login: 'test-bot' })
    fake.seedIssue({ title: 'HL-1 a', author: 'test-bot' })
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a', author: 'test-bot' })
    const changed = await fake.updateIssue(1, { title: 'HL-1 b', body: 'Needs: #3' })
    expect(changed).toMatchObject({ number: 1, title: 'HL-1 b', body: 'Needs: #3', state: 'open' })
    const pr = await fake.updateIssue(2, { title: 'HL-1 pr', labels: ['loop-go'] })
    expect(pr).toMatchObject({ number: 2, title: 'HL-1 pr', labels: ['loop-go'] })
    expect(await fake.getPullRequest(2)).toMatchObject({ title: 'HL-1 pr', labels: ['loop-go'] })
  })

  it('closeIssue closes an issue; a second close changes nothing', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a' })
    const closed = await resultOf(() => fake.closeIssue(1))
    expect(closed).toMatchObject({ number: 1, state: 'closed' })
    const again = await resultOf(() => fake.closeIssue(1, 'not_planned'))
    expect(again).toEqual(closed)
  })

  it('closeIssue on a PR closes it with merged false', async () => {
    const fake = new FakeGitHub()
    fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    const closed = await fake.closeIssue(1)
    expect(closed).toMatchObject({ number: 1, state: 'closed' })
    expect(await fake.getPullRequest(1)).toMatchObject({
      state: 'closed',
      merged: false,
      merged_at: null,
    })
  })

  it('updateComment keeps created_at and sets updated_at to the clock', async () => {
    const fake = new FakeGitHub({ login: 'test-bot' })
    fake.seedIssue({ title: 'HL-1 a' })
    const made = await fake.createComment(1, 'a')
    fake.advance(300_000)
    const changed = await fake.updateComment(made.id, 'b')
    expect(changed).toEqual({
      id: made.id,
      author: 'test-bot',
      body: 'b',
      created_at: START,
      updated_at: '2026-12-11T10:05:00Z',
    })
    expect((await fake.listComments(1))[0]).toEqual(changed)
  })

  it('openPullRequest gives a new open PR with the spec fields', async () => {
    const fake = new FakeGitHub({ login: 'test-bot' })
    fake.seedIssue({ title: 'HL-1 a' })
    const pr = await resultOf(() =>
      fake.openPullRequest({ head: 'hl/1-a', base: 'main', title: 'HL-1 a', body: 'Closes #1' }),
    )
    expect(pr).toEqual({
      number: 2,
      title: 'HL-1 a',
      state: 'open',
      draft: false,
      merged: false,
      merged_at: null,
      head_ref: 'hl/1-a',
      head_sha: madeUpSha(1),
      base_ref: 'main',
      labels: [],
      mergeable: true,
      mergeable_state: 'clean',
    })
    expect(await fake.getIssue(2)).toMatchObject({ author: 'test-bot', body: 'Closes #1' })
    const draft = await fake.openPullRequest({
      head: 'hl/3-c',
      base: 'main',
      title: 'c',
      body: '',
      draft: true,
    })
    expect(draft).toMatchObject({ draft: true, mergeable_state: 'draft' })
  })

  it('openPullRequest refuses a second open PR with the same head and base, and allows the rest', async () => {
    const fake = new FakeGitHub()
    await fake.openPullRequest({ head: 'hl/1-a', base: 'main', title: 'a', body: '' })
    const err = await rejectionOf(() =>
      fake.openPullRequest({ head: 'hl/1-a', base: 'main', title: 'again', body: '' }),
    )
    expectApiError(err, invalid('POST', '/pulls'))
    expect(numbers(await fake.listPullRequests({ state: 'all' }))).toEqual([1])
    const other = await fake.openPullRequest({
      head: 'hl/1-a',
      base: 'release',
      title: 'b',
      body: '',
    })
    expect(other.number).toBe(2)
    await fake.closeIssue(1)
    const reopened = await fake.openPullRequest({
      head: 'hl/1-a',
      base: 'main',
      title: 'c',
      body: '',
    })
    expect(reopened.number).toBe(3)
  })

  it('createIssue and createComment write as the login, or test-bot with none', async () => {
    const fake = new FakeGitHub({ login: 'Some-Bot' })
    const issue = await resultOf(() =>
      fake.createIssue({ title: 'HL-1 a', body: 'b', labels: ['bug'], milestone: 3 }),
    )
    expect(issue).toEqual({
      id: 1000001,
      number: 1,
      title: 'HL-1 a',
      body: 'b',
      state: 'open',
      author: 'Some-Bot',
      labels: ['bug'],
      milestone: 3,
      total_blocked_by: 0,
    })
    expect((await fake.createComment(1, 'hi')).author).toBe('Some-Bot')
    await fake.openPullRequest({ head: 'hl/1-a', base: 'main', title: 'a', body: '' })
    expect((await fake.getIssue(2)).author).toBe('Some-Bot')

    const plain = new FakeGitHub()
    const made = await plain.createIssue({ title: 'HL-1 a', body: '' })
    expect(made).toMatchObject({ author: 'test-bot', labels: [], milestone: null })
    expect((await plain.createComment(1, 'hi')).author).toBe('test-bot')
    await plain.openPullRequest({ head: 'hl/1-a', base: 'main', title: 'a', body: '' })
    expect((await plain.getIssue(2)).author).toBe('test-bot')
  })

  it('seedIssue defaults', () => {
    const fake = new FakeGitHub()
    expect(fake.seedIssue({ title: 'HL-1 a' })).toEqual({
      id: 1000001,
      number: 1,
      title: 'HL-1 a',
      body: '',
      state: 'open',
      author: 'test-owner',
      labels: [],
      milestone: null,
      total_blocked_by: 0,
    })
  })

  it('seedPullRequest defaults', async () => {
    const fake = new FakeGitHub()
    const pr = fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a' })
    expect(pr).toEqual({
      number: 1,
      title: 'HL-1 a',
      state: 'open',
      draft: false,
      merged: false,
      merged_at: null,
      head_ref: 'hl/1-a',
      head_sha: madeUpSha(1),
      base_ref: 'main',
      labels: [],
      mergeable: true,
      mergeable_state: 'clean',
    })
    expect(await fake.getIssue(1)).toMatchObject({
      body: '',
      author: 'test-owner',
      milestone: null,
    })
    const draft = fake.seedPullRequest({ title: 'HL-2 b', head: 'hl/2-b', draft: true })
    expect(draft).toMatchObject({ draft: true, mergeable_state: 'draft' })
  })

  it('a merged seed is closed with merged_at the clock', () => {
    const fake = new FakeGitHub()
    fake.advance(120_000)
    const pr = fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a', merged: true })
    expect(pr).toMatchObject({ state: 'closed', merged: true, merged_at: '2026-12-11T10:02:00Z' })
  })

  it('a seed keeps the fields it is given', () => {
    const fake = new FakeGitHub()
    const issue = fake.seedIssue({
      title: 'HL-1 a',
      body: 'Needs: #9',
      state: 'closed',
      author: 'someone',
      labels: ['p1'],
      milestone: 4,
    })
    expect(issue).toMatchObject({
      body: 'Needs: #9',
      state: 'closed',
      author: 'someone',
      labels: ['p1'],
      milestone: 4,
    })
    const pr = fake.seedPullRequest({
      title: 'HL-2 b',
      head: 'hl/2-b',
      base: 'release',
      head_sha: OTHER_SHA,
      mergeable: null,
      mergeable_state: 'unknown',
    })
    expect(pr).toMatchObject({
      base_ref: 'release',
      head_sha: OTHER_SHA,
      mergeable: null,
      mergeable_state: 'unknown',
    })
  })

  it('a seeded PR with merged and state open throws', () => {
    const fake = new FakeGitHub()
    expect(() =>
      fake.seedPullRequest({ title: 'HL-1 a', head: 'hl/1-a', merged: true, state: 'open' }),
    ).toThrow()
  })

  it('seedComment defaults, and a missing number throws', () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a' })
    fake.advance(42_000)
    expect(fake.seedComment(1, { body: 'hi' })).toEqual({
      id: 2000001,
      author: 'test-owner',
      body: 'hi',
      created_at: '2026-12-11T10:00:42Z',
      updated_at: '2026-12-11T10:00:42Z',
    })
    const dated = fake.seedComment(1, {
      body: 'old',
      author: 'someone',
      created_at: '2026-12-01T08:00:00Z',
    })
    expect(dated).toMatchObject({
      author: 'someone',
      created_at: '2026-12-01T08:00:00Z',
      updated_at: '2026-12-01T08:00:00Z',
    })
    expect(() => fake.seedComment(99, { body: 'x' })).toThrow()
  })

  it('a seed without a required field throws', () => {
    const fake = new FakeGitHub()
    expect(() => fake.seedIssue({} as never)).toThrow()
    expect(() => fake.seedPullRequest({ title: 'HL-1 a' } as never)).toThrow()
    fake.seedIssue({ title: 'HL-1 a' })
    expect(() => fake.seedComment(1, {} as never)).toThrow()
  })
})
