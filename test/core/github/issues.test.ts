// Acceptance tests for HL-306 items 1 to 8: the five issue calls of the real GitHub client. The
// cases come from .hydraloop/specs/HL-306/spec.md.
//
// No test calls GitHub, the network or a real gh, and no test waits for real time. Each client
// gets a fake fetch that gives a fresh Response per answer, a fake sleep that records its waits,
// a fixed now and a made-up token. The global fetch is a spy and getToken is wrapped in a spy, so
// a call that falls back to a default shows.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { HydraError } from '../../../src/core/errors.js'
import { createClient } from '../../../src/core/github/client.js'
import type { ClientOptions, GitHubClient } from '../../../src/core/github/client.js'
import { GitHubApiError } from '../../../src/core/github/request.js'
import type { Fetch, Sleep } from '../../../src/core/github/request.js'
import type { Issue } from '../../../src/core/github/types.js'

// getToken is the default token. Wrap it in a spy so a read through the default shows, and no
// test can run the real gh.
const { getTokenSpy } = vi.hoisted(() => ({ getTokenSpy: vi.fn() }))

vi.mock('../../../src/core/github/token.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../src/core/github/token.js')>()
  getTokenSpy.mockImplementation(() => Promise.resolve('test-token-env-1'))
  return { ...real, getToken: getTokenSpy }
})

/** A fixed now on a whole second, in ms. */
const NOW = 1_800_000_000_000
/** The same now in seconds, as x-ratelimit-reset gives it. */
const NOW_S = NOW / 1000
const TOKEN = 'test-token-1'
/** A marker put in bad input and in odd answers, so a test can check an error does not echo it. */
const PROBE = 'probe7'

const ORIGIN = 'https://api.github.com'
/** The issues path of the repo o/r. */
const P = '/repos/o/r/issues'
const P7 = `${P}/7`

/** The line a write's error ends with when a try got a 5xx or a network error. */
const MAY = ' The change may have gone through; check before you try again.'

const LIST_QUERY = 'listIssues: query must be an object'
const LIST_STATE = 'listIssues: query.state must be open, closed or all'
const LIST_LABELS = 'listIssues: query.labels must be a list of label names with no comma'
const LIST_MILESTONE = 'listIssues: query.milestone must be a whole number of 1 or more'
const GET_NUMBER = 'getIssue: number must be a whole number of 1 or more'
const CREATE_INPUT = 'createIssue: input must be an object'
const CREATE_TITLE = 'createIssue: input.title must be text that is not blank'
const CREATE_BODY = 'createIssue: input.body must be text'
const CREATE_LABELS = 'createIssue: input.labels must be a list of label names'
const CREATE_MILESTONE = 'createIssue: input.milestone must be a whole number of 1 or more'
const UPDATE_NUMBER = 'updateIssue: number must be a whole number of 1 or more'
const UPDATE_FIELDS = 'updateIssue: fields must be an object'
const UPDATE_TITLE = 'updateIssue: fields.title must be text that is not blank'
const UPDATE_BODY = 'updateIssue: fields.body must be text'
const UPDATE_LABELS = 'updateIssue: fields.labels must be a list of label names'
const UPDATE_MILESTONE =
  'updateIssue: fields.milestone must be a whole number of 1 or more, or null'
const UPDATE_NOTHING = 'updateIssue: fields must change the title, body, labels or milestone'
const UPDATE_OPTIONS = 'updateIssue: options must be an object'
const UPDATE_FORCE = 'updateIssue: options.force must be true or false'
const CLOSE_NUMBER = 'closeIssue: number must be a whole number of 1 or more'
const CLOSE_REASON = 'closeIssue: reason must be completed or not_planned'

/** The guard message when the client has no login. */
function noLoginMessage(n: number | string): string {
  return `updateIssue: HydraLoop does not know its own login, so it does not change the title or body of #${n}.`
}

/** The guard message when another user wrote the issue. */
function otherAuthorMessage(n: number | string): string {
  return `updateIssue: #${n} was written by another user, and HydraLoop never edits issue text it did not write.`
}

/** The 9 keys of Issue, in type order. */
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

/** A REST issue as GitHub sends it, with many keys the client leaves out. */
const REST_ISSUE: Readonly<Record<string, unknown>> = Object.freeze({
  url: 'https://api.github.com/repos/o/r/issues/7',
  repository_url: 'https://api.github.com/repos/o/r',
  html_url: 'https://github.com/o/r/issues/7',
  id: 1001,
  node_id: 'I_test_node_7',
  number: 7,
  title: 'HL-999: a task',
  user: { login: 'test-bot', id: 1, type: 'Bot', site_admin: false },
  labels: [
    { id: 11, name: 'task', color: 'ededed', default: false, description: '' },
    { id: 12, name: 'P0', color: 'b60205', default: false, description: 'Top priority' },
  ],
  state: 'open',
  locked: false,
  assignee: null,
  assignees: [],
  milestone: { id: 21, number: 2, title: 'Sprint 2', state: 'open', open_issues: 3 },
  comments: 0,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-02T10:00:00Z',
  closed_at: null,
  author_association: 'OWNER',
  body: 'Needs: none',
  state_reason: null,
  reactions: { total_count: 0 },
})

/** The Issue the client gives for REST_ISSUE. */
const ISSUE: Issue = {
  id: 1001,
  number: 7,
  title: 'HL-999: a task',
  body: 'Needs: none',
  state: 'open',
  author: 'test-bot',
  labels: ['task', 'P0'],
  milestone: 2,
  total_blocked_by: null,
}

/** REST_ISSUE with these fields set. */
function restIssue(fields: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...REST_ISSUE, ...fields }
}

/** REST_ISSUE with this key taken out. */
function restWithout(key: string): Record<string, unknown> {
  const copy = restIssue()
  delete copy[key]
  return copy
}

/** ISSUE with these fields set. */
function issue(fields: Partial<Issue> = {}): Issue {
  return { ...ISSUE, ...fields }
}

/** A REST issue numbered n. */
function restN(n: number, fields: Record<string, unknown> = {}): Record<string, unknown> {
  return restIssue({ id: 1000 + n, number: n, title: `HL-${n}: task`, ...fields })
}

/** The Issue for restN(n). */
function issueN(n: number): Issue {
  return issue({ id: 1000 + n, number: n, title: `HL-${n}: task` })
}

/** The JSON text of REST_ISSUE with the value of key written as this raw JSON text. */
function rawWith(key: string, raw: string): string {
  const mark = '@@raw-mark@@'
  return JSON.stringify(restIssue({ [key]: mark })).replace(`"${mark}"`, raw)
}

// One answer of the fake fetch: a function that builds a fresh Response (a body reads only
// once), or an error to reject with.
type Answer = (() => Response) | Error

/** A JSON answer. */
function json(status: number, body: unknown, headers: Record<string, string> = {}): Answer {
  return () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
    })
}

/** A text answer, JSON or not. */
function text(status: number, body: string): Answer {
  return () =>
    new Response(body, { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
}

/** An answer with no body. */
function empty(status: number): Answer {
  return () => new Response(null, { status })
}

/** A 403 rate limit whose reset is 10 seconds after NOW. */
function limited(): Answer {
  return json(
    403,
    { message: 'API rate limit exceeded for user ID 1.' },
    { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW_S + 10) },
  )
}

/** A fake fetch that gives the answers in order, then rejects. */
function fakeFetch(...answers: Answer[]): Mock<Fetch> {
  let next = 0
  return vi.fn<Fetch>(() => {
    const answer = answers[next]
    next += 1
    if (answer === undefined) {
      return Promise.reject(new Error('the fake fetch has no more answers'))
    }
    if (answer instanceof Error) {
      return Promise.reject(answer)
    }
    return Promise.resolve(answer())
  })
}

/** One request the fake fetch got. */
interface Sent {
  readonly method: string | undefined
  readonly url: string
  readonly origin: string
  readonly path: string
  /** The query, decoded through URL searchParams. */
  readonly params: Record<string, string>
  /** How many query params there are, so a repeated one shows. */
  readonly paramCount: number
  /** Header names in lower case. */
  readonly headers: Record<string, string>
  /** The body text, or undefined when there is none. */
  readonly body: string | undefined
}

interface Setup {
  readonly client: GitHubClient
  readonly fetch: Mock<Fetch>
  readonly sleep: Mock<Sleep>
  readonly token: Mock<() => Promise<string>>
  readonly debug: Mock<(message: string) => void>
  /** The requests, in order. */
  sent(): Sent[]
  /** The waits sleep got, in ms. */
  waits(): number[]
  /** The debug lines, in order. */
  lines(): string[]
}

function makeSetup(login: string | undefined, answers: Answer[]): Setup {
  const fetch = fakeFetch(...answers)
  const sleep = vi.fn<Sleep>(() => Promise.resolve())
  const token = vi.fn<() => Promise<string>>(() => Promise.resolve(TOKEN))
  const debug = vi.fn<(message: string) => void>()
  const options: ClientOptions = {
    fetch,
    sleep,
    now: () => NOW,
    token,
    log: { debug },
    ...(login === undefined ? {} : { login }),
  }
  return {
    client: createClient({ repo: 'o/r' }, options),
    fetch,
    sleep,
    token,
    debug,
    sent: () =>
      fetch.mock.calls.map(([url, init]) => {
        const parsed = new URL(url)
        const body = init.body
        return {
          method: init.method,
          url,
          origin: parsed.origin,
          path: parsed.pathname,
          params: Object.fromEntries(parsed.searchParams.entries()),
          paramCount: [...parsed.searchParams.keys()].length,
          headers: Object.fromEntries(new Headers(init.headers).entries()),
          body: typeof body === 'string' ? body : body == null ? undefined : '<not text>',
        }
      }),
    waits: () => sleep.mock.calls.map((call) => call[0]),
    lines: () => debug.mock.calls.map((call) => call[0]),
  }
}

/** The fakes and a client with no login. */
function setup(...answers: Answer[]): Setup {
  return makeSetup(undefined, answers)
}

/** The fakes and a client with this login. */
function setupAs(login: string, ...answers: Answer[]): Setup {
  return makeSetup(login, answers)
}

type CallName = 'listIssues' | 'getIssue' | 'createIssue' | 'updateIssue' | 'closeIssue'
type Loose = Record<CallName, (...args: unknown[]) => unknown>

/** The client's calls as functions that take anything, past the types. */
function loose(client: GitHubClient): Loose {
  return client as unknown as Loose
}

/**
 * Runs the call, checks it did not throw and gave a promise that rejects, and gives what it
 * rejects with.
 */
async function rejectionOf(run: () => unknown): Promise<unknown> {
  let result: unknown
  expect(() => {
    result = run()
  }).not.toThrow()
  expect(result).toBeInstanceOf(Promise)
  const outcome = await (result as Promise<unknown>).then(
    () => ({ resolved: true as const }),
    (err: unknown) => ({ resolved: false as const, err }),
  )
  expect(outcome.resolved).toBe(false)
  return outcome.resolved ? undefined : outcome.err
}

/** A TypeError (not a HydraError) with exactly this message, which does not echo the marker. */
function expectTypeError(err: unknown, message: string): void {
  expect(err).toBeInstanceOf(TypeError)
  expect(err).not.toBeInstanceOf(HydraError)
  const text = (err as Error).message
  expect(text).toBe(message)
  expect(text.toLowerCase()).not.toContain(PROBE)
}

/** Nothing was sent and no token was read, through the options or the defaults. */
function expectNothingSent(t: Setup): void {
  expect(t.token).not.toHaveBeenCalled()
  expect(t.fetch).not.toHaveBeenCalled()
  expect(t.sleep).not.toHaveBeenCalled()
  expect(globalFetch).not.toHaveBeenCalled()
  expect(getTokenSpy).not.toHaveBeenCalled()
}

/** A HydraError USAGE, exit 23, not a GitHubApiError, with exactly this message. */
function expectUsage(err: unknown, message: string): void {
  expect(err).toBeInstanceOf(HydraError)
  expect(err).not.toBeInstanceOf(GitHubApiError)
  const error = err as HydraError
  expect(error.code).toBe('USAGE')
  expect(error.exitCode).toBe(23)
  expect(error.message).toBe(message)
}

interface Place {
  readonly status: number | null
  readonly method: string
  readonly path: string
}

/** A GitHubApiError, GITHUB_ERROR, exit 21, with this message and place. */
function expectApiError(err: unknown, message: string, place: Place, tries: number): void {
  expect(err).toBeInstanceOf(GitHubApiError)
  const error = err as GitHubApiError
  expect(error.code).toBe('GITHUB_ERROR')
  expect(error.exitCode).toBe(21)
  expect({
    message: error.message,
    status: error.status,
    method: error.method,
    path: error.path,
    tries: error.tries,
  }).toEqual({ message, ...place, tries })
}

/** The misfit GitHubApiError of the mapping: fixed message, the place, tries 0, no marker. */
function expectMisfit(err: unknown, place: Place): void {
  expectApiError(
    err,
    `GitHub sent an issue HydraLoop cannot read for ${place.method} ${place.path}.`,
    place,
    0,
  )
  expect((err as Error).message.toLowerCase()).not.toContain(PROBE)
}

/** The value is this Issue: exactly the 9 keys in type order, frozen, labels frozen. */
function expectIssue(value: unknown, want: Issue): void {
  expect(value).toEqual(want)
  const got = value as Issue
  expect(Object.keys(got)).toEqual(ISSUE_KEYS)
  expect(Object.isFrozen(got)).toBe(true)
  expect(Array.isArray(got.labels)).toBe(true)
  expect(Object.isFrozen(got.labels)).toBe(true)
}

/** An object whose key has a getter that throws. */
function throwingKey(key: string, base: Record<string, unknown> = {}): Record<string, unknown> {
  return Object.defineProperty({ ...base }, key, {
    get(): never {
      throw new Error(PROBE)
    },
    enumerable: true,
  })
}

/** A list of label names whose item at index 1 has a getter that throws. */
function throwingItem(): unknown[] {
  const list: unknown[] = ['task', 'P0']
  Object.defineProperty(list, 1, {
    get(): never {
      throw new Error(PROBE)
    },
    enumerable: true,
  })
  return list
}

/** A list of length 2 with a hole at index 0. */
function sparse(): unknown[] {
  const list: unknown[] = []
  list[1] = 'task'
  return list
}

/**
 * ['task', 'P0'] whose item 0 gives 'task' on the first read and a bad name after, and whose
 * iterator throws. reads() counts the reads of item 0.
 */
function readOnce(): { list: string[]; reads: () => number } {
  const list = ['task', 'P0']
  let count = 0
  Object.defineProperty(list, 0, {
    get(): string {
      count += 1
      return count === 1 ? 'task' : 'probe7,x'
    },
    enumerable: true,
  })
  Object.defineProperty(list, Symbol.iterator, {
    value: () => {
      throw new Error('the iterator must not be used')
    },
  })
  return { list, reads: () => count }
}

let globalFetch: Mock<Fetch>

beforeEach(() => {
  globalFetch = vi.fn<Fetch>(() => Promise.reject(new Error('the global fetch must not be called')))
  vi.stubGlobal('fetch', globalFetch)
  vi.stubEnv('GITHUB_TOKEN', 'test-token-env-1')
  vi.stubEnv('GH_TOKEN', 'test-token-env-2')
  getTokenSpy.mockClear()
})

afterEach(() => {
  expect(globalFetch).not.toHaveBeenCalled()
  expect(getTokenSpy).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('item 1: listIssues', () => {
  it('sends one GET with state=open and per_page=100 and nothing else by default', async () => {
    const t = setup(json(200, [restIssue()]))
    const result = await t.client.listIssues()
    expect(result).toEqual([ISSUE])
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'GET',
      origin: ORIGIN,
      path: P,
      params: { state: 'open', per_page: '100' },
      paramCount: 2,
      body: undefined,
    })
  })

  it.each([
    ['undefined', undefined],
    ['{}', {}],
    ['every key undefined', { state: undefined, labels: undefined, milestone: undefined }],
    ['an unknown key', { sort: 'created', direction: 'asc', assignee: 'x' }],
  ])('sends the default query for %s', async (_name, query) => {
    const t = setup(json(200, []))
    expect(await loose(t.client).listIssues(query)).toEqual([])
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ params: { state: 'open', per_page: '100' }, paramCount: 2 })
  })

  it('sends state=all, labels task,P0 and milestone=2', async () => {
    const t = setup(json(200, []))
    await t.client.listIssues({ state: 'all', labels: ['task', 'P0'], milestone: 2 })
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'GET',
      path: P,
      params: { state: 'all', labels: 'task,P0', milestone: '2', per_page: '100' },
      paramCount: 4,
    })
    expect(sent[0]?.url).toContain('labels=task%2CP0')
  })

  it.each(['open', 'closed', 'all'])('sends state=%s', async (state) => {
    const t = setup(json(200, []))
    await loose(t.client).listIssues({ state })
    expect(t.sent()[0]?.params).toEqual({ state, per_page: '100' })
  })

  it('keeps the order and case of the label names', async () => {
    const t = setup(json(200, []))
    await t.client.listIssues({ labels: ['P0', 'Task', 'area:github', 'size: feature'] })
    expect(t.sent()[0]?.params.labels).toBe('P0,Task,area:github,size: feature')
  })

  it('sends no labels for an empty list', async () => {
    const t = setup(json(200, []))
    await t.client.listIssues({ labels: [], milestone: 3 })
    const sent = t.sent()
    expect(sent[0]).toMatchObject({
      params: { state: 'open', milestone: '3', per_page: '100' },
      paramCount: 3,
    })
  })

  it('follows a next link and gives the items of both pages in order', async () => {
    const page2 = `${ORIGIN}${P}?state=open&per_page=100&page=2`
    const t = setup(
      json(200, [restN(1), restN(2)], { link: `<${page2}>; rel="next", <${page2}>; rel="last"` }),
      json(200, [restN(3)]),
    )
    const result = await t.client.listIssues()
    expect(result).toEqual([issueN(1), issueN(2), issueN(3)])
    const sent = t.sent()
    expect(sent).toHaveLength(2)
    expect(sent[1]?.url).toBe(page2)
    expect(sent.map((s) => s.method)).toEqual(['GET', 'GET'])
  })

  it('drops every item with an own pull_request key across two pages and keeps the rest in order', async () => {
    const page2 = `${ORIGIN}${P}?state=open&per_page=100&page=2`
    const t = setup(
      json(
        200,
        [
          restN(1),
          restN(2, { pull_request: { url: 'https://api.github.com/repos/o/r/pulls/2' } }),
          restN(3),
          restN(4, { pull_request: null }),
        ],
        { link: `<${page2}>; rel="next"` },
      ),
      json(200, [restN(5, { pull_request: {} }), restN(6), restN(7, { pull_request: PROBE })]),
    )
    const result = await t.client.listIssues({ state: 'all' })
    expect(result).toEqual([issueN(1), issueN(3), issueN(6)])
    for (const item of result) {
      expectIssue(item, item)
    }
  })

  it('drops a pull request item even when the rest of it would not map', async () => {
    const t = setup(json(200, [{ pull_request: {} }, { pull_request: null, id: PROBE }, restN(1)]))
    expect(await t.client.listIssues()).toEqual([issueN(1)])
  })

  it('keeps an item whose pull_request sits only in an own __proto__ key', async () => {
    const raw = `[${JSON.stringify(restN(1)).slice(0, -1)},"__proto__":{"pull_request":{}}}]`
    const t = setup(text(200, raw))
    expect(await t.client.listIssues()).toEqual([issueN(1)])
  })

  it('gives a new plain array on each call', async () => {
    const t = setup(json(200, []), json(200, []))
    const one = await t.client.listIssues()
    const two = await t.client.listIssues()
    expect(Array.isArray(one)).toBe(true)
    expect(Object.getPrototypeOf(one)).toBe(Array.prototype)
    expect(one).not.toBe(two)
  })

  const badQueries: [string, unknown, string][] = [
    ['null', null, LIST_QUERY],
    ['an array', [], LIST_QUERY],
    ['an array with a state key', Object.assign([], { state: 'open' }), LIST_QUERY],
    ['a string', PROBE, LIST_QUERY],
    ['a number', 7, LIST_QUERY],
    ['true', true, LIST_QUERY],
    ['state probe7', { state: PROBE }, LIST_STATE],
    ['state OPEN', { state: 'OPEN' }, LIST_STATE],
    ['state empty', { state: '' }, LIST_STATE],
    ['state null', { state: null }, LIST_STATE],
    ['state 1', { state: 1 }, LIST_STATE],
    ['state as a String object', { state: new String('open') }, LIST_STATE],
    ['state whose getter throws', throwingKey('state'), LIST_STATE],
    ['labels as a string', { labels: 'task' }, LIST_LABELS],
    ['labels null', { labels: null }, LIST_LABELS],
    ['labels like an array', { labels: { 0: 'task', length: 1 } }, LIST_LABELS],
    ['a label with a comma', { labels: ['task', 'probe7,x'] }, LIST_LABELS],
    ['a label that is only a comma', { labels: [','] }, LIST_LABELS],
    ['an empty label', { labels: ['task', ''] }, LIST_LABELS],
    ['a label that is a number', { labels: [1] }, LIST_LABELS],
    ['a label that is null', { labels: [null] }, LIST_LABELS],
    ['a sparse array', { labels: sparse() }, LIST_LABELS],
    ['a label whose getter throws', { labels: throwingItem() }, LIST_LABELS],
    ['labels whose getter throws', throwingKey('labels'), LIST_LABELS],
    ['milestone 0', { milestone: 0 }, LIST_MILESTONE],
    ['milestone -1', { milestone: -1 }, LIST_MILESTONE],
    ['milestone 1.5', { milestone: 1.5 }, LIST_MILESTONE],
    ['milestone NaN', { milestone: NaN }, LIST_MILESTONE],
    ['milestone Infinity', { milestone: Infinity }, LIST_MILESTONE],
    ['milestone 2**53', { milestone: 2 ** 53 }, LIST_MILESTONE],
    ['milestone as text', { milestone: '2' }, LIST_MILESTONE],
    ['milestone null', { milestone: null }, LIST_MILESTONE],
    ['milestone 2n', { milestone: 2n }, LIST_MILESTONE],
    ['milestone whose getter throws', throwingKey('milestone'), LIST_MILESTONE],
  ]

  it.each(badQueries)('refuses %s before the token is read', async (_name, query, message) => {
    const t = setup(json(200, []))
    expectTypeError(await rejectionOf(() => loose(t.client).listIssues(query)), message)
    expectNothingSent(t)
  })

  it.each([
    ['an inherited state', () => Object.create({ state: 'x' }) as object],
    ['a state in an own __proto__ key', () => JSON.parse('{"__proto__":{"state":"x"}}') as object],
  ])('does not read %s: it sends state=open', async (_name, make) => {
    const t = setup(json(200, []))
    await loose(t.client).listIssues(make())
    expect(t.sent()[0]?.params).toEqual({ state: 'open', per_page: '100' })
  })

  it('does not read inherited labels or milestone', async () => {
    const t = setup(json(200, []))
    await loose(t.client).listIssues(Object.create({ labels: [''], milestone: 0 }) as object)
    expect(t.sent()[0]?.params).toEqual({ state: 'open', per_page: '100' })
  })

  it.each([
    ['state, then milestone', { state: 'x', milestone: 0 }, LIST_STATE],
    ['state written last', { milestone: 0, labels: [''], state: 'x' }, LIST_STATE],
    ['labels, then milestone', { milestone: 0, labels: [''] }, LIST_LABELS],
  ])('the first failure wins: %s', async (_name, query, message) => {
    const t = setup()
    expectTypeError(await rejectionOf(() => loose(t.client).listIssues(query)), message)
    expectNothingSent(t)
  })

  it('reads each label once, by index, not through the iterator', async () => {
    const t = setup(json(200, []))
    const labels = readOnce()
    await t.client.listIssues({ labels: labels.list })
    expect(labels.reads()).toBe(1)
    expect(t.sent()[0]?.params.labels).toBe('task,P0')
  })
})

describe('item 2: the mapping', () => {
  it('gives the 8 fields of a full REST issue, frozen, labels frozen, extra keys left out', async () => {
    const t = setup(json(200, restIssue()))
    const result = await t.client.getIssue(7)
    expectIssue(result, ISSUE)
    for (const key of ['url', 'node_id', 'user', 'assignees', 'state_reason', 'reactions']) {
      expect(Object.hasOwn(result, key)).toBe(false)
    }
  })

  const fits: [string, Record<string, unknown>, Partial<Issue>][] = [
    ['body null', restIssue({ body: null }), { body: '' }],
    ['no body', restWithout('body'), { body: '' }],
    ['body empty', restIssue({ body: '' }), { body: '' }],
    ['title empty', restIssue({ title: '' }), { title: '' }],
    ['state closed', restIssue({ state: 'closed' }), { state: 'closed' }],
    ['user null', restIssue({ user: null }), { author: '' }],
    ['no user', restWithout('user'), { author: '' }],
    [
      'user with only a login',
      restIssue({ user: { login: 'Other-User' } }),
      { author: 'Other-User' },
    ],
    ['labels as strings', restIssue({ labels: ['task', 'P0'] }), { labels: ['task', 'P0'] }],
    [
      'labels as objects with only a name',
      restIssue({ labels: [{ name: 'P1' }, { name: 'task' }] }),
      { labels: ['P1', 'task'] },
    ],
    [
      'labels as strings and objects',
      restIssue({ labels: ['P0', { name: 'task', color: 'ededed' }] }),
      { labels: ['P0', 'task'] },
    ],
    ['labels empty', restIssue({ labels: [] }), { labels: [] }],
    ['no labels', restWithout('labels'), { labels: [] }],
    ['milestone null', restIssue({ milestone: null }), { milestone: null }],
    ['no milestone', restWithout('milestone'), { milestone: null }],
    ['milestone with only a number', restIssue({ milestone: { number: 9 } }), { milestone: 9 }],
    [
      'the largest safe id and number',
      restIssue({ id: 2 ** 53 - 1, number: 2 ** 53 - 1 }),
      { id: 2 ** 53 - 1, number: 2 ** 53 - 1 },
    ],
    [
      'a pull_request key (getIssue maps what GitHub gives)',
      restIssue({ pull_request: { url: 'x' } }),
      {},
    ],
  ]

  it.each(fits)('maps %s', async (_name, answer, want) => {
    const t = setup(json(200, answer))
    expectIssue(await t.client.getIssue(7), issue(want))
  })

  const misfits: [string, unknown][] = [
    ['null', null],
    ['an array', [restIssue()]],
    ['a string', PROBE],
    ['a number', 7],
    ['true', true],
    ['no id', restWithout('id')],
    ['id 0', restIssue({ id: 0 })],
    ['id -1', restIssue({ id: -1 })],
    ['id 1.5', restIssue({ id: 1.5 })],
    ['id 2**53', restIssue({ id: 2 ** 53 })],
    ['id as text', restIssue({ id: '1001' })],
    ['id null', restIssue({ id: null })],
    ['no number', restWithout('number')],
    ['number 0', restIssue({ number: 0 })],
    ['number as text', restIssue({ number: '7' })],
    ['number null', restIssue({ number: null })],
    ['no title', restWithout('title')],
    ['title null', restIssue({ title: null })],
    ['title 1', restIssue({ title: 1 })],
    ['body 1', restIssue({ body: 1 })],
    ['body false', restIssue({ body: false })],
    ['body an object', restIssue({ body: { text: PROBE } })],
    ['no state', restWithout('state')],
    ['state probe7', restIssue({ state: PROBE })],
    ['state OPEN', restIssue({ state: 'OPEN' })],
    ['state null', restIssue({ state: null })],
    ['user a string', restIssue({ user: PROBE })],
    ['user a number', restIssue({ user: 1 })],
    ['user true', restIssue({ user: true })],
    ['user with no login', restIssue({ user: { id: 1 } })],
    ['login null', restIssue({ user: { login: null } })],
    ['login 1', restIssue({ user: { login: 1 } })],
    ['labels a string', restIssue({ labels: PROBE })],
    ['labels null', restIssue({ labels: null })],
    ['labels an object', restIssue({ labels: { name: 'task' } })],
    ['a label item 1', restIssue({ labels: ['task', 1] })],
    ['a label item null', restIssue({ labels: [null] })],
    ['a label item with no name', restIssue({ labels: [{ color: 'ededed' }] })],
    ['a label name 1', restIssue({ labels: [{ name: 1 }] })],
    ['a label name null', restIssue({ labels: [{ name: null }] })],
    ['milestone a number', restIssue({ milestone: 2 })],
    ['milestone a string', restIssue({ milestone: PROBE })],
    ['milestone with no number', restIssue({ milestone: { title: PROBE } })],
    ['milestone number 0', restIssue({ milestone: { number: 0 } })],
    ['milestone number as text', restIssue({ milestone: { number: '2' } })],
    ['milestone number null', restIssue({ milestone: { number: null } })],
  ]

  it.each(misfits)('refuses an answer with %s', async (_name, answer) => {
    const t = setup(json(200, answer))
    expectMisfit(await rejectionOf(() => t.client.getIssue(7)), {
      status: 200,
      method: 'GET',
      path: P7,
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  const rawMisfits: [string, string][] = [
    [
      'no own title and a title in an own __proto__ key',
      `${JSON.stringify(restWithout('title')).slice(0, -1)},"__proto__":{"title":"x"}}`,
    ],
    ['a login in an own __proto__ key of user', rawWith('user', '{"__proto__":{"login":"x"}}')],
    ['a label name in an own __proto__ key', rawWith('labels', '[{"__proto__":{"name":"x"}}]')],
    [
      'a milestone number in an own __proto__ key',
      rawWith('milestone', '{"__proto__":{"number":2}}'),
    ],
  ]

  it.each(rawMisfits)('refuses an answer with %s', async (_name, raw) => {
    const t = setup(text(200, raw))
    expectMisfit(await rejectionOf(() => t.client.getIssue(7)), {
      status: 200,
      method: 'GET',
      path: P7,
    })
  })

  it('gives the status of the answer in a misfit', async () => {
    const t = setup(json(203, { id: PROBE }))
    expectMisfit(await rejectionOf(() => t.client.getIssue(7)), {
      status: 203,
      method: 'GET',
      path: P7,
    })
  })

  it.each([
    ['a string', PROBE],
    ['null', null],
    ['an array', []],
    ['a bad id', restN(2, { id: PROBE })],
    ['a bad label', restN(2, { labels: [{ name: 1 }] })],
  ])('refuses a list item that is %s with GET of the list path and status 200', async (_n, bad) => {
    const t = setup(json(200, [restN(1), bad]))
    expectMisfit(await rejectionOf(() => t.client.listIssues()), {
      status: 200,
      method: 'GET',
      path: P,
    })
  })

  it('names the list path, not the page path, for a misfit on page 2', async () => {
    const page2 = `${ORIGIN}${P}?state=open&per_page=100&page=2`
    const t = setup(
      json(200, [restN(1)], { link: `<${page2}>; rel="next"` }),
      json(200, [restN(2, { state: PROBE })]),
    )
    expectMisfit(await rejectionOf(() => t.client.listIssues()), {
      status: 200,
      method: 'GET',
      path: P,
    })
  })
})

describe('item 3: getIssue', () => {
  it('sends one GET to the issue path with no body and gives the mapped issue', async () => {
    const t = setup(json(200, restIssue()))
    expectIssue(await t.client.getIssue(7), ISSUE)
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'GET',
      origin: ORIGIN,
      path: P7,
      paramCount: 0,
      body: undefined,
    })
  })

  it('writes the number in plain digits', async () => {
    const t = setup(json(200, restIssue({ number: 2 ** 53 - 1 })))
    await t.client.getIssue(2 ** 53 - 1)
    expect(t.sent()[0]?.path).toBe(`${P}/9007199254740991`)
  })

  const badNumbers: [string, unknown[]][] = [
    ['0', [0]],
    ['-1', [-1]],
    ['1.5', [1.5]],
    ['NaN', [NaN]],
    ['Infinity', [Infinity]],
    ['2**53', [2 ** 53]],
    ["'7'", ['7']],
    ['7n', [7n]],
    ['null', [null]],
    ['none', []],
    ['undefined', [undefined]],
    ['a Number object', [new Number(7)]],
  ]

  it.each(badNumbers)('refuses %s before the token is read', async (_name, args) => {
    const t = setup(json(200, restIssue()))
    expectTypeError(await rejectionOf(() => loose(t.client).getIssue(...args)), GET_NUMBER)
    expectNothingSent(t)
  })

  it('rejects a 404 with GitHubApiError status 404', async () => {
    const t = setup(json(404, { message: 'Not Found' }))
    const err = await rejectionOf(() => t.client.getIssue(7))
    expectApiError(
      err,
      `GitHub answered 404 to GET ${P7}: Not Found.`,
      {
        status: 404,
        method: 'GET',
        path: P7,
      },
      1,
    )
  })
})

describe('item 4: createIssue', () => {
  it('sends one POST with title and body only and gives the mapped issue', async () => {
    const t = setup(json(201, restIssue()))
    expectIssue(await t.client.createIssue({ title: 'HL-999: a task', body: 'text' }), ISSUE)
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ method: 'POST', origin: ORIGIN, path: P, paramCount: 0 })
    expect(sent[0]?.body).toBe(JSON.stringify({ title: 'HL-999: a task', body: 'text' }))
  })

  it('sends labels and milestone when given, after title and body', async () => {
    const t = setup(json(201, restIssue()))
    await t.client.createIssue({ milestone: 2, labels: ['task', 'P0'], body: 'text', title: 'T' })
    expect(t.sent()[0]?.body).toBe(
      JSON.stringify({ title: 'T', body: 'text', labels: ['task', 'P0'], milestone: 2 }),
    )
  })

  it('sends labels [] when given empty', async () => {
    const t = setup(json(201, restIssue()))
    await t.client.createIssue({ title: 'T', body: '', labels: [] })
    expect(t.sent()[0]?.body).toBe(JSON.stringify({ title: 'T', body: '', labels: [] }))
  })

  it('takes a label name with a comma', async () => {
    const t = setup(json(201, restIssue()))
    await t.client.createIssue({ title: 'T', body: 'b', labels: ['a,b'] })
    expect(t.sent()[0]?.body).toBe(JSON.stringify({ title: 'T', body: 'b', labels: ['a,b'] }))
  })

  it('sends no key that is undefined, inherited or unknown', async () => {
    const t = setup(json(201, restIssue()))
    const input = Object.assign(Object.create({ labels: ['x'], milestone: 4 }) as object, {
      title: 'T',
      body: 'b',
      labels: undefined,
      milestone: undefined,
      state: 'closed',
      assignees: ['someone'],
    })
    await loose(t.client).createIssue(input)
    expect(t.sent()[0]?.body).toBe(JSON.stringify({ title: 'T', body: 'b' }))
  })

  it('reads each label once, by index, not through the iterator', async () => {
    const t = setup(json(201, restIssue()))
    const labels = readOnce()
    await t.client.createIssue({ title: 'T', body: 'b', labels: labels.list })
    expect(labels.reads()).toBe(1)
    expect(t.sent()[0]?.body).toBe(
      JSON.stringify({ title: 'T', body: 'b', labels: ['task', 'P0'] }),
    )
  })

  const good = { title: 'T', body: 'b' }
  const badInputs: [string, unknown[], string][] = [
    ['no input', [], CREATE_INPUT],
    ['undefined', [undefined], CREATE_INPUT],
    ['null', [null], CREATE_INPUT],
    ['an array', [[]], CREATE_INPUT],
    ['an array with title and body', [Object.assign([], good)], CREATE_INPUT],
    ['a string', [PROBE], CREATE_INPUT],
    ['a number', [7], CREATE_INPUT],
    ['no title', [{ body: 'b' }], CREATE_TITLE],
    ['title undefined', [{ title: undefined, body: 'b' }], CREATE_TITLE],
    ['an empty title', [{ title: '', body: 'b' }], CREATE_TITLE],
    ['a blank title', [{ title: '   ', body: 'b' }], CREATE_TITLE],
    ['a title of tabs and line breaks', [{ title: '\t\n\r ', body: 'b' }], CREATE_TITLE],
    ['a title of no-break spaces', [{ title: '\u00a0\u00a0', body: 'b' }], CREATE_TITLE],
    ['title 1', [{ title: 1, body: 'b' }], CREATE_TITLE],
    ['title null', [{ title: null, body: 'b' }], CREATE_TITLE],
    [
      'an inherited title',
      [Object.assign(Object.create({ title: 'T' }) as object, { body: 'b' })],
      CREATE_TITLE,
    ],
    ['a title whose getter throws', [throwingKey('title', { body: 'b' })], CREATE_TITLE],
    ['no body', [{ title: 'T' }], CREATE_BODY],
    ['body undefined', [{ title: 'T', body: undefined }], CREATE_BODY],
    ['body null', [{ title: 'T', body: null }], CREATE_BODY],
    ['body 1', [{ title: 'T', body: 1 }], CREATE_BODY],
    ['a body whose getter throws', [throwingKey('body', { title: 'T' })], CREATE_BODY],
    ['labels as a string', [{ ...good, labels: 'task' }], CREATE_LABELS],
    ['labels null', [{ ...good, labels: null }], CREATE_LABELS],
    ['labels an object', [{ ...good, labels: { 0: 'task', length: 1 } }], CREATE_LABELS],
    ['an empty label name', [{ ...good, labels: ['task', ''] }], CREATE_LABELS],
    ['a label that is a number', [{ ...good, labels: [1] }], CREATE_LABELS],
    ['a sparse array', [{ ...good, labels: sparse() }], CREATE_LABELS],
    ['a label whose getter throws', [{ ...good, labels: throwingItem() }], CREATE_LABELS],
    ['milestone 0', [{ ...good, milestone: 0 }], CREATE_MILESTONE],
    ['milestone -1', [{ ...good, milestone: -1 }], CREATE_MILESTONE],
    ['milestone 1.5', [{ ...good, milestone: 1.5 }], CREATE_MILESTONE],
    ['milestone as text', [{ ...good, milestone: '2' }], CREATE_MILESTONE],
    ['milestone null', [{ ...good, milestone: null }], CREATE_MILESTONE],
    ['milestone 2**53', [{ ...good, milestone: 2 ** 53 }], CREATE_MILESTONE],
    ['title, then body', [{ title: '', body: 1 }], CREATE_TITLE],
    ['body, then labels', [{ labels: [''], body: 1, title: 'T' }], CREATE_BODY],
    ['labels, then milestone', [{ ...good, milestone: 0, labels: [''] }], CREATE_LABELS],
  ]

  it.each(badInputs)('refuses %s before the token is read', async (_name, args, message) => {
    const t = setup(json(201, restIssue()))
    expectTypeError(await rejectionOf(() => loose(t.client).createIssue(...args)), message)
    expectNothingSent(t)
  })

  it('sends a 502 once, does not retry it, and says the change may have gone through', async () => {
    const t = setup(empty(502), json(201, restIssue()))
    const err = await rejectionOf(() => t.client.createIssue(good))
    expectApiError(
      err,
      `GitHub answered 502 to POST ${P}.${MAY}`,
      {
        status: 502,
        method: 'POST',
        path: P,
      },
      1,
    )
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('sends a network error once and says the change may have gone through', async () => {
    const t = setup(new TypeError('fetch failed'), json(201, restIssue()))
    const err = await rejectionOf(() => t.client.createIssue(good))
    expectApiError(
      err,
      `Could not reach GitHub for POST ${P}.${MAY}`,
      {
        status: null,
        method: 'POST',
        path: P,
      },
      1,
    )
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('maps the answer with its status and POST of the issues path', async () => {
    const t = setup(json(201, restIssue({ title: null })))
    expectMisfit(await rejectionOf(() => t.client.createIssue(good)), {
      status: 201,
      method: 'POST',
      path: P,
    })
  })
})

describe('item 5: the title and body guard', () => {
  it('(a) sends a GET, then a PATCH with only the body, when the author folds to the login', async () => {
    const t = setupAs(
      'test-bot',
      json(200, restIssue({ user: { login: 'Test-Bot' } })),
      json(200, restIssue({ body: 'new', user: { login: 'Test-Bot' } })),
    )
    const result = await t.client.updateIssue(7, { body: 'new' })
    expectIssue(result, issue({ body: 'new', author: 'Test-Bot' }))
    const sent = t.sent()
    expect(sent.map((s) => [s.method, s.path])).toEqual([
      ['GET', P7],
      ['PATCH', P7],
    ])
    expect(sent[0]?.body).toBeUndefined()
    expect(sent[1]?.body).toBe('{"body":"new"}')
  })

  it('(a) sends the four fields in order title, body, labels, milestone', async () => {
    const t = setupAs('test-bot', json(200, restIssue()), json(200, restIssue()))
    await t.client.updateIssue(7, { milestone: null, labels: ['P0'], body: 'b', title: 'T' })
    expect(t.sent()[1]?.body).toBe(
      JSON.stringify({ title: 'T', body: 'b', labels: ['P0'], milestone: null }),
    )
  })

  it.each([
    ['the same login', 'test-bot', 'test-bot'],
    ['a login in capitals', 'TEST-BOT', 'test-bot'],
    ['an author in capitals', 'test-bot', 'TEST-BOT'],
    ['a bot login', 'test-bot[bot]', 'Test-Bot[bot]'],
  ])('(a) lets a title change through for %s', async (_name, login, author) => {
    const t = setupAs(
      login,
      json(200, restIssue({ user: { login: author } })),
      json(200, restIssue()),
    )
    await t.client.updateIssue(7, { title: 'New title' })
    expect(t.sent().map((s) => s.method)).toEqual(['GET', 'PATCH'])
    expect(t.sent()[1]?.body).toBe('{"title":"New title"}')
  })

  it.each([
    ['another user, body', 'test-bot', 'other-user', { body: 'x' }],
    ['another user, title', 'test-bot', 'other-user', { title: 'x' }],
    [
      'another user, title, labels and milestone',
      'test-bot',
      'other-user',
      { title: 'x', labels: [], milestone: 1 },
    ],
    ['a longer login', 'test-bot', 'test-bot2', { body: 'x' }],
    ['a shorter login', 'test-bot', 'test-bo', { body: 'x' }],
    ['the Kelvin sign', 'test-kot', 'test-\u212Aot', { body: 'x' }],
    ['the Kelvin sign, title', 'test-kot', 'test-\u212Aot', { title: 'x' }],
    ['a dotted capital I', 'test-i', 'test-\u0130', { body: 'x' }],
    ['a dotted capital I, title', 'test-i', 'test-\u0130', { title: 'x' }],
  ])('(b) refuses %s after the GET, with no PATCH', async (_name, login, author, fields) => {
    const t = setupAs(
      login,
      json(200, restIssue({ user: { login: author } })),
      json(200, restIssue()),
    )
    const err = await rejectionOf(() => t.client.updateIssue(7, fields))
    expectUsage(err, otherAuthorMessage(7))
    expect(t.sent().map((s) => [s.method, s.path])).toEqual([['GET', P7]])
  })

  it('(b) writes the number of the issue in the message', async () => {
    const t = setupAs('test-bot', json(200, restIssue({ number: 123, user: { login: 'x' } })))
    expectUsage(
      await rejectionOf(() => t.client.updateIssue(123, { body: 'x' })),
      otherAuthorMessage(123),
    )
    expect(t.sent()[0]?.path).toBe(`${P}/123`)
  })

  it.each([
    ['a title change', { title: 'x' }, undefined],
    ['a body change', { body: 'x' }, undefined],
    ['an empty body', { body: '' }, undefined],
    ['a body and labels change', { body: 'x', labels: ['task'] }, undefined],
    ['a title change with force false', { title: 'x' }, { force: false }],
    ['a body change with force undefined', { body: 'x' }, { force: undefined }],
    ['a body change with options {}', { body: 'x' }, {}],
  ])(
    '(c) with no login refuses %s with no fetch and no token read',
    async (_n, fields, options) => {
      const t = setup(json(200, restIssue()), json(200, restIssue()))
      const err = await rejectionOf(() => t.client.updateIssue(7, fields, options))
      expectUsage(err, noLoginMessage(7))
      expectNothingSent(t)
    },
  )

  it('(c) writes a large number in plain digits', async () => {
    const t = setup()
    const n = 2 ** 53 - 1
    expectUsage(
      await rejectionOf(() => t.client.updateIssue(n, { body: 'x' })),
      noLoginMessage('9007199254740991'),
    )
  })

  it.each([
    ['with a login and another author', 'test-bot'],
    ['with no login', undefined],
  ])('(d) force: true sends only the PATCH %s', async (_name, login) => {
    const t = makeSetup(login, [
      json(200, restIssue({ user: { login: 'other-user' }, title: 'T' })),
    ])
    const result = await t.client.updateIssue(7, { title: 'T', body: 'b' }, { force: true })
    expectIssue(result, issue({ author: 'other-user', title: 'T' }))
    const sent = t.sent()
    expect(sent.map((s) => [s.method, s.path])).toEqual([['PATCH', P7]])
    expect(sent[0]?.body).toBe('{"title":"T","body":"b"}')
  })

  const notText: [string, { labels?: string[]; milestone?: number | null }, string][] = [
    ['labels', { labels: ['task', 'P0'] }, '{"labels":["task","P0"]}'],
    ['labels []', { labels: [] }, '{"labels":[]}'],
    ['milestone', { milestone: 3 }, '{"milestone":3}'],
    ['milestone null', { milestone: null }, '{"milestone":null}'],
    [
      'labels and milestone',
      { milestone: null, labels: ['a,b'] },
      '{"labels":["a,b"],"milestone":null}',
    ],
  ]

  it.each(notText)('(e) %s alone sends only the PATCH with no login', async (_n, fields, body) => {
    const t = setup(json(200, restIssue()))
    expectIssue(await t.client.updateIssue(7, fields), ISSUE)
    const sent = t.sent()
    expect(sent.map((s) => [s.method, s.path])).toEqual([['PATCH', P7]])
    expect(sent[0]?.body).toBe(body)
  })

  it.each(notText)(
    "(e) %s alone sends only the PATCH on another user's issue",
    async (_n, fields, body) => {
      const t = setupAs('test-bot', json(200, restIssue({ user: { login: 'other-user' } })))
      expectIssue(await t.client.updateIssue(7, fields), issue({ author: 'other-user' }))
      const sent = t.sent()
      expect(sent.map((s) => [s.method, s.path])).toEqual([['PATCH', P7]])
      expect(sent[0]?.body).toBe(body)
    },
  )

  it.each([
    ['user null', restIssue({ user: null })],
    ['no user', restWithout('user')],
  ])('(f) refuses an author of an empty login (%s)', async (_name, answer) => {
    const t = setupAs('test-bot', json(200, answer), json(200, restIssue()))
    expectUsage(
      await rejectionOf(() => t.client.updateIssue(7, { body: 'x' })),
      otherAuthorMessage(7),
    )
    expect(t.sent().map((s) => s.method)).toEqual(['GET'])
  })

  it('(g) rejects a 404 on the GET with that GitHubApiError and no PATCH', async () => {
    const t = setupAs('test-bot', json(404, { message: 'Not Found' }), json(200, restIssue()))
    const err = await rejectionOf(() => t.client.updateIssue(7, { body: 'x' }))
    expectApiError(
      err,
      `GitHub answered 404 to GET ${P7}: Not Found.`,
      {
        status: 404,
        method: 'GET',
        path: P7,
      },
      1,
    )
    expect(t.sent().map((s) => s.method)).toEqual(['GET'])
  })

  it('(g) rejects a GET answer it cannot read with the misfit error and no PATCH', async () => {
    const t = setupAs('test-bot', json(200, restIssue({ state: PROBE })), json(200, restIssue()))
    expectMisfit(await rejectionOf(() => t.client.updateIssue(7, { body: 'x' })), {
      status: 200,
      method: 'GET',
      path: P7,
    })
    expect(t.sent().map((s) => s.method)).toEqual(['GET'])
  })

  it('maps the PATCH answer with its status and PATCH of the issue path', async () => {
    const t = setup(json(200, restIssue({ id: PROBE })))
    expectMisfit(await rejectionOf(() => t.client.updateIssue(7, { labels: [] })), {
      status: 200,
      method: 'PATCH',
      path: P7,
    })
  })
})

describe('item 6: updateIssue argument checks', () => {
  const f = { body: 'b' }
  const badArgs: [string, unknown[], string][] = [
    ['number 0', [0, f], UPDATE_NUMBER],
    ['number -1', [-1, f], UPDATE_NUMBER],
    ['number 1.5', [1.5, f], UPDATE_NUMBER],
    ['number NaN', [NaN, f], UPDATE_NUMBER],
    ['number 2**53', [2 ** 53, f], UPDATE_NUMBER],
    ["number '7'", ['7', f], UPDATE_NUMBER],
    ['number 7n', [7n, f], UPDATE_NUMBER],
    ['number null', [null, f], UPDATE_NUMBER],
    ['no arguments', [], UPDATE_NUMBER],
    ['no fields', [7], UPDATE_FIELDS],
    ['fields null', [7, null], UPDATE_FIELDS],
    ['fields an array', [7, []], UPDATE_FIELDS],
    ['fields an array with a body', [7, Object.assign([], f)], UPDATE_FIELDS],
    ['fields a string', [7, PROBE], UPDATE_FIELDS],
    ['an empty title', [7, { title: '' }], UPDATE_TITLE],
    ['a blank title', [7, { title: ' \t\n' }], UPDATE_TITLE],
    ['title 1', [7, { title: 1 }], UPDATE_TITLE],
    ['title null', [7, { title: null }], UPDATE_TITLE],
    ['a title whose getter throws', [7, throwingKey('title')], UPDATE_TITLE],
    ['body 1', [7, { body: 1 }], UPDATE_BODY],
    ['body null', [7, { body: null }], UPDATE_BODY],
    ['a body whose getter throws', [7, throwingKey('body')], UPDATE_BODY],
    ['labels as a string', [7, { labels: 'task' }], UPDATE_LABELS],
    ['labels null', [7, { labels: null }], UPDATE_LABELS],
    ['an empty label name', [7, { labels: [''] }], UPDATE_LABELS],
    ['a label that is a number', [7, { labels: [1] }], UPDATE_LABELS],
    ['a sparse array', [7, { labels: sparse() }], UPDATE_LABELS],
    ['a label whose getter throws', [7, { labels: throwingItem() }], UPDATE_LABELS],
    ['milestone 0', [7, { milestone: 0 }], UPDATE_MILESTONE],
    ['milestone -1', [7, { milestone: -1 }], UPDATE_MILESTONE],
    ['milestone 1.5', [7, { milestone: 1.5 }], UPDATE_MILESTONE],
    ['milestone as text', [7, { milestone: '2' }], UPDATE_MILESTONE],
    ['milestone false', [7, { milestone: false }], UPDATE_MILESTONE],
    ['a milestone whose getter throws', [7, throwingKey('milestone')], UPDATE_MILESTONE],
    ['fields {}', [7, {}], UPDATE_NOTHING],
    ['title undefined', [7, { title: undefined }], UPDATE_NOTHING],
    [
      'all four undefined',
      [7, { title: undefined, body: undefined, labels: undefined, milestone: undefined }],
      UPDATE_NOTHING,
    ],
    ['only an unknown key', [7, { state: 'closed' }], UPDATE_NOTHING],
    [
      'only inherited fields',
      [7, Object.create({ title: 'x', body: 'y' }) as object],
      UPDATE_NOTHING,
    ],
    [
      'a body in an own __proto__ key',
      [7, JSON.parse('{"__proto__":{"body":"x"}}') as object],
      UPDATE_NOTHING,
    ],
    ['options null', [7, f, null], UPDATE_OPTIONS],
    ['options an array', [7, f, []], UPDATE_OPTIONS],
    ['options a string', [7, f, PROBE], UPDATE_OPTIONS],
    ['options true', [7, f, true], UPDATE_OPTIONS],
    ["force 'yes'", [7, f, { force: 'yes' }], UPDATE_FORCE],
    ['force 1', [7, f, { force: 1 }], UPDATE_FORCE],
    ['force null', [7, f, { force: null }], UPDATE_FORCE],
    ['a force whose getter throws', [7, f, throwingKey('force')], UPDATE_FORCE],
    ['number, then fields', [0, null], UPDATE_NUMBER],
    ['fields, then options', [7, null, null], UPDATE_FIELDS],
    ['title, then milestone', [7, { milestone: 0, title: '' }], UPDATE_TITLE],
    ['body, then labels', [7, { labels: [''], body: 1 }], UPDATE_BODY],
    ['labels, then milestone', [7, { milestone: 0, labels: [1] }], UPDATE_LABELS],
    ['nothing given, then options', [7, {}, null], UPDATE_NOTHING],
    ['options, then force', [7, f, Object.assign([], { force: 'yes' })], UPDATE_OPTIONS],
  ]

  it.each(badArgs)('refuses %s before the token is read', async (_name, args, message) => {
    const t = setupAs('test-bot', json(200, restIssue()), json(200, restIssue()))
    expectTypeError(await rejectionOf(() => loose(t.client).updateIssue(...args)), message)
    expectNothingSent(t)
  })

  it('checks force before the guard: a bad force with no login is a TypeError', async () => {
    const t = setup()
    const err = await rejectionOf(() =>
      loose(t.client).updateIssue(7, { body: 'x' }, { force: 'yes' }),
    )
    expectTypeError(err, UPDATE_FORCE)
    expectNothingSent(t)
  })

  it('does not read an inherited force', async () => {
    const t = setup()
    const options = Object.create({ force: true }) as object
    const err = await rejectionOf(() => loose(t.client).updateIssue(7, { body: 'x' }, options))
    expectUsage(err, noLoginMessage(7))
  })

  it('sends no key that is undefined, inherited or unknown', async () => {
    const t = setup(json(200, restIssue()))
    const fields = Object.assign(Object.create({ title: 'x', body: 'y' }) as object, {
      labels: ['task'],
      milestone: undefined,
      title: undefined,
      state: 'closed',
    })
    await loose(t.client).updateIssue(7, fields)
    expect(t.sent()[0]?.body).toBe('{"labels":["task"]}')
  })

  it('reads each label once, by index, not through the iterator', async () => {
    const t = setup(json(200, restIssue()))
    const labels = readOnce()
    await t.client.updateIssue(7, { labels: labels.list })
    expect(labels.reads()).toBe(1)
    expect(t.sent()[0]?.body).toBe('{"labels":["task","P0"]}')
  })
})

describe('item 7: closeIssue', () => {
  it('sends one PATCH with state closed and reason completed, and gives the mapped issue', async () => {
    const t = setup(json(200, restIssue({ state: 'closed' })))
    expectIssue(await t.client.closeIssue(7), issue({ state: 'closed' }))
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ method: 'PATCH', origin: ORIGIN, path: P7, paramCount: 0 })
    expect(sent[0]?.body).toBe('{"state":"closed","state_reason":"completed"}')
  })

  it.each([
    ['not_planned', ['not_planned'], 'not_planned'],
    ['completed', ['completed'], 'completed'],
    ['undefined', [undefined], 'completed'],
  ])('sends reason %s', async (_name, rest, reason) => {
    const t = setup(json(200, restIssue({ state: 'closed' })))
    await loose(t.client).closeIssue(7, ...rest)
    expect(t.sent()[0]?.body).toBe(`{"state":"closed","state_reason":"${reason}"}`)
  })

  const badArgs: [string, unknown[], string][] = [
    ['number 0', [0], CLOSE_NUMBER],
    ['number -1', [-1], CLOSE_NUMBER],
    ['number 1.5', [1.5], CLOSE_NUMBER],
    ['number NaN', [NaN], CLOSE_NUMBER],
    ['number 2**53', [2 ** 53], CLOSE_NUMBER],
    ["number '7'", ['7'], CLOSE_NUMBER],
    ['number 7n', [7n], CLOSE_NUMBER],
    ['number null', [null], CLOSE_NUMBER],
    ['no arguments', [], CLOSE_NUMBER],
    ["reason 'done'", [7, 'done'], CLOSE_REASON],
    ['reason null', [7, null], CLOSE_REASON],
    ["reason 'COMPLETED'", [7, 'COMPLETED'], CLOSE_REASON],
    ["reason 'reopened'", [7, 'reopened'], CLOSE_REASON],
    ['reason probe7', [7, PROBE], CLOSE_REASON],
    ['reason 1', [7, 1], CLOSE_REASON],
    ['number, then reason', [0, 'done'], CLOSE_NUMBER],
  ]

  it.each(badArgs)('refuses %s before the token is read', async (_name, args, message) => {
    const t = setup(json(200, restIssue()))
    expectTypeError(await rejectionOf(() => loose(t.client).closeIssue(...args)), message)
    expectNothingSent(t)
  })

  it('maps the answer with its status and PATCH of the issue path', async () => {
    const t = setup(json(200, restIssue({ state: 'merged' })))
    expectMisfit(await rejectionOf(() => t.client.closeIssue(7)), {
      status: 200,
      method: 'PATCH',
      path: P7,
    })
  })
})

describe('item 8: the client passes its options on to request', () => {
  /** Each call with good arguments, the answers it needs, and the requests it sends. */
  const runs: [string, (c: GitHubClient) => Promise<unknown>, () => Answer[], string[]][] = [
    [
      'listIssues',
      (c) => c.listIssues({ labels: ['task'] }),
      () => [json(200, [restIssue()])],
      ['GET'],
    ],
    ['getIssue', (c) => c.getIssue(7), () => [json(200, restIssue())], ['GET']],
    [
      'createIssue',
      (c) => c.createIssue({ title: 'T', body: 'b' }),
      () => [json(201, restIssue())],
      ['POST'],
    ],
    [
      'updateIssue, labels',
      (c) => c.updateIssue(7, { labels: ['task'] }),
      () => [json(200, restIssue())],
      ['PATCH'],
    ],
    [
      'updateIssue, body through the guard',
      (c) => c.updateIssue(7, { body: 'b' }),
      () => [json(200, restIssue()), json(200, restIssue())],
      ['GET', 'PATCH'],
    ],
    ['closeIssue', (c) => c.closeIssue(7), () => [json(200, restIssue())], ['PATCH']],
  ]

  it.each(runs)(
    '%s sends the token as Authorization: Bearer',
    async (_name, run, answers, methods) => {
      const t = setupAs('test-bot', ...answers())
      await run(t.client)
      const sent = t.sent()
      expect(sent.map((s) => s.method)).toEqual(methods)
      for (const s of sent) {
        expect(s.headers.authorization).toBe(`Bearer ${TOKEN}`)
        expect(s.origin).toBe(ORIGIN)
      }
      expect(t.token).toHaveBeenCalled()
    },
  )

  it.each(runs)(
    '%s waits out a rate limit through the fake sleep and the fixed now',
    async (_name, run, answers, methods) => {
      const t = setupAs('test-bot', limited(), ...answers())
      await run(t.client)
      expect(t.waits()).toEqual([11000])
      expect(t.lines()).toHaveLength(1)
      expect(t.sent().map((s) => s.method)).toEqual([methods[0], ...methods])
    },
  )

  it.each([
    ['getIssue', (c: GitHubClient) => c.getIssue(7), () => json(200, restIssue())],
    ['listIssues', (c: GitHubClient) => c.listIssues(), () => json(200, [restIssue()])],
  ])(
    '%s waits 2000 ms after a 503 on the GET and logs one debug line',
    async (_name, run, good) => {
      const t = setup(empty(503), good())
      await run(t.client)
      expect(t.waits()).toEqual([2000])
      expect(t.lines()).toHaveLength(1)
      expect(t.sent().map((s) => s.method)).toEqual(['GET', 'GET'])
    },
  )

  it('retries a PATCH after a 503', async () => {
    const t = setup(empty(503), json(200, restIssue({ state: 'closed' })))
    expectIssue(await t.client.closeIssue(7), issue({ state: 'closed' }))
    expect(t.waits()).toEqual([2000])
    expect(t.sent().map((s) => s.method)).toEqual(['PATCH', 'PATCH'])
  })

  it('sends the login in no URL, header or body', async () => {
    const login = 'test-bot-probe'
    const answer = (): Answer => json(200, restIssue({ user: { login } }))
    const t = setupAs(
      login,
      json(200, [restIssue({ user: { login } })]),
      answer(),
      json(201, restIssue({ user: { login } })),
      answer(),
      answer(),
      answer(),
      answer(),
    )
    await t.client.listIssues({ state: 'all', labels: ['task'], milestone: 2 })
    await t.client.getIssue(7)
    await t.client.createIssue({ title: 'T', body: 'b', labels: ['task'], milestone: 2 })
    await t.client.updateIssue(7, { title: 'T', body: 'b', labels: ['task'], milestone: null })
    await t.client.updateIssue(7, { labels: [] })
    await t.client.closeIssue(7, 'not_planned')
    const sent = t.sent()
    expect(sent).toHaveLength(7)
    for (const s of sent) {
      expect(s.url).not.toContain(login)
      expect(JSON.stringify(s.headers)).not.toContain(login)
      expect(s.body ?? '').not.toContain(login)
    }
  })
})
