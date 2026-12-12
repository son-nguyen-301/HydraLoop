// Acceptance tests for HL-312 items 1 to 4: the three blocked-by calls of the real GitHub client.
// The cases come from .hydraloop/specs/HL-312/spec.md.
//
// No test calls GitHub, the network or a real gh, and no test waits for real time. Each client
// gets a fake fetch that gives a fresh Response per answer, a fake sleep that records its waits,
// a fixed now and a made-up token. The global fetch is a spy and getToken is wrapped in a spy, so
// a call that falls back to a default shows.
//
// The type checks of item 4 run in `npm run typecheck`, not in vitest.
//
// The HL-313 describes at the end test the blocked-by count on Issue, freshBlockers and the fake.
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import * as core from '../../../src/core/index.js'
import { HydraError } from '../../../src/core/errors.js'
import { createClient } from '../../../src/core/github/client.js'
import type { ClientOptions, GitHubClient } from '../../../src/core/github/client.js'
import { GitHubApiError } from '../../../src/core/github/request.js'
import type { Fetch, Sleep } from '../../../src/core/github/request.js'
import type { Issue } from '../../../src/core/github/types.js'
import { FakeGitHub } from '../../support/fake-github.js'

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
/** The blocked-by path of issue 7. */
const B7 = `${P}/7/dependencies/blocked_by`
/** The first page of B7 as paginate asks for it. */
const B7_PAGE = `${B7}?per_page=100`
/** The blocker's issue number. */
const BLOCKER = 12
/** The blocker's internal id: not its number. */
const BID = 9012
/** The path of the blocker lookup. */
const BP = `${P}/${BLOCKER}`
/** The DELETE path of the link from 7 to the blocker. */
const D7 = `${B7}/${BID}`

/** The line a write's error ends with when a try got a 5xx or a network error. */
const MAY = ' The change may have gone through; check before you try again.'

const LIST_NUMBER = 'listBlockedBy: number must be a whole number of 1 or more'
const ADD_NUMBER = 'addBlockedBy: number must be a whole number of 1 or more'
const ADD_BLOCKER = 'addBlockedBy: blocker must be a whole number of 1 or more'
const REMOVE_NUMBER = 'removeBlockedBy: number must be a whole number of 1 or more'
const REMOVE_BLOCKER = 'removeBlockedBy: blocker must be a whole number of 1 or more'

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
  id: 1007,
  node_id: 'I_test_node_7',
  number: 7,
  title: 'task 7',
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
  issue_dependencies_summary: { blocked_by: 0, total_blocked_by: 0, blocking: 0 },
})

/** A REST issue with this id and number; the other fields follow from the number. */
function rest(
  id: number,
  number: number,
  fields: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    ...REST_ISSUE,
    url: `https://api.github.com/repos/o/r/issues/${number}`,
    html_url: `https://github.com/o/r/issues/${number}`,
    id,
    node_id: `I_test_node_${number}`,
    number,
    title: `task ${number}`,
    ...fields,
  }
}

/** The Issue the client gives for rest(id, number), with these fields set. */
function issue(id: number, number: number, fields: Partial<Issue> = {}): Issue {
  return {
    id,
    number,
    title: `task ${number}`,
    body: 'Needs: none',
    state: 'open',
    author: 'test-bot',
    labels: ['task', 'P0'],
    milestone: 2,
    total_blocked_by: 0,
    ...fields,
  }
}

/** The numbers of a list, in order. */
function numbers(list: readonly Issue[]): number[] {
  return list.map((i) => i.number)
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

/** The GET of the blocker: issue 12 with id 9012. */
function lookup(): Answer {
  return json(200, rest(BID, BLOCKER))
}

/** The 201 GitHub gives for a POST that added the link: the blocked issue. */
function added(): Answer {
  return json(201, rest(1007, 7))
}

/** The 200 GitHub gives for a DELETE that removed the link: the blocked issue. */
function removed(): Answer {
  return json(200, rest(1007, 7))
}

/** A one-page list. */
function list(...items: unknown[]): Answer {
  return json(200, items)
}

/** A 422 as GitHub gives it for a link that is there already. */
function exists(): Answer {
  return json(422, {
    message: 'Validation Failed',
    errors: [{ resource: 'IssueDependency', code: 'custom', message: 'already exists' }],
  })
}

/** A 404 Not Found. */
function notFound(): Answer {
  return json(404, { message: 'Not Found' })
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
  /** Each request as [method, path], in order. */
  calls(): [string | undefined, string][]
  /** The waits sleep got, in ms. */
  waits(): number[]
  /** The debug lines, in order. */
  lines(): string[]
}

function makeSetup(repo: string, login: string | undefined, answers: Answer[]): Setup {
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
  const sent = (): Sent[] =>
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
    })
  return {
    client: createClient({ repo }, options),
    fetch,
    sleep,
    token,
    debug,
    sent,
    calls: () => sent().map((s) => [s.method, s.path]),
    waits: () => sleep.mock.calls.map((call) => call[0]),
    lines: () => debug.mock.calls.map((call) => call[0]),
  }
}

/** The fakes and a client for o/r with no login. */
function setup(...answers: Answer[]): Setup {
  return makeSetup('o/r', undefined, answers)
}

type CallName = 'listBlockedBy' | 'addBlockedBy' | 'removeBlockedBy'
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

/** Runs the call, checks it did not throw and gave a promise, and gives what it resolves with. */
async function resultOf(run: () => unknown): Promise<unknown> {
  let result: unknown
  expect(() => {
    result = run()
  }).not.toThrow()
  expect(result).toBeInstanceOf(Promise)
  const value: unknown = await result
  return value
}

/** A TypeError (not a HydraError) with exactly this message, which does not echo the marker. */
function expectTypeError(err: unknown, message: string): void {
  expect(err).toBeInstanceOf(TypeError)
  expect(err).not.toBeInstanceOf(HydraError)
  const msg = (err as Error).message
  expect(msg).toBe(message)
  expect(msg.toLowerCase()).not.toContain(PROBE)
}

/** Nothing was sent and no token was read, through the options or the defaults. */
function expectNothingSent(t: Setup): void {
  expect(t.token).not.toHaveBeenCalled()
  expect(t.fetch).not.toHaveBeenCalled()
  expect(t.sleep).not.toHaveBeenCalled()
  expect(globalFetch).not.toHaveBeenCalled()
  expect(getTokenSpy).not.toHaveBeenCalled()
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

/** The issue misfit: fixed message, the place, tries 0, no marker, no cause. */
function expectMisfit(err: unknown, place: Place): void {
  expectApiError(
    err,
    `GitHub sent an issue HydraLoop cannot read for ${place.method} ${place.path}.`,
    place,
    0,
  )
  expect((err as Error).message.toLowerCase()).not.toContain(PROBE)
  expect((err as Error).cause).toBeUndefined()
}

/** The value is this Issue: exactly the 9 keys in type order, frozen, labels frozen. */
function expectIssue(value: unknown, want: Issue): void {
  expect(value).toEqual(want)
  expect(Object.keys(value as object)).toEqual(ISSUE_KEYS)
  expect(Object.isFrozen(value)).toBe(true)
  expect(Object.isFrozen((value as Issue).labels)).toBe(true)
}

/** The list is a plain array that is not frozen. */
function expectPlainArray(value: unknown): void {
  expect(Array.isArray(value)).toBe(true)
  expect(Object.getPrototypeOf(value)).toBe(Array.prototype)
  expect(Object.isFrozen(value)).toBe(false)
}

/** Every Proxy trap. */
const TRAPS = [
  'apply',
  'construct',
  'defineProperty',
  'deleteProperty',
  'get',
  'getOwnPropertyDescriptor',
  'getPrototypeOf',
  'has',
  'isExtensible',
  'ownKeys',
  'preventExtensions',
  'set',
  'setPrototypeOf',
] as const

/** A Proxy over a Number object 7 whose every trap records its name in log and throws. */
function trapProxy(log: string[]): object {
  const handler: Record<string, unknown> = {}
  for (const trap of TRAPS) {
    handler[trap] = (): never => {
      log.push(trap)
      throw new Error(PROBE)
    }
  }
  const target: object = new Number(7)
  return new Proxy(target, handler)
}

/** A revoked Proxy over the target: any step on it throws. */
function revoked(target: object): object {
  const { proxy, revoke } = Proxy.revocable(target, {})
  revoke()
  return proxy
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

/**
 * Values that are not a number: a safe integer of 1 or more. Each is built per test from a trap
 * log, so a Proxy that ran a trap shows.
 */
const BAD_NUMBERS: [string, (traps: string[]) => unknown][] = [
  ['0', () => 0],
  ['-0', () => -0],
  ['-1', () => -1],
  ['1.5', () => 1.5],
  ['NaN', () => NaN],
  ['Infinity', () => Infinity],
  ['-Infinity', () => -Infinity],
  ['2**53', () => 2 ** 53],
  ["'7'", () => '7'],
  ['7n', () => 7n],
  ['true', () => true],
  ['null', () => null],
  ['undefined', () => undefined],
  ['a Number object', () => new Number(7)],
  ['an array', () => [7]],
  ['an object', () => ({})],
  ['a Proxy whose every trap throws', (traps) => trapProxy(traps)],
  ['a revoked Proxy', () => revoked(new Number(7))],
  ['the probe', () => PROBE],
]

/** Misfit list items, each mapped through toIssue. */
const BAD_ITEMS: [string, unknown][] = [
  ['the probe as text', PROBE],
  ['null', null],
  ['a number', BID],
  ['an array', [rest(BID, BLOCKER)]],
  [
    'no id',
    (() => {
      const item = rest(BID, BLOCKER)
      delete item.id
      return item
    })(),
  ],
  ['id 0', rest(0, BLOCKER)],
  ["id '9012'", rest(BID, BLOCKER, { id: String(BID) })],
  [
    'no number',
    (() => {
      const item = rest(BID, BLOCKER)
      delete item.number
      return item
    })(),
  ],
  ['state the probe', rest(BID, BLOCKER, { state: PROBE })],
  ['user the probe', rest(BID, BLOCKER, { user: PROBE })],
  ['labels the probe', rest(BID, BLOCKER, { labels: PROBE })],
]

describe('item 1: listBlockedBy', () => {
  it('sends one GET of the blocked-by path with only per_page=100 and gives the mapped issues', async () => {
    const t = setup(list(rest(BID, BLOCKER)))
    const result = await t.client.listBlockedBy(7)
    expect(result).toHaveLength(1)
    expectIssue(result[0], issue(BID, BLOCKER))
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'GET',
      origin: ORIGIN,
      path: B7,
      params: { per_page: '100' },
      paramCount: 1,
      body: undefined,
    })
    expect(sent[0]?.headers['content-type']).toBeUndefined()
  })

  it('reads every page through the Link next and gives the issues of both pages', async () => {
    const page2 = `${ORIGIN}${B7}?per_page=100&page=2`
    const t = setup(
      json(200, [rest(3001, 30), rest(3002, 5)], {
        link: `<${page2}>; rel="next", <${page2}>; rel="last"`,
      }),
      json(200, [rest(3003, 18)]),
    )
    const result = await t.client.listBlockedBy(7)
    expect(numbers(result)).toEqual([30, 5, 18])
    for (const item of result) {
      expect(Object.keys(item)).toEqual(ISSUE_KEYS)
      expect(Object.isFrozen(item)).toBe(true)
    }
    expectIssue(result[2], issue(3003, 18))
    expect(t.calls()).toEqual([
      ['GET', B7],
      ['GET', B7],
    ])
    expect(t.sent()[0]?.params).toEqual({ per_page: '100' })
    expect(t.sent()[1]?.url).toBe(page2)
  })

  it("keeps GitHub's order: not sorted by number, id or state", async () => {
    const t = setup(
      list(
        rest(50, 9, { state: 'closed' }),
        rest(10, 40),
        rest(90, 2, { state: 'closed' }),
        rest(20, 1),
      ),
    )
    const result = await t.client.listBlockedBy(7)
    expect(numbers(result)).toEqual([9, 40, 2, 1])
    expect(result.map((i) => i.id)).toEqual([50, 10, 90, 20])
  })

  it('gives each blocker with its state, open or closed', async () => {
    const t = setup(
      list(rest(3001, 30, { state: 'closed', state_reason: 'completed' }), rest(3002, 31)),
    )
    const result = await t.client.listBlockedBy(7)
    expectIssue(result[0], issue(3001, 30, { state: 'closed' }))
    expectIssue(result[1], issue(3002, 31, { state: 'open' }))
  })

  it('maps each item through toIssue: body null, no user, no labels, no milestone', async () => {
    const item = rest(3001, 30, { body: null, user: null, milestone: null })
    delete item.labels
    const t = setup(list(item))
    const result = await t.client.listBlockedBy(7)
    expectIssue(result[0], issue(3001, 30, { body: '', author: '', labels: [], milestone: null }))
  })

  it('keeps an item with a pull_request key: no item is dropped', async () => {
    const pr = rest(3002, 31, {
      pull_request: { url: 'https://api.github.com/repos/o/r/pulls/31', merged_at: null },
    })
    const t = setup(list(rest(3001, 30), pr))
    const result = await t.client.listBlockedBy(7)
    expect(numbers(result)).toEqual([30, 31])
    expectIssue(result[1], issue(3002, 31))
  })

  it('keeps a blocker from another repo as GitHub gives it, with that repo number', async () => {
    const other = rest(777001, 3, {
      url: 'https://api.github.com/repos/test-other/x/issues/3',
      repository_url: 'https://api.github.com/repos/test-other/x',
      html_url: 'https://github.com/test-other/x/issues/3',
    })
    const t = setup(list(other))
    const result = await t.client.listBlockedBy(7)
    expectIssue(result[0], issue(777001, 3))
  })

  it('gives [] for an empty list, a new plain array each call, not frozen', async () => {
    const t = setup(list(), list())
    const a = await t.client.listBlockedBy(7)
    const b = await t.client.listBlockedBy(7)
    expect(a).toEqual([])
    expectPlainArray(a)
    expect(a).not.toBe(b)
  })

  it('gives a plain array that is not frozen, of frozen issues', async () => {
    const t = setup(list(rest(3001, 30), rest(3002, 31)))
    const result = await t.client.listBlockedBy(7)
    expectPlainArray(result)
    for (const item of result) expect(Object.isFrozen(item)).toBe(true)
    result.push(issue(1, 1))
    expect(result).toHaveLength(3)
  })

  it('sends a GET again after a 502 (GET is retried)', async () => {
    const t = setup(empty(502), list(rest(BID, BLOCKER)))
    expect(numbers(await t.client.listBlockedBy(7))).toEqual([BLOCKER])
    expect(t.calls()).toEqual([
      ['GET', B7],
      ['GET', B7],
    ])
    expect(t.waits()).toEqual([2000])
  })

  it('takes the largest safe number and writes it in plain digits', async () => {
    const t = setup(list())
    await t.client.listBlockedBy(2 ** 53 - 1)
    expect(t.sent()[0]?.path).toBe(`${P}/9007199254740991/dependencies/blocked_by`)
  })

  it('names the repo of client.repo as it is in the path', async () => {
    const t = makeSetup('Test-Org/repo.x', undefined, [list()])
    await t.client.listBlockedBy(7)
    expect(t.sent()[0]?.path).toBe('/repos/Test-Org/repo.x/issues/7/dependencies/blocked_by')
  })

  it('rejects a 404 (no such issue) with the request error as it is', async () => {
    const t = setup(notFound())
    expectApiError(
      await rejectionOf(() => t.client.listBlockedBy(7)),
      `GitHub answered 404 to GET ${B7_PAGE}: Not Found.`,
      { status: 404, method: 'GET', path: B7_PAGE },
      1,
    )
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('rejects a 403 with no rate-limit headers with the request error as it is', async () => {
    const t = setup(json(403, { message: 'Resource not accessible by integration' }))
    expectApiError(
      await rejectionOf(() => t.client.listBlockedBy(7)),
      `GitHub answered 403 to GET ${B7_PAGE}: Resource not accessible by integration.`,
      { status: 403, method: 'GET', path: B7_PAGE },
      1,
    )
  })

  it.each(BAD_ITEMS)('fails the whole call on a misfit item (%s)', async (_name, item) => {
    const t = setup(list(rest(3001, 30), item))
    expectMisfit(await rejectionOf(() => t.client.listBlockedBy(7)), {
      status: 200,
      method: 'GET',
      path: B7,
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('fails the whole call on a misfit item of page 2, with no partial list', async () => {
    const page2 = `${ORIGIN}${B7}?per_page=100&page=2`
    const t = setup(
      json(200, [rest(3001, 30)], { link: `<${page2}>; rel="next"` }),
      json(200, [rest(3002, 31), rest(3003, 32, { state: PROBE })]),
    )
    expectMisfit(await rejectionOf(() => t.client.listBlockedBy(7)), {
      status: 200,
      method: 'GET',
      path: B7,
    })
    expect(t.fetch).toHaveBeenCalledTimes(2)
  })

  it.each(BAD_NUMBERS)('refuses number %s before the token is read', async (_name, make) => {
    const traps: string[] = []
    const t = setup(list())
    expectTypeError(
      await rejectionOf(() => loose(t.client).listBlockedBy(make(traps))),
      LIST_NUMBER,
    )
    expectNothingSent(t)
    expect(traps).toEqual([])
  })

  it('refuses a call with no arguments', async () => {
    const t = setup(list())
    expectTypeError(await rejectionOf(() => loose(t.client).listBlockedBy()), LIST_NUMBER)
    expectNothingSent(t)
  })
})

describe('item 2: addBlockedBy', () => {
  it('looks up the blocker, sends one POST with exactly {"issue_id":<id>} and resolves undefined', async () => {
    const t = setup(lookup(), added())
    expect(await t.client.addBlockedBy(7, BLOCKER)).toBeUndefined()
    const sent = t.sent()
    expect(sent).toHaveLength(2)
    expect(sent[0]).toMatchObject({
      method: 'GET',
      origin: ORIGIN,
      path: BP,
      paramCount: 0,
      body: undefined,
    })
    expect(sent[1]).toMatchObject({ method: 'POST', origin: ORIGIN, path: B7, paramCount: 0 })
    expect(sent[1]?.body).toBe(`{"issue_id":${BID}}`)
    expect(sent[1]?.headers['content-type']).toBe('application/json')
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it.each([
    ['id 1', 1],
    ['id 2**53 - 1', 2 ** 53 - 1],
    ['an id equal to another number', 7],
  ])('sends the id from the lookup, not the number (%s)', async (_name, id) => {
    const t = setup(json(200, rest(id, BLOCKER)), added())
    await t.client.addBlockedBy(7, BLOCKER)
    expect(t.sent()[1]?.body).toBe(JSON.stringify({ issue_id: id }))
  })

  it('takes the id of a blocker the lookup gives as a pull request', async () => {
    const pr = rest(BID, BLOCKER, {
      pull_request: { url: 'https://api.github.com/repos/o/r/pulls/12', merged_at: null },
    })
    const t = setup(json(200, pr), added())
    expect(await t.client.addBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.sent()[1]?.body).toBe(`{"issue_id":${BID}}`)
  })

  it.each([
    ['an empty 201', empty(201)],
    ['a 204', empty(204)],
    ['a 201 with the probe as JSON text', json(201, PROBE)],
    ['a 200 with an object that is no issue', json(200, { probe: PROBE })],
    ['a 201 with null', json(201, null)],
  ])('does not map the POST answer (%s)', async (_name, answer) => {
    const t = setup(lookup(), answer)
    expect(await t.client.addBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.fetch).toHaveBeenCalledTimes(2)
  })

  it('rejects a 404 on the lookup with that error as it is and sends nothing more', async () => {
    const t = setup(notFound(), added())
    expectApiError(
      await rejectionOf(() => t.client.addBlockedBy(7, BLOCKER)),
      `GitHub answered 404 to GET ${BP}: Not Found.`,
      { status: 404, method: 'GET', path: BP },
      1,
    )
    expect(t.calls()).toEqual([['GET', BP]])
  })

  it('sends the lookup again after a 502 (GET is retried)', async () => {
    const t = setup(empty(502), lookup(), added())
    expect(await t.client.addBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['GET', BP],
      ['POST', B7],
    ])
    expect(t.waits()).toEqual([2000])
  })

  it.each(BAD_ITEMS)(
    'rejects a misfit lookup answer (%s) with the issue misfit and sends nothing more',
    async (_name, answer) => {
      const t = setup(json(200, answer), added())
      expectMisfit(await rejectionOf(() => t.client.addBlockedBy(7, BLOCKER)), {
        status: 200,
        method: 'GET',
        path: BP,
      })
      expect(t.calls()).toEqual([['GET', BP]])
    },
  )

  it('names the status of the lookup answer in its misfit', async () => {
    const t = setup(json(203, rest(BID, BLOCKER, { state: PROBE })), added())
    expectMisfit(await rejectionOf(() => t.client.addBlockedBy(7, BLOCKER)), {
      status: 203,
      method: 'GET',
      path: BP,
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('resolves a repeat add: a 422, and the read back finds the id', async () => {
    const t = setup(lookup(), exists(), list(rest(3001, 30), rest(BID, BLOCKER)))
    expect(await t.client.addBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['POST', B7],
      ['GET', B7],
    ])
    const back = t.sent()[2]
    expect(back?.params).toEqual({ per_page: '100' })
    expect(back?.paramCount).toBe(1)
    expect(back?.body).toBeUndefined()
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('finds the id on page 2 of the read back', async () => {
    const page2 = `${ORIGIN}${B7}?per_page=100&page=2`
    const t = setup(
      lookup(),
      exists(),
      json(200, [rest(3001, 30)], { link: `<${page2}>; rel="next"` }),
      list(rest(3002, 31), rest(BID, BLOCKER)),
    )
    expect(await t.client.addBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['POST', B7],
      ['GET', B7],
      ['GET', B7],
    ])
    expect(t.sent()[3]?.url).toBe(page2)
  })

  it('compares by id, not number: an item with the id and another number is there', async () => {
    const t = setup(lookup(), exists(), list(rest(BID, 999)))
    expect(await t.client.addBlockedBy(7, BLOCKER)).toBeUndefined()
  })

  it('resolves a 422 with any message, or none, when the read back finds the id', async () => {
    const t = setup(lookup(), empty(422), list(rest(BID, BLOCKER)))
    expect(await t.client.addBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.fetch).toHaveBeenCalledTimes(3)
  })

  it.each([
    ['an empty list', [] as unknown[]],
    ['other blockers', [rest(3001, 30), rest(3002, 31)]],
    ['an item with the number and another id', [rest(5555, BLOCKER)]],
    ['an item whose id is the blocker number', [rest(BLOCKER, 40)]],
    ['an item whose number is the blocker id', [rest(5555, BID)]],
  ])(
    'rejects a 422 the read back does not explain (%s) with the 422 as it is',
    async (_name, items) => {
      const t = setup(lookup(), exists(), list(...items))
      expectApiError(
        await rejectionOf(() => t.client.addBlockedBy(7, BLOCKER)),
        `GitHub answered 422 to POST ${B7}: Validation Failed.`,
        { status: 422, method: 'POST', path: B7 },
        1,
      )
      expect(t.calls()).toEqual([
        ['GET', BP],
        ['POST', B7],
        ['GET', B7],
      ])
    },
  )

  it('rejects a 422 with no message the read back does not explain', async () => {
    const t = setup(lookup(), empty(422), list())
    expectApiError(
      await rejectionOf(() => t.client.addBlockedBy(7, BLOCKER)),
      `GitHub answered 422 to POST ${B7}.`,
      { status: 422, method: 'POST', path: B7 },
      1,
    )
  })

  it('rejects a self block: the 422 for 7 blocked by 7 stays, since the read back has no 7', async () => {
    const t = setup(json(200, rest(1007, 7)), json(422, { message: 'Validation Failed' }), list())
    expectApiError(
      await rejectionOf(() => t.client.addBlockedBy(7, 7)),
      `GitHub answered 422 to POST ${B7}: Validation Failed.`,
      { status: 422, method: 'POST', path: B7 },
      1,
    )
    expect(t.calls()).toEqual([
      ['GET', `${P}/7`],
      ['POST', B7],
      ['GET', B7],
    ])
    expect(t.sent()[1]?.body).toBe('{"issue_id":1007}')
  })

  it('rejects with the read back error as it is when the read back gets a 404', async () => {
    const t = setup(lookup(), exists(), notFound())
    expectApiError(
      await rejectionOf(() => t.client.addBlockedBy(7, BLOCKER)),
      `GitHub answered 404 to GET ${B7_PAGE}: Not Found.`,
      { status: 404, method: 'GET', path: B7_PAGE },
      1,
    )
    expect(t.fetch).toHaveBeenCalledTimes(3)
  })

  it('rejects with the read back misfit when a read back item does not fit', async () => {
    const t = setup(lookup(), exists(), list(rest(BID, BLOCKER), rest(3001, 30, { state: PROBE })))
    expectMisfit(await rejectionOf(() => t.client.addBlockedBy(7, BLOCKER)), {
      status: 200,
      method: 'GET',
      path: B7,
    })
  })

  it('sends the read back again after a 502 (GET is retried)', async () => {
    const t = setup(lookup(), exists(), empty(502), list(rest(BID, BLOCKER)))
    expect(await t.client.addBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['POST', B7],
      ['GET', B7],
      ['GET', B7],
    ])
    expect(t.waits()).toEqual([2000])
  })

  it('the example: a 502, then a 422 on the retry, and the read back finds the id', async () => {
    const t = setup(lookup(), empty(502), exists(), list(rest(BID, BLOCKER)))
    expect(await t.client.addBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['POST', B7],
      ['POST', B7],
      ['GET', B7],
    ])
    expect(t.waits()).toEqual([2000])
    expect(t.lines()).toHaveLength(1)
    const sent = t.sent()
    expect(sent[1]?.body).toBe(`{"issue_id":${BID}}`)
    expect(sent[2]?.body).toBe(`{"issue_id":${BID}}`)
  })

  it('a 502, then a 422 the read back does not explain: rejects with the 422 and its "may have gone through" end', async () => {
    const t = setup(lookup(), empty(502), exists(), list(rest(3001, 30)))
    expectApiError(
      await rejectionOf(() => t.client.addBlockedBy(7, BLOCKER)),
      `GitHub answered 422 to POST ${B7}: Validation Failed.${MAY}`,
      { status: 422, method: 'POST', path: B7 },
      2,
    )
    expect(t.fetch).toHaveBeenCalledTimes(4)
  })

  it('sends the POST again after a 502 and resolves on the 201', async () => {
    const t = setup(lookup(), empty(502), added())
    expect(await t.client.addBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['POST', B7],
      ['POST', B7],
    ])
    expect(t.waits()).toEqual([2000])
  })

  it('sends the POST again after a network error and resolves on the 201', async () => {
    const t = setup(lookup(), new Error(PROBE), added())
    expect(await t.client.addBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['POST', B7],
      ['POST', B7],
    ])
    expect(t.waits()).toEqual([2000])
  })

  it('five 502s on the POST: waits 2, 4, 8, 16 s, then rejects with the 502 error, no read back', async () => {
    const t = setup(lookup(), empty(502), empty(502), empty(502), empty(502), empty(502), list())
    expectApiError(
      await rejectionOf(() => t.client.addBlockedBy(7, BLOCKER)),
      `GitHub answered 502 to POST ${B7}.${MAY}`,
      { status: 502, method: 'POST', path: B7 },
      5,
    )
    expect(t.waits()).toEqual([2000, 4000, 8000, 16000])
    expect(t.fetch).toHaveBeenCalledTimes(6)
  })

  it('five network errors on the POST: rejects with the network error, no read back', async () => {
    const e = (): Error => new Error(PROBE)
    const t = setup(lookup(), e(), e(), e(), e(), e(), list())
    const err = await rejectionOf(() => t.client.addBlockedBy(7, BLOCKER))
    expectApiError(
      err,
      `Could not reach GitHub for POST ${B7}.${MAY}`,
      { status: null, method: 'POST', path: B7 },
      5,
    )
    expect((err as Error).message).not.toContain(PROBE)
    expect(t.fetch).toHaveBeenCalledTimes(6)
  })

  it.each([
    [400, 'Problems parsing JSON'],
    [401, 'Bad credentials'],
    [403, 'Resource not accessible by integration'],
    [404, 'Not Found'],
    [410, 'Issues are disabled for this repo'],
  ])('rejects a %i on the POST as it is, with no read back', async (status, message) => {
    const t = setup(lookup(), json(status, { message }), list(rest(BID, BLOCKER)))
    expectApiError(
      await rejectionOf(() => t.client.addBlockedBy(7, BLOCKER)),
      `GitHub answered ${status} to POST ${B7}: ${message}.`,
      { status, method: 'POST', path: B7 },
      1,
    )
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['POST', B7],
    ])
  })

  it('takes the largest safe numbers and writes them in plain digits', async () => {
    const big = 2 ** 53 - 1
    const t = setup(json(200, rest(BID, big)), added())
    await t.client.addBlockedBy(big, big)
    expect(t.calls()).toEqual([
      ['GET', `${P}/9007199254740991`],
      ['POST', `${P}/9007199254740991/dependencies/blocked_by`],
    ])
  })

  it('names the repo of client.repo as it is in every path', async () => {
    const t = makeSetup('Test-Org/repo.x', undefined, [lookup(), exists(), list(rest(BID, 12))])
    await t.client.addBlockedBy(7, BLOCKER)
    expect(t.calls()).toEqual([
      ['GET', '/repos/Test-Org/repo.x/issues/12'],
      ['POST', '/repos/Test-Org/repo.x/issues/7/dependencies/blocked_by'],
      ['GET', '/repos/Test-Org/repo.x/issues/7/dependencies/blocked_by'],
    ])
  })

  it.each(BAD_NUMBERS)('refuses number %s before the token is read', async (_name, make) => {
    const traps: string[] = []
    const t = setup(lookup(), added())
    expectTypeError(
      await rejectionOf(() => loose(t.client).addBlockedBy(make(traps), BLOCKER)),
      ADD_NUMBER,
    )
    expectNothingSent(t)
    expect(traps).toEqual([])
  })

  it.each(BAD_NUMBERS)('refuses blocker %s before the token is read', async (_name, make) => {
    const traps: string[] = []
    const t = setup(lookup(), added())
    expectTypeError(
      await rejectionOf(() => loose(t.client).addBlockedBy(7, make(traps))),
      ADD_BLOCKER,
    )
    expectNothingSent(t)
    expect(traps).toEqual([])
  })

  it.each([
    ['no arguments', () => [], ADD_NUMBER],
    ['no blocker', () => [7], ADD_BLOCKER],
    ['number, then blocker', () => [0, 0], ADD_NUMBER],
    ['the probe as number, then blocker null', () => [PROBE, null], ADD_NUMBER],
    ['a revoked Proxy as both', () => [revoked({}), revoked({})], ADD_NUMBER],
    ["blocker '12'", () => [7, '12'], ADD_BLOCKER],
    ['blocker 12n', () => [7, 12n], ADD_BLOCKER],
  ])('checks in order: %s', async (_name, args, message) => {
    const t = setup(lookup(), added())
    expectTypeError(await rejectionOf(() => loose(t.client).addBlockedBy(...args())), message)
    expectNothingSent(t)
  })
})

describe('item 3: removeBlockedBy', () => {
  it('looks up the blocker, sends one DELETE of the link by id and resolves undefined', async () => {
    const t = setup(lookup(), removed())
    expect(await t.client.removeBlockedBy(7, BLOCKER)).toBeUndefined()
    const sent = t.sent()
    expect(sent).toHaveLength(2)
    expect(sent[0]).toMatchObject({ method: 'GET', origin: ORIGIN, path: BP, paramCount: 0 })
    expect(sent[0]?.body).toBeUndefined()
    expect(sent[1]).toMatchObject({
      method: 'DELETE',
      origin: ORIGIN,
      url: `${ORIGIN}${D7}`,
      path: D7,
      paramCount: 0,
      body: undefined,
    })
    expect(sent[1]?.headers['content-type']).toBeUndefined()
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it.each([
    ['id 1', 1],
    ['id 2**53 - 1', 2 ** 53 - 1],
    ['an id equal to another number', 7],
  ])('puts the id from the lookup in the path, not the number (%s)', async (_name, id) => {
    const t = setup(json(200, rest(id, BLOCKER)), removed())
    await t.client.removeBlockedBy(7, BLOCKER)
    expect(t.sent()[1]?.path).toBe(`${B7}/${String(id)}`)
  })

  it.each([
    ['a 204', empty(204)],
    ['an empty 200', empty(200)],
    ['a 200 with the probe as JSON text', json(200, PROBE)],
    ['a 200 with an object that is no issue', json(200, { probe: PROBE })],
  ])('does not map the DELETE answer (%s)', async (_name, answer) => {
    const t = setup(lookup(), answer)
    expect(await t.client.removeBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.fetch).toHaveBeenCalledTimes(2)
  })

  it('rejects a 404 on the lookup with that error as it is and sends nothing more', async () => {
    const t = setup(notFound(), removed())
    expectApiError(
      await rejectionOf(() => t.client.removeBlockedBy(7, BLOCKER)),
      `GitHub answered 404 to GET ${BP}: Not Found.`,
      { status: 404, method: 'GET', path: BP },
      1,
    )
    expect(t.calls()).toEqual([['GET', BP]])
  })

  it('rejects a misfit lookup answer with the issue misfit and sends nothing more', async () => {
    const t = setup(json(200, rest(BID, BLOCKER, { id: PROBE })), removed())
    expectMisfit(await rejectionOf(() => t.client.removeBlockedBy(7, BLOCKER)), {
      status: 200,
      method: 'GET',
      path: BP,
    })
    expect(t.calls()).toEqual([['GET', BP]])
  })

  it('sends the lookup again after a 503 (GET is retried)', async () => {
    const t = setup(empty(503), lookup(), removed())
    expect(await t.client.removeBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['GET', BP],
      ['DELETE', D7],
    ])
    expect(t.waits()).toEqual([2000])
  })

  it.each([
    ['an empty list', [] as unknown[]],
    ['other blockers', [rest(3001, 30), rest(3002, 31)]],
    ['an item with the number and another id', [rest(5555, BLOCKER)]],
    ['an item whose id is the blocker number', [rest(BLOCKER, 40)]],
    ['an item whose number is the blocker id', [rest(5555, BID)]],
  ])('resolves a 404 when the read back does not find the id (%s)', async (_name, items) => {
    const t = setup(lookup(), notFound(), list(...items))
    expect(await t.client.removeBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['DELETE', D7],
      ['GET', B7],
    ])
    const back = t.sent()[2]
    expect(back?.params).toEqual({ per_page: '100' })
    expect(back?.paramCount).toBe(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('resolves a 404 with no message when the id is gone', async () => {
    const t = setup(lookup(), empty(404), list())
    expect(await t.client.removeBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.fetch).toHaveBeenCalledTimes(3)
  })

  it('rejects a 404 with the 404 as it is when the read back still lists the id', async () => {
    const t = setup(lookup(), notFound(), list(rest(3001, 30), rest(BID, BLOCKER)))
    expectApiError(
      await rejectionOf(() => t.client.removeBlockedBy(7, BLOCKER)),
      `GitHub answered 404 to DELETE ${D7}: Not Found.`,
      { status: 404, method: 'DELETE', path: D7 },
      1,
    )
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['DELETE', D7],
      ['GET', B7],
    ])
  })

  it('compares by id, not number: an item with the id and another number is still there', async () => {
    const t = setup(lookup(), notFound(), list(rest(BID, 999)))
    expectApiError(
      await rejectionOf(() => t.client.removeBlockedBy(7, BLOCKER)),
      `GitHub answered 404 to DELETE ${D7}: Not Found.`,
      { status: 404, method: 'DELETE', path: D7 },
      1,
    )
  })

  it('reads every page of the read back: the id on page 2 is still there', async () => {
    const page2 = `${ORIGIN}${B7}?per_page=100&page=2`
    const t = setup(
      lookup(),
      notFound(),
      json(200, [rest(3001, 30)], { link: `<${page2}>; rel="next"` }),
      list(rest(BID, BLOCKER)),
    )
    expectApiError(
      await rejectionOf(() => t.client.removeBlockedBy(7, BLOCKER)),
      `GitHub answered 404 to DELETE ${D7}: Not Found.`,
      { status: 404, method: 'DELETE', path: D7 },
      1,
    )
    expect(t.sent()[3]?.url).toBe(page2)
  })

  it("a 404 whose read back gets a 404 rejects with the read back's error", async () => {
    const t = setup(lookup(), notFound(), json(404, { message: 'Not Found' }))
    expectApiError(
      await rejectionOf(() => t.client.removeBlockedBy(7, BLOCKER)),
      `GitHub answered 404 to GET ${B7_PAGE}: Not Found.`,
      { status: 404, method: 'GET', path: B7_PAGE },
      1,
    )
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['DELETE', D7],
      ['GET', B7],
    ])
  })

  it('a 404 whose read back has a misfit item rejects with the misfit', async () => {
    const t = setup(lookup(), notFound(), list(rest(3001, 30, { id: 0 })))
    expectMisfit(await rejectionOf(() => t.client.removeBlockedBy(7, BLOCKER)), {
      status: 200,
      method: 'GET',
      path: B7,
    })
  })

  it('the example: a 502, then a 404 on the retry, and the read back does not find the id', async () => {
    const t = setup(lookup(), empty(502), notFound(), list(rest(3001, 30)))
    expect(await t.client.removeBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['DELETE', D7],
      ['DELETE', D7],
      ['GET', B7],
    ])
    expect(t.waits()).toEqual([2000])
    expect(t.lines()).toHaveLength(1)
  })

  it('a 502, then a 404 with the id still listed: rejects with the 404 and its "may have gone through" end', async () => {
    const t = setup(lookup(), empty(502), notFound(), list(rest(BID, BLOCKER)))
    expectApiError(
      await rejectionOf(() => t.client.removeBlockedBy(7, BLOCKER)),
      `GitHub answered 404 to DELETE ${D7}: Not Found.${MAY}`,
      { status: 404, method: 'DELETE', path: D7 },
      2,
    )
  })

  it('sends the DELETE again after a 502 and resolves on the 204', async () => {
    const t = setup(lookup(), empty(502), empty(204))
    expect(await t.client.removeBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['DELETE', D7],
      ['DELETE', D7],
    ])
    expect(t.waits()).toEqual([2000])
  })

  it('sends the DELETE again after a network error and resolves on the 200', async () => {
    const t = setup(lookup(), new Error(PROBE), removed())
    expect(await t.client.removeBlockedBy(7, BLOCKER)).toBeUndefined()
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['DELETE', D7],
      ['DELETE', D7],
    ])
    expect(t.waits()).toEqual([2000])
  })

  it('five 502s on the DELETE: waits 2, 4, 8, 16 s, then rejects with the 502 error, no read back', async () => {
    const t = setup(lookup(), empty(502), empty(502), empty(502), empty(502), empty(502), list())
    expectApiError(
      await rejectionOf(() => t.client.removeBlockedBy(7, BLOCKER)),
      `GitHub answered 502 to DELETE ${D7}.${MAY}`,
      { status: 502, method: 'DELETE', path: D7 },
      5,
    )
    expect(t.waits()).toEqual([2000, 4000, 8000, 16000])
    expect(t.fetch).toHaveBeenCalledTimes(6)
  })

  it.each([
    [401, 'Bad credentials'],
    [403, 'Resource not accessible by integration'],
    [410, 'Issues are disabled for this repo'],
    [422, 'Validation Failed'],
  ])('rejects a %i on the DELETE as it is, with no read back', async (status, message) => {
    const t = setup(lookup(), json(status, { message }), list())
    expectApiError(
      await rejectionOf(() => t.client.removeBlockedBy(7, BLOCKER)),
      `GitHub answered ${status} to DELETE ${D7}: ${message}.`,
      { status, method: 'DELETE', path: D7 },
      1,
    )
    expect(t.calls()).toEqual([
      ['GET', BP],
      ['DELETE', D7],
    ])
  })

  it('takes the largest safe numbers and writes them in plain digits', async () => {
    const big = 2 ** 53 - 1
    const t = setup(json(200, rest(big, big)), removed())
    await t.client.removeBlockedBy(big, big)
    expect(t.calls()).toEqual([
      ['GET', `${P}/9007199254740991`],
      ['DELETE', `${P}/9007199254740991/dependencies/blocked_by/9007199254740991`],
    ])
  })

  it('names the repo of client.repo as it is in every path', async () => {
    const t = makeSetup('Test-Org/repo.x', undefined, [lookup(), notFound(), list()])
    await t.client.removeBlockedBy(7, BLOCKER)
    expect(t.calls()).toEqual([
      ['GET', '/repos/Test-Org/repo.x/issues/12'],
      ['DELETE', `/repos/Test-Org/repo.x/issues/7/dependencies/blocked_by/${BID}`],
      ['GET', '/repos/Test-Org/repo.x/issues/7/dependencies/blocked_by'],
    ])
  })

  it.each(BAD_NUMBERS)('refuses number %s before the token is read', async (_name, make) => {
    const traps: string[] = []
    const t = setup(lookup(), removed())
    expectTypeError(
      await rejectionOf(() => loose(t.client).removeBlockedBy(make(traps), BLOCKER)),
      REMOVE_NUMBER,
    )
    expectNothingSent(t)
    expect(traps).toEqual([])
  })

  it.each(BAD_NUMBERS)('refuses blocker %s before the token is read', async (_name, make) => {
    const traps: string[] = []
    const t = setup(lookup(), removed())
    expectTypeError(
      await rejectionOf(() => loose(t.client).removeBlockedBy(7, make(traps))),
      REMOVE_BLOCKER,
    )
    expectNothingSent(t)
    expect(traps).toEqual([])
  })

  it.each([
    ['no arguments', () => [], REMOVE_NUMBER],
    ['no blocker', () => [7], REMOVE_BLOCKER],
    ['number, then blocker', () => [0, 0], REMOVE_NUMBER],
    ['the probe as number, then blocker null', () => [PROBE, null], REMOVE_NUMBER],
    ['a revoked Proxy as both', () => [revoked({}), revoked({})], REMOVE_NUMBER],
    ["blocker '12'", () => [7, '12'], REMOVE_BLOCKER],
    ['blocker 12n', () => [7, 12n], REMOVE_BLOCKER],
  ])('checks in order: %s', async (_name, args, message) => {
    const t = setup(lookup(), removed())
    expectTypeError(await rejectionOf(() => loose(t.client).removeBlockedBy(...args())), message)
    expectNothingSent(t)
  })
})

describe('item 4: the blocked-by calls pass the client options on, and the types', () => {
  /** Each call with good arguments, the answers it needs, and the requests it sends. */
  const runs: [string, (c: GitHubClient) => Promise<unknown>, () => Answer[], string[]][] = [
    ['listBlockedBy', (c) => c.listBlockedBy(7), () => [list(rest(BID, BLOCKER))], ['GET']],
    ['addBlockedBy', (c) => c.addBlockedBy(7, BLOCKER), () => [lookup(), added()], ['GET', 'POST']],
    [
      'addBlockedBy with a read back',
      (c) => c.addBlockedBy(7, BLOCKER),
      () => [lookup(), exists(), list(rest(BID, BLOCKER))],
      ['GET', 'POST', 'GET'],
    ],
    [
      'removeBlockedBy',
      (c) => c.removeBlockedBy(7, BLOCKER),
      () => [lookup(), removed()],
      ['GET', 'DELETE'],
    ],
    [
      'removeBlockedBy with a read back',
      (c) => c.removeBlockedBy(7, BLOCKER),
      () => [lookup(), notFound(), list()],
      ['GET', 'DELETE', 'GET'],
    ],
  ]

  it.each(runs)(
    '%s sends the token as Authorization: Bearer on every request',
    async (_name, run, answers, methods) => {
      const t = setup(...answers())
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
    '%s waits out a rate limit on each request through the fake sleep and the fixed now',
    async (_name, run, answers, methods) => {
      for (let at = 0; at < methods.length; at++) {
        const given = answers()
        given.splice(at, 0, limited())
        const t = setup(...given)
        await run(t.client)
        expect(t.waits()).toEqual([11000])
        expect(t.lines()).toHaveLength(1)
        const want = [...methods]
        want.splice(at, 0, methods[at])
        expect(t.sent().map((s) => s.method)).toEqual(want)
      }
    },
  )

  it('sends the login in no URL, header or body', async () => {
    const login = 'test-bot-probe'
    const t = makeSetup('o/r', login, [
      list(rest(BID, BLOCKER)),
      lookup(),
      exists(),
      list(rest(BID, BLOCKER)),
      lookup(),
      notFound(),
      list(),
    ])
    await t.client.listBlockedBy(7)
    await t.client.addBlockedBy(7, BLOCKER)
    await t.client.removeBlockedBy(7, BLOCKER)
    const sent = t.sent()
    expect(sent.map((s) => s.method)).toEqual(['GET', 'GET', 'POST', 'GET', 'GET', 'DELETE', 'GET'])
    for (const s of sent) {
      expect(s.url).not.toContain(login)
      expect(JSON.stringify(s.headers)).not.toContain(login)
      expect(s.body ?? '').not.toContain(login)
    }
  })

  it('names Test-Org/repo.x in the path of each call', async () => {
    const t = makeSetup('Test-Org/repo.x', undefined, [
      list(),
      lookup(),
      added(),
      lookup(),
      removed(),
    ])
    await t.client.listBlockedBy(7)
    await t.client.addBlockedBy(7, BLOCKER)
    await t.client.removeBlockedBy(7, BLOCKER)
    for (const s of t.sent()) expect(s.path.startsWith('/repos/Test-Org/repo.x/issues/')).toBe(true)
  })

  it('no call throws before it gives its promise, also when fetch fails', async () => {
    const t = setup(new Error(PROBE))
    const err = await rejectionOf(() => t.client.listBlockedBy(7))
    expect(err).toBeInstanceOf(GitHubApiError)
    for (const call of ['addBlockedBy', 'removeBlockedBy'] as const) {
      const u = setup(notFound())
      expect(await rejectionOf(() => u.client[call](7, BLOCKER))).toBeInstanceOf(GitHubApiError)
    }
    const v = setup(lookup(), added())
    expect(await resultOf(() => v.client.addBlockedBy(7, BLOCKER))).toBeUndefined()
  })

  it('the client from createClient has the 3 blocked-by calls as functions', () => {
    const client = createClient({ repo: 'o/r' })
    for (const call of ['listBlockedBy', 'addBlockedBy', 'removeBlockedBy'] as const) {
      expect(typeof client[call]).toBe('function')
    }
  })

  it('the core barrel exports no blocked-by function of its own', () => {
    const names = Object.keys(core)
    for (const name of ['listBlockedBy', 'addBlockedBy', 'removeBlockedBy']) {
      expect(names).not.toContain(name)
    }
  })

  it('Issue has the type of types.ts, unchanged', () => {
    expectTypeOf<Issue>().toEqualTypeOf<{
      readonly id: number
      readonly number: number
      readonly title: string
      readonly body: string
      readonly state: 'open' | 'closed'
      readonly author: string
      readonly labels: readonly string[]
      readonly milestone: number | null
      readonly total_blocked_by: number | null
    }>()
  })

  it('GitHubClient has the 3 blocked-by calls of the spec', () => {
    expectTypeOf<GitHubClient['listBlockedBy']>().toEqualTypeOf<
      (number: number) => Promise<Issue[]>
    >()
    expectTypeOf<GitHubClient['addBlockedBy']>().toEqualTypeOf<
      (number: number, blocker: number) => Promise<void>
    >()
    expectTypeOf<GitHubClient['removeBlockedBy']>().toEqualTypeOf<
      (number: number, blocker: number) => Promise<void>
    >()
  })

  it('the core barrel gives the 3 calls on GitHubClient', () => {
    expectTypeOf<core.Issue>().toEqualTypeOf<Issue>()
    expectTypeOf<core.GitHubClient['listBlockedBy']>().toEqualTypeOf<
      (number: number) => Promise<core.Issue[]>
    >()
    expectTypeOf<core.GitHubClient['addBlockedBy']>().toEqualTypeOf<
      (number: number, blocker: number) => Promise<void>
    >()
    expectTypeOf<core.GitHubClient['removeBlockedBy']>().toEqualTypeOf<
      (number: number, blocker: number) => Promise<void>
    >()
  })

  it('takes typed calls with await', async () => {
    const t = setup(list(rest(BID, BLOCKER)), lookup(), added(), lookup(), removed())
    const listed: Issue[] = await t.client.listBlockedBy(7)
    const first = listed[0]
    expect(first?.state).toBe('open')
    const add: Promise<void> = t.client.addBlockedBy(7, first?.number ?? BLOCKER)
    await add
    const remove: Promise<void> = t.client.removeBlockedBy(7, BLOCKER)
    await remove
    expect(t.sent().map((s) => s.method)).toEqual(['GET', 'GET', 'POST', 'GET', 'DELETE'])
  })
})

// HL-313: the blocked-by count on Issue and freshBlockers. The cases come from
// .hydraloop/specs/HL-313/spec.md, one describe per acceptance item with proof "test" (1 to 4).

/** The path of issue 7. */
const P7 = `${P}/7`
const FRESH_NUMBER = 'freshBlockers: number must be a whole number of 1 or more'

/** A summary as GitHub sends it, with this total_blocked_by and this many open blockers. */
function summary(total: unknown, open = 0): Record<string, unknown> {
  return { blocked_by: open, blocking: 0, total_blocked_by: total, total_blocking: 0 }
}

/** A REST issue with this id and number and this summary value. */
function withSummary(id: number, number: number, value: unknown): Record<string, unknown> {
  return rest(id, number, { issue_dependencies_summary: value })
}

/** A REST issue with this id and number and no summary key. */
function noSummary(id: number, number: number): Record<string, unknown> {
  const item = rest(id, number)
  delete item.issue_dependencies_summary
  return item
}

/** An answer with this raw body text. */
function text(status: number, body: string): Answer {
  return () =>
    new Response(body, { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
}

/** Summaries that do not fit: each must give the issue misfit error. */
const BAD_SUMMARIES: [string, unknown][] = [
  ['a string', PROBE],
  ['a number', 3],
  ['true', true],
  ['an array', [summary(1)]],
  ['an empty array', []],
  [
    'an object without total_blocked_by',
    { blocked_by: 0, blocking: 0, total_blocking: 0, probe: PROBE },
  ],
  ['an empty object', {}],
  ['total_blocked_by null', summary(null)],
  ['total_blocked_by -1', summary(-1)],
  ['total_blocked_by 1.5', summary(1.5)],
  ["total_blocked_by '1'", summary('1')],
  ['total_blocked_by the probe', summary(PROBE)],
  ['total_blocked_by 2**53', summary(2 ** 53)],
  ['total_blocked_by an object', summary({ count: 1 })],
]

/** The fake fetch answer for getIssue(7) with this summary value. */
function issue7(value: unknown): Answer {
  return json(200, withSummary(1007, 7, value))
}

/** freshBlockers on a client, past the types: it takes anything. */
function fresh(client: GitHubClient, ...args: unknown[]): unknown {
  const call = (client as unknown as Record<string, (...a: unknown[]) => unknown>).freshBlockers
  return call.apply(client, args)
}

describe('HL-313 item 1: total_blocked_by is read from the issue summary', () => {
  it('reads 0 through getIssue', async () => {
    const t = setup(issue7(summary(0)))
    const got = await t.client.getIssue(7)
    expectIssue(got, issue(1007, 7, { total_blocked_by: 0 }))
    expect(got.total_blocked_by).toBe(0)
  })

  it('reads a count as a number, not the open count blocked_by', async () => {
    const t = setup(issue7(summary(3, 1)))
    const got = await t.client.getIssue(7)
    expectIssue(got, issue(1007, 7, { total_blocked_by: 3 }))
    expect(typeof got.total_blocked_by).toBe('number')
  })

  it('counts closed blockers: blocked_by 0 with total_blocked_by 2 gives 2', async () => {
    const t = setup(issue7(summary(2, 0)))
    expect((await t.client.getIssue(7)).total_blocked_by).toBe(2)
  })

  it('reads the largest safe count', async () => {
    const t = setup(issue7(summary(2 ** 53 - 1)))
    expect((await t.client.getIssue(7)).total_blocked_by).toBe(2 ** 53 - 1)
  })

  it('ignores the other keys of the summary', async () => {
    const t = setup(issue7({ total_blocked_by: 4, blocked_by: PROBE, extra: [PROBE] }))
    expectIssue(await t.client.getIssue(7), issue(1007, 7, { total_blocked_by: 4 }))
  })

  it('gives null when the answer has no summary key, as for a PR', async () => {
    const t = setup(json(200, noSummary(1007, 7)))
    const got = await t.client.getIssue(7)
    expectIssue(got, issue(1007, 7, { total_blocked_by: null }))
    expect(got.total_blocked_by).toBeNull()
  })

  it('gives null when the summary is null', async () => {
    const t = setup(issue7(null))
    expectIssue(await t.client.getIssue(7), issue(1007, 7, { total_blocked_by: null }))
  })

  it.each(BAD_SUMMARIES)(
    'getIssue gives the misfit error for a summary that is %s',
    async (_n, v) => {
      const t = setup(issue7(v))
      expectMisfit(await rejectionOf(() => t.client.getIssue(7)), {
        status: 200,
        method: 'GET',
        path: P7,
      })
      expect(t.fetch).toHaveBeenCalledTimes(1)
    },
  )

  it('gives the misfit error when total_blocked_by sits only on the prototype', async () => {
    const raw = JSON.stringify(withSummary(1007, 7, '@@mark@@')).replace(
      '"@@mark@@"',
      '{"__proto__":{"total_blocked_by":1}}',
    )
    const t = setup(text(200, raw))
    expectMisfit(await rejectionOf(() => t.client.getIssue(7)), {
      status: 200,
      method: 'GET',
      path: P7,
    })
  })

  it('reads the count of each listIssues item: 0, a number, closed counted, none', async () => {
    const t = setup(
      list(
        withSummary(1001, 1, summary(0)),
        withSummary(1002, 2, summary(5, 2)),
        withSummary(1003, 3, summary(1, 0)),
        noSummary(1004, 4),
        withSummary(1005, 5, null),
      ),
    )
    const got = await t.client.listIssues()
    expect(got.map((i) => i.total_blocked_by)).toEqual([0, 5, 1, null, null])
    expectIssue(got[1], issue(1002, 2, { total_blocked_by: 5 }))
    for (const item of got) expect(Object.keys(item)).toEqual(ISSUE_KEYS)
  })

  it.each(BAD_SUMMARIES)(
    'listIssues gives the misfit error for an item whose summary is %s',
    async (_n, v) => {
      const t = setup(list(withSummary(1001, 1, summary(0)), withSummary(1002, 2, v)))
      expectMisfit(await rejectionOf(() => t.client.listIssues()), {
        status: 200,
        method: 'GET',
        path: P,
      })
    },
  )

  it('reads the count of each listBlockedBy item: 0, a number, closed counted, none', async () => {
    const t = setup(
      list(
        withSummary(3001, 30, summary(0)),
        withSummary(3002, 31, summary(2, 1)),
        rest(3003, 32, { state: 'closed', issue_dependencies_summary: summary(3, 0) }),
        noSummary(3004, 33),
        withSummary(3005, 34, null),
      ),
    )
    const got = await t.client.listBlockedBy(7)
    expect(got.map((i) => i.total_blocked_by)).toEqual([0, 2, 3, null, null])
    expectIssue(got[2], issue(3003, 32, { state: 'closed', total_blocked_by: 3 }))
  })

  it.each(BAD_SUMMARIES)(
    'listBlockedBy gives the misfit error for an item whose summary is %s',
    async (_n, v) => {
      const t = setup(list(withSummary(3001, 30, summary(0)), withSummary(3002, 31, v)))
      expectMisfit(await rejectionOf(() => t.client.listBlockedBy(7)), {
        status: 200,
        method: 'GET',
        path: B7,
      })
    },
  )
})

describe('HL-313 item 2: freshBlockers', () => {
  it('sends one GET of the blocked-by path with only per_page=100 and gives the open blockers', async () => {
    const t = setup(list(rest(BID, BLOCKER)))
    const got = (await resultOf(() => fresh(t.client, 7))) as Issue[]
    expect(got).toHaveLength(1)
    expectIssue(got[0], issue(BID, BLOCKER))
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'GET',
      origin: ORIGIN,
      path: B7,
      params: { per_page: '100' },
      paramCount: 1,
      body: undefined,
    })
    expect(sent[0]?.headers.authorization).toBe(`Bearer ${TOKEN}`)
  })

  it('sends the GET on every call: two calls, two GETs', async () => {
    const t = setup(list(rest(BID, BLOCKER)), list(rest(BID, BLOCKER)))
    await fresh(t.client, 7)
    await fresh(t.client, 7)
    expect(t.calls()).toEqual([
      ['GET', B7],
      ['GET', B7],
    ])
  })

  it('sends the GET even when the issue count is 0, and finds a blocker the count missed', async () => {
    const t = setup(issue7(summary(0)), list(rest(BID, BLOCKER)), list(rest(BID, BLOCKER)))
    const seven = await t.client.getIssue(7)
    expect(seven.total_blocked_by).toBe(0)
    const first = (await fresh(t.client, 7)) as Issue[]
    const second = (await fresh(t.client, 7)) as Issue[]
    expect(numbers(first)).toEqual([BLOCKER])
    expect(numbers(second)).toEqual([BLOCKER])
    expect(t.calls()).toEqual([
      ['GET', P7],
      ['GET', B7],
      ['GET', B7],
    ])
  })

  it('sends only the blocked-by GET: no read of the issue itself', async () => {
    const t = setup(list())
    await fresh(t.client, 7)
    expect(t.calls()).toEqual([['GET', B7]])
  })

  it('reads every page through the Link next', async () => {
    const page2 = `${ORIGIN}${B7}?per_page=100&page=2`
    const t = setup(
      json(200, [rest(3001, 30), rest(3002, 5, { state: 'closed' })], {
        link: `<${page2}>; rel="next", <${page2}>; rel="last"`,
      }),
      json(200, [rest(3003, 18)]),
    )
    const got = (await fresh(t.client, 7)) as Issue[]
    expect(numbers(got)).toEqual([30, 18])
    expectIssue(got[1], issue(3003, 18))
    expect(t.calls()).toEqual([
      ['GET', B7],
      ['GET', B7],
    ])
    expect(t.sent()[1]?.url).toBe(page2)
  })

  it("gives only the open blockers, in GitHub's order", async () => {
    const t = setup(
      list(
        rest(50, 9, { state: 'closed', state_reason: 'completed' }),
        rest(10, 40),
        rest(90, 2, { state: 'closed', state_reason: 'not_planned' }),
        rest(20, 1),
        rest(30, 25),
      ),
    )
    const got = (await fresh(t.client, 7)) as Issue[]
    expect(numbers(got)).toEqual([40, 1, 25])
    expect(got.map((i) => i.id)).toEqual([10, 20, 30])
    for (const item of got) expect(item.state).toBe('open')
    expectIssue(got[0], issue(10, 40))
  })

  it('does not read the count: an open blocker is given whatever the summaries say', async () => {
    const t = setup(list(withSummary(3001, 30, summary(0)), noSummary(3002, 31)))
    const got = (await fresh(t.client, 7)) as Issue[]
    expect(numbers(got)).toEqual([30, 31])
    expectIssue(got[1], issue(3002, 31, { total_blocked_by: null }))
  })

  it('keeps a blocker from another repo as GitHub gives it', async () => {
    const other = rest(777001, 3, {
      url: 'https://api.github.com/repos/test-other/x/issues/3',
      repository_url: 'https://api.github.com/repos/test-other/x',
      html_url: 'https://github.com/test-other/x/issues/3',
    })
    const t = setup(list(rest(3001, 30, { state: 'closed' }), other))
    const got = (await fresh(t.client, 7)) as Issue[]
    expect(got).toHaveLength(1)
    expectIssue(got[0], issue(777001, 3))
  })

  it('gives [] when every blocker is closed', async () => {
    const t = setup(list(rest(3001, 30, { state: 'closed' }), rest(3002, 31, { state: 'closed' })))
    const got = await fresh(t.client, 7)
    expect(got).toEqual([])
    expectPlainArray(got)
  })

  it('gives [] for an empty list, a new plain array each call', async () => {
    const t = setup(list(), list())
    const a = await fresh(t.client, 7)
    const b = await fresh(t.client, 7)
    expect(a).toEqual([])
    expectPlainArray(a)
    expect(a).not.toBe(b)
  })

  it('passes a 404 through as the request error it is', async () => {
    const t = setup(notFound())
    expectApiError(
      await rejectionOf(() => fresh(t.client, 7)),
      `GitHub answered 404 to GET ${B7_PAGE}: Not Found.`,
      { status: 404, method: 'GET', path: B7_PAGE },
      1,
    )
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('passes a 403 through as the request error it is', async () => {
    const t = setup(json(403, { message: 'Resource not accessible by integration' }))
    expectApiError(
      await rejectionOf(() => fresh(t.client, 7)),
      `GitHub answered 403 to GET ${B7_PAGE}: Resource not accessible by integration.`,
      { status: 403, method: 'GET', path: B7_PAGE },
      1,
    )
  })

  it('passes a misfit item through, also a closed one', async () => {
    const t = setup(list(rest(3001, 30), rest(3002, 31, { state: 'closed', id: PROBE })))
    expectMisfit(await rejectionOf(() => fresh(t.client, 7)), {
      status: 200,
      method: 'GET',
      path: B7,
    })
  })

  it('sends the GET again after a 502, as a read', async () => {
    const t = setup(empty(502), list(rest(BID, BLOCKER)))
    expect(numbers((await fresh(t.client, 7)) as Issue[])).toEqual([BLOCKER])
    expect(t.waits()).toEqual([2000])
  })

  const SPEC_BAD: [string, (traps: string[]) => unknown][] = [["'1'", () => '1'], ...BAD_NUMBERS]

  it.each(SPEC_BAD)('refuses number %s before the token is read', async (_name, make) => {
    const traps: string[] = []
    const t = setup(list())
    expectTypeError(await rejectionOf(() => fresh(t.client, make(traps))), FRESH_NUMBER)
    expectNothingSent(t)
    expect(traps).toEqual([])
  })

  it('refuses a call with no arguments', async () => {
    const t = setup(list())
    expectTypeError(await rejectionOf(() => fresh(t.client)), FRESH_NUMBER)
    expectNothingSent(t)
  })
})

describe('HL-313 item 3: the fake carries the count and has freshBlockers', () => {
  /** Issues 1, 2, 3 and 5, PR 4; 3 is blocked by 1, 2 and PR 4; 5 by 3; 1 is closed. */
  function world(): FakeGitHub {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a', state: 'closed' })
    fake.seedIssue({ title: 'HL-2 b' })
    fake.seedIssue({ title: 'HL-3 c' })
    fake.seedPullRequest({ title: 'HL-3 c', head: 'hl/3-c' })
    fake.seedIssue({ title: 'HL-5 e' })
    fake.seedBlockedBy(3, 1)
    fake.seedBlockedBy(3, 2)
    fake.seedBlockedBy(3, 4)
    fake.seedBlockedBy(5, 3)
    return fake
  }

  it('an issue carries its link count, open or closed, as blockedBySummary has it', async () => {
    const fake = world()
    for (const n of [1, 2, 3, 5]) {
      const got = await fake.getIssue(n)
      expect(got.total_blocked_by).toBe(fake.blockedBySummary(n).total_blocked_by)
    }
    expect((await fake.getIssue(3)).total_blocked_by).toBe(3)
    expect((await fake.getIssue(5)).total_blocked_by).toBe(1)
    expect((await fake.getIssue(2)).total_blocked_by).toBe(0)
  })

  it('a closed blocker still counts', async () => {
    const fake = world()
    await fake.closeIssue(2)
    expect(fake.blockedBySummary(3)).toEqual({ blocked_by: 0, total_blocked_by: 3 })
    expect((await fake.getIssue(3)).total_blocked_by).toBe(3)
  })

  it('a PR item gives null, also as a blocker', async () => {
    const fake = world()
    expect((await fake.getIssue(4)).total_blocked_by).toBeNull()
    const blockers = await fake.listBlockedBy(3)
    expect(blockers.map((b) => [b.number, b.total_blocked_by])).toEqual([
      [1, 0],
      [2, 0],
      [4, null],
    ])
  })

  it('every call that gives an Issue carries the field', async () => {
    const fake = world()
    expect(fake.seedIssue({ title: 'HL-6 f' }).total_blocked_by).toBe(0)
    const listed = await fake.listIssues({ state: 'all' })
    expect(listed.map((i) => [i.number, i.total_blocked_by])).toEqual([
      [6, 0],
      [5, 1],
      [3, 3],
      [2, 0],
      [1, 0],
    ])
    expect((await fake.createIssue({ title: 'HL-7 g', body: '' })).total_blocked_by).toBe(0)
    expect((await fake.updateIssue(3, { labels: ['bug'] })).total_blocked_by).toBe(3)
    expect((await fake.closeIssue(5)).total_blocked_by).toBe(1)
    for (const item of [...listed, ...(await fake.listBlockedBy(3))]) {
      expect(Object.keys(item)).toEqual(ISSUE_KEYS)
      expect(Object.isFrozen(item)).toBe(true)
    }
  })

  it('the count follows addBlockedBy and removeBlockedBy', async () => {
    const fake = world()
    await fake.addBlockedBy(2, 5)
    expect((await fake.getIssue(2)).total_blocked_by).toBe(1)
    await fake.removeBlockedBy(3, 1)
    expect((await fake.getIssue(3)).total_blocked_by).toBe(2)
    expect((await fake.getIssue(3)).total_blocked_by).toBe(
      fake.blockedBySummary(3).total_blocked_by,
    )
  })

  it('freshBlockers gives the open blockers in link order, as Issues', async () => {
    const fake = world()
    const got = (await resultOf(() => fake.freshBlockers(3))) as Issue[]
    expect(numbers(got)).toEqual([2, 4])
    const all = await fake.listBlockedBy(3)
    expect(got).toEqual(all.filter((b) => b.state === 'open'))
    for (const item of got) expect(Object.keys(item)).toEqual(ISSUE_KEYS)
  })

  it('freshBlockers drops a blocker once it closes, and gives [] when none is open', async () => {
    const fake = world()
    await fake.closeIssue(2)
    expect(numbers(await fake.freshBlockers(3))).toEqual([4])
    expect(await fake.freshBlockers(2)).toEqual([])
    await fake.closeIssue(3)
    expect(await fake.freshBlockers(5)).toEqual([])
  })

  it('freshBlockers logs no write', async () => {
    const fake = world()
    await fake.freshBlockers(3)
    await fake.freshBlockers(99).catch(() => undefined)
    expectTypeError(await rejectionOf(() => fresh(fake, 0)), FRESH_NUMBER)
    expect(fake.writes).toEqual([])
  })

  it('freshBlockers on a missing issue rejects as listBlockedBy does', async () => {
    const fake = world()
    const want = await rejectionOf(() => fake.listBlockedBy(99))
    const got = await rejectionOf(() => fake.freshBlockers(99))
    expect(got).toBeInstanceOf(GitHubApiError)
    const w = want as GitHubApiError
    const g = got as GitHubApiError
    expect([g.message, g.status, g.method, g.path, g.tries]).toEqual([
      w.message,
      w.status,
      w.method,
      w.path,
      w.tries,
    ])
  })

  const FAKE_BAD: [string, unknown][] = [
    ['0', 0],
    ['-1', -1],
    ['1.5', 1.5],
    ["'1'", '1'],
    ['NaN', NaN],
    ['undefined', undefined],
  ]

  it.each(FAKE_BAD)(
    'freshBlockers refuses number %s with the real TypeError',
    async (_name, bad) => {
      const fake = world()
      expectTypeError(await rejectionOf(() => fresh(fake, bad)), FRESH_NUMBER)
      expect(fake.writes).toEqual([])
    },
  )
})

describe('HL-313 item 4: the types', () => {
  it('Issue has exactly 9 keys, total_blocked_by number | null', () => {
    expectTypeOf<keyof Issue>().toEqualTypeOf<
      | 'id'
      | 'number'
      | 'title'
      | 'body'
      | 'state'
      | 'author'
      | 'labels'
      | 'milestone'
      | 'total_blocked_by'
    >()
    expectTypeOf<Issue['total_blocked_by']>().toEqualTypeOf<number | null>()
    expectTypeOf<core.Issue['total_blocked_by']>().toEqualTypeOf<number | null>()
  })

  it('GitHubClient has freshBlockers(number): Promise<Issue[]>', () => {
    expectTypeOf<GitHubClient['freshBlockers']>().toEqualTypeOf<
      (number: number) => Promise<Issue[]>
    >()
    expectTypeOf<core.GitHubClient['freshBlockers']>().toEqualTypeOf<
      (number: number) => Promise<core.Issue[]>
    >()
    expectTypeOf<FakeGitHub['freshBlockers']>().toEqualTypeOf<
      (number: number) => Promise<Issue[]>
    >()
  })

  it('the client from createClient has freshBlockers as a function', () => {
    const client = createClient({ repo: 'o/r' })
    expect(typeof client.freshBlockers).toBe('function')
    expect(Object.keys(core)).not.toContain('freshBlockers')
  })

  it('takes a typed call with await', async () => {
    const t = setup(list(rest(BID, BLOCKER)))
    const got: Issue[] = await t.client.freshBlockers(7)
    const count: number | null = got[0]?.total_blocked_by ?? null
    expect(count).toBe(0)
  })
})
