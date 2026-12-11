// Acceptance tests for HL-310 items 1 to 5: the three comment calls of the real GitHub client.
// The cases come from .hydraloop/specs/HL-310/spec.md.
//
// No test calls GitHub, the network or a real gh, and no test waits for real time. Each client
// gets a fake fetch that gives a fresh Response per answer, a fake sleep that records its waits,
// a fixed now and a made-up token. The global fetch is a spy and getToken is wrapped in a spy, so
// a call that falls back to a default shows.
//
// The type checks of item 5 run in `npm run typecheck`, not in vitest.
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import type * as core from '../../../src/core/index.js'
import { HydraError } from '../../../src/core/errors.js'
import { createClient } from '../../../src/core/github/client.js'
import type {
  ClientOptions,
  GitHubClient,
  UpdateCommentOptions,
} from '../../../src/core/github/client.js'
import { GitHubApiError } from '../../../src/core/github/request.js'
import type { Fetch, Sleep } from '../../../src/core/github/request.js'
import type { Comment } from '../../../src/core/github/types.js'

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
/** The comments path of issue or PR 7. */
const C7 = `${P}/7/comments`
/** The comment id the update tests use. */
const ID = 4001
/** The path of comment 4001: no issue number. */
const CP = `${P}/comments/${ID}`

/** The line a write's error ends with when a try got a 5xx or a network error. */
const MAY = ' The change may have gone through; check before you try again.'

const LIST_NUMBER = 'listComments: number must be a whole number of 1 or more'
const CREATE_NUMBER = 'createComment: number must be a whole number of 1 or more'
const CREATE_BODY = 'createComment: body must be text that is not blank'
const UPDATE_ID = 'updateComment: id must be a whole number of 1 or more'
const UPDATE_BODY = 'updateComment: body must be text that is not blank'
const UPDATE_OPTIONS = 'updateComment: options must be an object'
const UPDATE_FORCE = 'updateComment: options.force must be true or false'

/** The guard's message when the client has no login. */
function noLoginMessage(id: number | string): string {
  return `updateComment: HydraLoop does not know its own login, so it does not change comment ${id}.`
}

/** The guard's message when another user wrote the comment. */
function otherAuthorMessage(id: number | string): string {
  return `updateComment: comment ${id} was written by another user, and HydraLoop never edits text it did not write.`
}

/** The 5 keys of Comment, in type order. */
const COMMENT_KEYS = ['id', 'author', 'body', 'created_at', 'updated_at']

/** A REST issue comment as GitHub sends it, with many keys the client leaves out. */
const REST_COMMENT: Readonly<Record<string, unknown>> = Object.freeze({
  url: `https://api.github.com/repos/o/r/issues/comments/${ID}`,
  html_url: `https://github.com/o/r/issues/7#issuecomment-${ID}`,
  issue_url: 'https://api.github.com/repos/o/r/issues/7',
  body: '<!-- hl:build -->\nBuild done.',
  id: ID,
  node_id: 'IC_test_node_4001',
  user: { login: 'test-bot', id: 1, type: 'Bot', site_admin: false },
  created_at: '2026-12-11T10:00:00Z',
  updated_at: '2026-12-11T10:05:00Z',
  author_association: 'OWNER',
  reactions: { total_count: 0, '+1': 0 },
  performed_via_github_app: null,
})

/** The Comment the client gives for REST_COMMENT. */
const COMMENT: Comment = {
  id: ID,
  author: 'test-bot',
  body: '<!-- hl:build -->\nBuild done.',
  created_at: '2026-12-11T10:00:00Z',
  updated_at: '2026-12-11T10:05:00Z',
}

/** REST_COMMENT with these fields set. */
function restComment(fields: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...REST_COMMENT, ...fields }
}

/** REST_COMMENT with these keys taken out. */
function restWithout(...keys: string[]): Record<string, unknown> {
  const copy = restComment()
  for (const key of keys) delete copy[key]
  return copy
}

/** COMMENT with these fields set. */
function comment(fields: Partial<Comment> = {}): Comment {
  return { ...COMMENT, ...fields }
}

/** A list item with this id and created_at; the other fields follow from the id. */
function restAt(id: number, createdAt: string): Record<string, unknown> {
  return restComment({ id, created_at: createdAt, body: `comment ${id}` })
}

/** The ids of a list, in order. */
function ids(list: readonly Comment[]): number[] {
  return list.map((c) => c.id)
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
  return {
    client: createClient({ repo }, options),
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

/** The fakes and a client for o/r with no login. */
function setup(...answers: Answer[]): Setup {
  return makeSetup('o/r', undefined, answers)
}

/** The fakes and a client for o/r with this login. */
function setupAs(login: string, ...answers: Answer[]): Setup {
  return makeSetup('o/r', login, answers)
}

type CallName = 'listComments' | 'createComment' | 'updateComment'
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
  const msg = (err as Error).message
  expect(msg).toBe(message)
  expect(msg.toLowerCase()).not.toContain(PROBE)
}

/** A HydraError USAGE, exit 23, not a GitHubApiError, with exactly this message. */
function expectUsage(err: unknown, message: string): void {
  expect(err).toBeInstanceOf(HydraError)
  expect(err).not.toBeInstanceOf(GitHubApiError)
  const error = err as HydraError
  expect(error.code).toBe('USAGE')
  expect(error.exitCode).toBe(23)
  expect(error.message).toBe(message)
  expect(error.message.toLowerCase()).not.toContain(PROBE)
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

/** The comment misfit: fixed message, the place, tries 0, no marker, no cause. */
function expectMisfit(err: unknown, place: Place): void {
  expectApiError(
    err,
    `GitHub sent a comment HydraLoop cannot read for ${place.method} ${place.path}.`,
    place,
    0,
  )
  expect((err as Error).message.toLowerCase()).not.toContain(PROBE)
  expect((err as Error).cause).toBeUndefined()
}

/** The value is this Comment: exactly the 5 keys in type order, frozen. */
function expectComment(value: unknown, want: Comment): void {
  expect(value).toEqual(want)
  expect(Object.keys(value as object)).toEqual(COMMENT_KEYS)
  expect(Object.isFrozen(value)).toBe(true)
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

/** A Proxy over the target whose getOwnPropertyDescriptor trap throws for every key. */
function descriptorTrapThrows<T extends object>(target: T): T {
  return new Proxy(target, {
    getOwnPropertyDescriptor(): never {
      throw new Error(PROBE)
    },
  })
}

/** A Proxy over the target whose get trap throws for every key. */
function getTrapThrows<T extends object>(target: T): T {
  return new Proxy(target, {
    get(): never {
      throw new Error(PROBE)
    },
  })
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

/** Bad numbers for listComments and createComment, and bad ids for updateComment. */
const BAD_NUMBERS: [string, unknown][] = [
  ['0', 0],
  ['-1', -1],
  ['1.5', 1.5],
  ['NaN', NaN],
  ['Infinity', Infinity],
  ['-Infinity', -Infinity],
  ['2**53', 2 ** 53],
  ["'7'", '7'],
  ['7n', 7n],
  ['null', null],
  ['undefined', undefined],
  ['a Number object', new Number(7)],
  ['an array', [7]],
  ['an object', { number: 7 }],
  ['the probe', PROBE],
]

/** Bodies that are not text that is not blank. */
const BAD_BODIES: [string, unknown][] = [
  ["''", ''],
  ['a space', ' '],
  ['white space', ' \t\n\r'],
  ['a no-break space', '\u00a0'],
  ['a line separator', '\u2028'],
  ['null', null],
  ['undefined', undefined],
  ['a number', 1],
  ['a String object', new String('x')],
  ['an array', ['x']],
  ['an object', { body: 'x' }],
  ['true', true],
]

describe('item 1: listComments', () => {
  it('sends one GET of the comments path with only per_page=100 and gives the mapped comment', async () => {
    const t = setup(json(200, [restComment()]))
    const result = await t.client.listComments(7)
    expect(result).toHaveLength(1)
    expectComment(result[0], COMMENT)
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'GET',
      origin: ORIGIN,
      path: C7,
      params: { per_page: '100' },
      paramCount: 1,
      body: undefined,
    })
  })

  it('reads every page through the Link next and gives the comments of both pages', async () => {
    const page2 = `${ORIGIN}${C7}?per_page=100&page=2`
    const t = setup(
      json(200, [restAt(1, '2026-12-11T10:00:00Z'), restAt(2, '2026-12-11T10:01:00Z')], {
        link: `<${page2}>; rel="next", <${page2}>; rel="last"`,
      }),
      json(200, [restAt(3, '2026-12-11T10:02:00Z')]),
    )
    const result = await t.client.listComments(7)
    expect(ids(result)).toEqual([1, 2, 3])
    for (const item of result) {
      expect(Object.keys(item)).toEqual(COMMENT_KEYS)
      expect(Object.isFrozen(item)).toBe(true)
    }
    expectComment(
      result[2],
      comment({ id: 3, body: 'comment 3', created_at: '2026-12-11T10:02:00Z' }),
    )
    const sent = t.sent()
    expect(sent.map((s) => [s.method, s.path])).toEqual([
      ['GET', C7],
      ['GET', C7],
    ])
    expect(sent[0]?.params).toEqual({ per_page: '100' })
    expect(sent[0]?.paramCount).toBe(1)
    expect(sent[1]?.url).toBe(page2)
  })

  it('sorts the comments of two pages by created_at, oldest first', async () => {
    const page2 = `${ORIGIN}${C7}?per_page=100&page=2`
    const t = setup(
      json(200, [restAt(10, '2026-12-11T12:00:00Z'), restAt(11, '2026-12-11T09:00:00Z')], {
        link: `<${page2}>; rel="next"`,
      }),
      json(200, [restAt(12, '2026-12-11T08:00:00Z'), restAt(13, '2026-12-11T11:00:00Z')]),
    )
    expect(ids(await t.client.listComments(7))).toEqual([12, 11, 13, 10])
  })

  it('sorts comments GitHub gave out of order, oldest first', async () => {
    const t = setup(
      json(200, [
        restAt(3, '2026-12-11T10:03:00Z'),
        restAt(1, '2026-12-11T10:01:00Z'),
        restAt(4, '2026-12-12T00:00:00Z'),
        restAt(2, '2026-12-11T10:02:00Z'),
        restAt(5, '2025-01-01T00:00:00Z'),
      ]),
    )
    expect(ids(await t.client.listComments(7))).toEqual([5, 1, 2, 3, 4])
  })

  it('sorts by created_at, not by id or updated_at', async () => {
    const t = setup(
      json(200, [
        restComment({
          id: 1,
          created_at: '2026-12-11T10:02:00Z',
          updated_at: '2026-12-11T10:02:00Z',
        }),
        restComment({
          id: 2,
          created_at: '2026-12-11T10:01:00Z',
          updated_at: '2026-12-11T12:00:00Z',
        }),
        restComment({
          id: 3,
          created_at: '2026-12-11T10:00:00Z',
          updated_at: '2026-12-11T13:00:00Z',
        }),
      ]),
    )
    expect(ids(await t.client.listComments(7))).toEqual([3, 2, 1])
  })

  it('compares times in ms, not as text, and keeps each created_at text as it is', async () => {
    const t = setup(
      json(200, [
        restAt(1, '2026-12-11T10:00:00.000Z'),
        restAt(2, '2026-12-11T09:00:00Z'),
        restAt(3, '2026-12-11T10:00:00Z'),
        restAt(4, '2026-12-11T11:00:00+01:00'),
        restAt(5, '2026-12-11T09:30:00-01:00'),
        restAt(6, '2026-12-11T10:00:00.001Z'),
      ]),
    )
    const result = await t.client.listComments(7)
    expect(ids(result)).toEqual([2, 1, 3, 4, 6, 5])
    expect(result.map((c) => c.created_at)).toEqual([
      '2026-12-11T09:00:00Z',
      '2026-12-11T10:00:00.000Z',
      '2026-12-11T10:00:00Z',
      '2026-12-11T11:00:00+01:00',
      '2026-12-11T10:00:00.001Z',
      '2026-12-11T09:30:00-01:00',
    ])
  })

  it.each([
    ['Z first', [1, 2], ['2026-12-11T10:00:00Z', '2026-12-11T10:00:00.000Z']],
    ['.000Z first', [2, 1], ['2026-12-11T10:00:00.000Z', '2026-12-11T10:00:00Z']],
    ['an offset first', [3, 1], ['2026-12-11T11:00:00+01:00', '2026-12-11T10:00:00Z']],
  ])(
    'keeps GitHub order for two times equal in ms that differ as text (%s)',
    async (_name, given, times) => {
      const t = setup(
        json(
          200,
          given.map((id, i) => restAt(id, times[i])),
        ),
      )
      const result = await t.client.listComments(7)
      expect(ids(result)).toEqual(given)
      expect(result.map((c) => c.created_at)).toEqual(times)
    },
  )

  it('keeps GitHub order for equal times, across pages too', async () => {
    const page2 = `${ORIGIN}${C7}?per_page=100&page=2`
    const t = setup(
      json(200, [restAt(10, '2026-12-11T10:00:00Z'), restAt(11, '2026-12-11T11:00:00Z')], {
        link: `<${page2}>; rel="next"`,
      }),
      json(200, [restAt(12, '2026-12-11T10:00:00.000Z'), restAt(13, '2026-12-11T09:00:00Z')]),
    )
    expect(ids(await t.client.listComments(7))).toEqual([13, 10, 12, 11])
  })

  it('keeps GitHub order for many equal times mixed with others', async () => {
    const times = ['2026-12-11T10:00:00Z', '2026-12-11T09:00:00Z', '2026-12-11T11:00:00Z']
    const given: [number, string][] = []
    for (let i = 0; i < 40; i++) {
      given.push([1000 - i, times[(i * 7) % 3]])
    }
    const t = setup(
      json(
        200,
        given.map(([id, at]) => restAt(id, at)),
      ),
    )
    const want = [...times]
      .sort((a, b) => Date.parse(a) - Date.parse(b))
      .flatMap((at) => given.filter(([, time]) => time === at).map(([id]) => id))
    expect(ids(await t.client.listComments(7))).toEqual(want)
  })

  it('gives [] for an empty list, a new plain array each call, not frozen', async () => {
    const t = setup(json(200, []), json(200, []))
    const a = await t.client.listComments(7)
    const b = await t.client.listComments(7)
    expect(a).toEqual([])
    expect(Array.isArray(a)).toBe(true)
    expect(Object.getPrototypeOf(a)).toBe(Array.prototype)
    expect(Object.isFrozen(a)).toBe(false)
    expect(a).not.toBe(b)
  })

  it('gives a plain array that is not frozen, of frozen comments', async () => {
    const t = setup(
      json(200, [restAt(2, '2026-12-11T10:01:00Z'), restAt(1, '2026-12-11T10:00:00Z')]),
    )
    const result = await t.client.listComments(7)
    expect(Object.getPrototypeOf(result)).toBe(Array.prototype)
    expect(Object.isFrozen(result)).toBe(false)
    for (const item of result) expect(Object.isFrozen(item)).toBe(true)
    result.push(COMMENT)
    expect(result).toHaveLength(3)
  })

  it('works on a PR number the same way: the issues comments path', async () => {
    const t = setup(json(200, []))
    await t.client.listComments(454)
    expect(t.sent()[0]?.path).toBe(`${P}/454/comments`)
  })

  it('takes the largest safe number and writes it in plain digits', async () => {
    const t = setup(json(200, []))
    await t.client.listComments(2 ** 53 - 1)
    expect(t.sent()[0]?.path).toBe(`${P}/9007199254740991/comments`)
  })

  it('names the repo of client.repo as it is in the path', async () => {
    const t = makeSetup('Test-Org/repo.x', undefined, [json(200, [])])
    await t.client.listComments(7)
    expect(t.sent()[0]?.path).toBe('/repos/Test-Org/repo.x/issues/7/comments')
  })

  it('rejects a 404 with the request error as it is', async () => {
    const t = setup(json(404, { message: 'Not Found' }))
    const err = await rejectionOf(() => t.client.listComments(7))
    expect(err).toBeInstanceOf(GitHubApiError)
    const error = err as GitHubApiError
    expect(error.code).toBe('GITHUB_ERROR')
    expect(error.status).toBe(404)
    expect(error.method).toBe('GET')
    expect(error.tries).toBe(1)
    expect(error.message.startsWith(`GitHub answered 404 to GET ${C7}`)).toBe(true)
    expect(error.message.endsWith(': Not Found.')).toBe(true)
  })

  it('fails the whole call on a misfit item of page 2, with no partial list', async () => {
    const page2 = `${ORIGIN}${C7}?per_page=100&page=2`
    const t = setup(
      json(200, [restComment()], { link: `<${page2}>; rel="next"` }),
      json(200, [restComment({ id: 2 }), restComment({ created_at: PROBE })]),
    )
    expectMisfit(await rejectionOf(() => t.client.listComments(7)), {
      status: 200,
      method: 'GET',
      path: C7,
    })
    expect(t.fetch).toHaveBeenCalledTimes(2)
  })

  it.each(BAD_NUMBERS)('refuses number %s before the token is read', async (_name, n) => {
    const t = setup(json(200, []))
    expectTypeError(await rejectionOf(() => loose(t.client).listComments(n)), LIST_NUMBER)
    expectNothingSent(t)
  })

  it('refuses a call with no arguments', async () => {
    const t = setup(json(200, []))
    expectTypeError(await rejectionOf(() => loose(t.client).listComments()), LIST_NUMBER)
    expectNothingSent(t)
  })
})

describe('item 2: createComment', () => {
  it('sends one POST of the comments path with only the body key and gives the mapped comment', async () => {
    const t = setup(json(201, restComment()))
    const result = await t.client.createComment(7, 'Hello')
    expectComment(result, COMMENT)
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ method: 'POST', origin: ORIGIN, path: C7, paramCount: 0 })
    expect(sent[0]?.body).toBe('{"body":"Hello"}')
    expect(sent[0]?.headers['content-type']).toBe('application/json')
  })

  it.each([
    ['leading and trailing white space', '  Hello \n'],
    ['a marker and lines', '<!-- hl:build -->\nBuild done.\n\n- one\n- two\n'],
    ['non-ASCII text', 'D\u00e9j\u00e0 vu \u212A \u{1F600}'],
    ['one character', 'x'],
  ])('sends the body as given, not trimmed (%s)', async (_name, body) => {
    const t = setup(json(201, restComment()))
    await t.client.createComment(7, body)
    expect(t.sent()[0]?.body).toBe(JSON.stringify({ body }))
  })

  it('works on a PR number the same way: the issues comments path', async () => {
    const t = setup(json(201, restComment()))
    await t.client.createComment(454, 'x')
    expect(t.sent()[0]?.path).toBe(`${P}/454/comments`)
  })

  it('names the repo of client.repo as it is in the path', async () => {
    const t = makeSetup('Test-Org/repo.x', undefined, [json(201, restComment())])
    await t.client.createComment(7, 'x')
    expect(t.sent()[0]?.path).toBe('/repos/Test-Org/repo.x/issues/7/comments')
  })

  it('sends a 502 once and rejects with status 502 and the "may have gone through" ending', async () => {
    const t = setup(empty(502), json(201, restComment()))
    const err = await rejectionOf(() => t.client.createComment(7, 'Hello'))
    expectApiError(
      err,
      `GitHub answered 502 to POST ${C7}.${MAY}`,
      { status: 502, method: 'POST', path: C7 },
      1,
    )
    expect((err as Error).message.endsWith(MAY.trim())).toBe(true)
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('does not retry a network error and says it may have gone through', async () => {
    const t = setup(new Error(PROBE), json(201, restComment()))
    const err = await rejectionOf(() => t.client.createComment(7, 'Hello'))
    expectApiError(
      err,
      `Could not reach GitHub for POST ${C7}.${MAY}`,
      { status: null, method: 'POST', path: C7 },
      1,
    )
    expect((err as Error).message).not.toContain(PROBE)
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('rejects a 422 with the request error as it is, with no "may have gone through"', async () => {
    const t = setup(
      json(422, {
        message: 'Validation Failed',
        errors: [{ resource: 'IssueComment', code: 'missing_field', field: 'body' }],
      }),
    )
    const err = await rejectionOf(() => t.client.createComment(7, 'Hello'))
    expectApiError(
      err,
      `GitHub answered 422 to POST ${C7}: Validation Failed.`,
      { status: 422, method: 'POST', path: C7 },
      1,
    )
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('rejects a 404 with the request error as it is', async () => {
    const t = setup(json(404, { message: 'Not Found' }))
    expectApiError(
      await rejectionOf(() => t.client.createComment(7, 'Hello')),
      `GitHub answered 404 to POST ${C7}: Not Found.`,
      { status: 404, method: 'POST', path: C7 },
      1,
    )
  })

  it.each(BAD_NUMBERS)('refuses number %s before the token is read', async (_name, n) => {
    const t = setup(json(201, restComment()))
    expectTypeError(await rejectionOf(() => loose(t.client).createComment(n, 'x')), CREATE_NUMBER)
    expectNothingSent(t)
  })

  it.each(BAD_BODIES)('refuses body %s before the token is read', async (_name, body) => {
    const t = setup(json(201, restComment()))
    expectTypeError(await rejectionOf(() => loose(t.client).createComment(7, body)), CREATE_BODY)
    expectNothingSent(t)
  })

  it.each([
    ['no arguments', [], CREATE_NUMBER],
    ['no body', [7], CREATE_BODY],
    ['number, then body', [0, ''], CREATE_NUMBER],
    ['the probe as number, then body null', [PROBE, null], CREATE_NUMBER],
    [
      'body an object with an inherited body',
      [7, Object.create({ body: 'x' }) as object],
      CREATE_BODY,
    ],
  ])('checks in order: %s', async (_name, args, message) => {
    const t = setup(json(201, restComment()))
    expectTypeError(await rejectionOf(() => loose(t.client).createComment(...args)), message)
    expectNothingSent(t)
  })
})

describe('item 3: updateComment', () => {
  it('sends one GET, then one PATCH with only the body, of the comment path, when the author folds to the login', async () => {
    const t = setupAs(
      'test-bot',
      json(200, restComment({ user: { login: 'Test-Bot' } })),
      json(200, restComment({ body: 'new', updated_at: '2026-12-11T11:00:00Z' })),
    )
    const result = await t.client.updateComment(ID, 'new')
    expectComment(result, comment({ body: 'new', updated_at: '2026-12-11T11:00:00Z' }))
    const sent = t.sent()
    expect(sent.map((s) => [s.method, s.origin, s.path, s.paramCount])).toEqual([
      ['GET', ORIGIN, CP, 0],
      ['PATCH', ORIGIN, CP, 0],
    ])
    expect(sent[0]?.body).toBeUndefined()
    expect(sent[1]?.body).toBe('{"body":"new"}')
  })

  it('sends the body as given, not trimmed', async () => {
    const t = setupAs('test-bot', json(200, restComment()), json(200, restComment()))
    await t.client.updateComment(ID, '  new\n')
    expect(t.sent()[1]?.body).toBe('{"body":"  new\\n"}')
  })

  it.each([
    ['the same login', 'test-bot', 'test-bot'],
    ['a login in capitals', 'TEST-BOT', 'test-bot'],
    ['an author in capitals', 'test-bot', 'TEST-BOT'],
    ['an author K in capitals', 'test-kot', 'TEST-KOT'],
    ['a bot login', 'test-bot[bot]', 'Test-Bot[bot]'],
  ])('lets the change through for %s', async (_name, login, author) => {
    const t = setupAs(
      login,
      json(200, restComment({ user: { login: author } })),
      json(200, restComment()),
    )
    await t.client.updateComment(ID, 'x')
    expect(t.sent().map((s) => [s.method, s.path])).toEqual([
      ['GET', CP],
      ['PATCH', CP],
    ])
  })

  it.each([
    ['another user', 'test-bot', { login: 'other-user' }],
    ['a longer login', 'test-bot', { login: 'test-bot2' }],
    ['a shorter login', 'test-bot', { login: 'test-bo' }],
    ['the Kelvin sign', 'test-kot', { login: 'test-\u212Aot' }],
    ['the Kelvin sign, login in capitals', 'TEST-KOT', { login: 'test-\u212Aot' }],
    ['a dotted capital I', 'test-i', { login: 'test-\u0130' }],
    ['a non-ASCII capital', 'test-bot', { login: 'test-b\u00d6t' }],
    ["an author of ''", 'test-bot', { login: '' }],
  ])('refuses %s with USAGE after the GET, with no PATCH', async (_name, login, user) => {
    const t = setupAs(login, json(200, restComment({ user })), json(200, restComment()))
    const err = await rejectionOf(() => t.client.updateComment(ID, 'x'))
    expectUsage(err, otherAuthorMessage(ID))
    expect(t.sent().map((s) => [s.method, s.path])).toEqual([['GET', CP]])
  })

  it.each([
    ['user null', restComment({ user: null })],
    ['no user', restWithout('user')],
  ])("refuses an author of '' (%s) with no PATCH", async (_name, answer) => {
    const t = setupAs('test-bot', json(200, answer), json(200, restComment()))
    expectUsage(await rejectionOf(() => t.client.updateComment(ID, 'x')), otherAuthorMessage(ID))
    expect(t.sent().map((s) => s.method)).toEqual(['GET'])
  })

  it('writes the id in the message and the path', async () => {
    const t = setupAs('test-bot', json(200, restComment({ id: 123, user: { login: 'x' } })))
    expectUsage(await rejectionOf(() => t.client.updateComment(123, 'x')), otherAuthorMessage(123))
    expect(t.sent()[0]?.path).toBe(`${P}/comments/123`)
  })

  it.each([
    ['no options', []],
    ['options undefined', [undefined]],
    ['options {}', [{}]],
    ['force false', [{ force: false }]],
    ['force undefined', [{ force: undefined }]],
    ['an inherited force', [Object.create({ force: true }) as object]],
    ['another key only', [{ forced: true }]],
  ])(
    'with no login refuses %s with USAGE, nothing sent, the token not read',
    async (_name, rest) => {
      const t = setup(json(200, restComment()), json(200, restComment()))
      const err = await rejectionOf(() => loose(t.client).updateComment(ID, 'x', ...rest))
      expectUsage(err, noLoginMessage(ID))
      expectNothingSent(t)
    },
  )

  it('with no login writes a large id in plain digits', async () => {
    const t = setup()
    expectUsage(
      await rejectionOf(() => t.client.updateComment(2 ** 53 - 1, 'x')),
      noLoginMessage('9007199254740991'),
    )
    expectNothingSent(t)
  })

  it.each([
    ['with a login and another author', 'test-bot'],
    ['with no login', undefined],
  ])('force: true sends one PATCH and no GET %s', async (_name, login) => {
    const t = makeSetup('o/r', login, [
      json(200, restComment({ user: { login: 'other-user' }, body: 'new' })),
    ])
    const result = await t.client.updateComment(ID, 'new', { force: true })
    expectComment(result, comment({ author: 'other-user', body: 'new' }))
    const sent = t.sent()
    expect(sent.map((s) => [s.method, s.path])).toEqual([['PATCH', CP]])
    expect(sent[0]?.body).toBe('{"body":"new"}')
  })

  it('force: false runs the guard', async () => {
    const t = setupAs('test-bot', json(200, restComment({ user: { login: 'other-user' } })))
    expectUsage(
      await rejectionOf(() => t.client.updateComment(ID, 'x', { force: false })),
      otherAuthorMessage(ID),
    )
    expect(t.sent().map((s) => s.method)).toEqual(['GET'])
  })

  it('does not send an option key: the body holds only body', async () => {
    const t = setup(json(200, restComment()))
    await loose(t.client).updateComment(ID, 'x', { force: true, [PROBE]: PROBE, title: 'T' })
    expect(t.sent()[0]?.body).toBe('{"body":"x"}')
  })

  it('retries a 502 on the PATCH after 2000 ms and sends the same body', async () => {
    const t = setupAs(
      'test-bot',
      json(200, restComment()),
      empty(502),
      json(200, restComment({ body: 'new' })),
    )
    expectComment(await t.client.updateComment(ID, 'new'), comment({ body: 'new' }))
    const sent = t.sent()
    expect(sent.map((s) => [s.method, s.path])).toEqual([
      ['GET', CP],
      ['PATCH', CP],
      ['PATCH', CP],
    ])
    expect(sent[1]?.body).toBe('{"body":"new"}')
    expect(sent[2]?.body).toBe('{"body":"new"}')
    expect(t.waits()).toEqual([2000])
    expect(t.lines()).toHaveLength(1)
  })

  it('retries a 502 on a forced PATCH 4 times, then rejects with tries 5', async () => {
    const t = setup(empty(502), empty(502), empty(502), empty(502), empty(502))
    const err = await rejectionOf(() => t.client.updateComment(ID, 'x', { force: true }))
    expectApiError(
      err,
      `GitHub answered 502 to PATCH ${CP}.${MAY}`,
      { status: 502, method: 'PATCH', path: CP },
      5,
    )
    expect(t.waits()).toEqual([2000, 4000, 8000, 16000])
  })

  it('retries a 503 on the GET of the guard', async () => {
    const t = setupAs('test-bot', empty(503), json(200, restComment()), json(200, restComment()))
    await t.client.updateComment(ID, 'x')
    expect(t.sent().map((s) => s.method)).toEqual(['GET', 'GET', 'PATCH'])
    expect(t.waits()).toEqual([2000])
  })

  it('rejects a 404 on the GET with that error as it is and no PATCH', async () => {
    const t = setupAs('test-bot', json(404, { message: 'Not Found' }), json(200, restComment()))
    expectApiError(
      await rejectionOf(() => t.client.updateComment(ID, 'x')),
      `GitHub answered 404 to GET ${CP}: Not Found.`,
      { status: 404, method: 'GET', path: CP },
      1,
    )
    expect(t.sent().map((s) => s.method)).toEqual(['GET'])
  })

  it('rejects a 404 on the PATCH with that error as it is', async () => {
    const t = setup(json(404, { message: 'Not Found' }))
    expectApiError(
      await rejectionOf(() => t.client.updateComment(ID, 'x', { force: true })),
      `GitHub answered 404 to PATCH ${CP}: Not Found.`,
      { status: 404, method: 'PATCH', path: CP },
      1,
    )
  })

  it('rejects a GET answer it cannot read with the misfit error and no PATCH', async () => {
    const t = setupAs(
      'test-bot',
      json(200, restComment({ created_at: PROBE })),
      json(200, restComment()),
    )
    expectMisfit(await rejectionOf(() => t.client.updateComment(ID, 'x')), {
      status: 200,
      method: 'GET',
      path: CP,
    })
    expect(t.sent().map((s) => s.method)).toEqual(['GET'])
  })

  it('names the repo of client.repo as it is in the path', async () => {
    const t = makeSetup('Test-Org/repo.x', undefined, [json(200, restComment())])
    await t.client.updateComment(ID, 'x', { force: true })
    expect(t.sent()[0]?.path).toBe(`/repos/Test-Org/repo.x/issues/comments/${ID}`)
  })

  const badArgs: [string, unknown[], string][] = [
    ...BAD_NUMBERS.map(([name, id]): [string, unknown[], string] => [
      `id ${name}`,
      [id, 'x'],
      UPDATE_ID,
    ]),
    ...BAD_BODIES.map(([name, body]): [string, unknown[], string] => [
      `body ${name}`,
      [ID, body],
      UPDATE_BODY,
    ]),
    ['no arguments', [], UPDATE_ID],
    ['no body', [ID], UPDATE_BODY],
    ['options null', [ID, 'x', null], UPDATE_OPTIONS],
    ['options an array', [ID, 'x', []], UPDATE_OPTIONS],
    ['options an array with force', [ID, 'x', Object.assign([], { force: true })], UPDATE_OPTIONS],
    ['options the probe', [ID, 'x', PROBE], UPDATE_OPTIONS],
    ['options true', [ID, 'x', true], UPDATE_OPTIONS],
    ['options 1', [ID, 'x', 1], UPDATE_OPTIONS],
    ['options a function', [ID, 'x', () => ({ force: true })], UPDATE_OPTIONS],
    ['options a revoked Proxy', [ID, 'x', revoked({ force: true })], UPDATE_OPTIONS],
    [
      'options a Proxy whose getOwnPropertyDescriptor trap throws',
      [ID, 'x', descriptorTrapThrows({ force: true })],
      UPDATE_FORCE,
    ],
    [
      'options a Proxy whose get trap throws',
      [ID, 'x', getTrapThrows({ force: true })],
      UPDATE_FORCE,
    ],
    ['a force whose getter throws', [ID, 'x', throwingKey('force')], UPDATE_FORCE],
    ["force 'yes'", [ID, 'x', { force: 'yes' }], UPDATE_FORCE],
    ["force 'true'", [ID, 'x', { force: 'true' }], UPDATE_FORCE],
    ['force 1', [ID, 'x', { force: 1 }], UPDATE_FORCE],
    ['force 0', [ID, 'x', { force: 0 }], UPDATE_FORCE],
    ['force null', [ID, 'x', { force: null }], UPDATE_FORCE],
    ['force a Boolean object', [ID, 'x', { force: new Boolean(true) }], UPDATE_FORCE],
    ['force the probe', [ID, 'x', { force: PROBE }], UPDATE_FORCE],
    ['id, then body', [0, ''], UPDATE_ID],
    ['id, then options', [0, 'x', null], UPDATE_ID],
    ['body, then options', [ID, '', null], UPDATE_BODY],
    ['body, then force', [ID, ' ', { force: 'yes' }], UPDATE_BODY],
    ['options, then force', [ID, 'x', Object.assign([], { force: 'yes' })], UPDATE_OPTIONS],
  ]

  it.each(badArgs)(
    'refuses %s with a login, before the token is read',
    async (_name, args, message) => {
      const t = setupAs('test-bot', json(200, restComment()), json(200, restComment()))
      expectTypeError(await rejectionOf(() => loose(t.client).updateComment(...args)), message)
      expectNothingSent(t)
    },
  )

  it.each(badArgs)(
    'refuses %s with no login as a TypeError, before the guard',
    async (_name, args, message) => {
      const t = setup(json(200, restComment()))
      expectTypeError(await rejectionOf(() => loose(t.client).updateComment(...args)), message)
      expectNothingSent(t)
    },
  )
})

describe('item 4: toComment through each call', () => {
  /** A call that maps one answer, and where the misfit error must point. */
  interface Run {
    /** The setup for one answer to map. */
    readonly make: (answer: unknown) => Setup
    readonly call: (c: GitHubClient) => Promise<Comment>
    readonly place: Place
    /** The methods sent when the answer does not fit. */
    readonly methods: string[]
  }

  const runs: [string, Run][] = [
    [
      'listComments',
      {
        make: (answer) => setup(json(200, [restComment({ id: 1 }), answer])),
        call: async (c) => {
          const list = await c.listComments(7)
          return list[list.length - 1]
        },
        place: { status: 200, method: 'GET', path: C7 },
        methods: ['GET'],
      },
    ],
    [
      'createComment',
      {
        make: (answer) => setup(json(201, answer)),
        call: (c) => c.createComment(7, 'x'),
        place: { status: 201, method: 'POST', path: C7 },
        methods: ['POST'],
      },
    ],
    [
      'updateComment, the GET of the guard',
      {
        make: (answer) => setupAs('test-bot', json(200, answer), json(200, restComment())),
        call: (c) => c.updateComment(ID, 'x'),
        place: { status: 200, method: 'GET', path: CP },
        methods: ['GET'],
      },
    ],
    [
      'updateComment, the PATCH after the guard',
      {
        make: (answer) => setupAs('test-bot', json(200, restComment()), json(200, answer)),
        call: (c) => c.updateComment(ID, 'x'),
        place: { status: 200, method: 'PATCH', path: CP },
        methods: ['GET', 'PATCH'],
      },
    ],
    [
      'updateComment, a forced PATCH',
      {
        make: (answer) => setup(json(200, answer)),
        call: (c) => c.updateComment(ID, 'x', { force: true }),
        place: { status: 200, method: 'PATCH', path: CP },
        methods: ['PATCH'],
      },
    ],
  ]

  /** The runs whose answer is the result, so a good mapping shows. The guard's GET is not. */
  const resultRuns = runs.filter(([name]) => name !== 'updateComment, the GET of the guard')

  const good: [string, unknown, Comment][] = [
    ['the full answer', restComment(), COMMENT],
    ['user null', restComment({ user: null }), comment({ author: '' })],
    ['no user', restWithout('user'), comment({ author: '' })],
    ['body null', restComment({ body: null }), comment({ body: '' })],
    ['no body', restWithout('body'), comment({ body: '' })],
    ["body ''", restComment({ body: '' }), comment({ body: '' })],
    [
      'a login with capitals, kept as it is',
      restComment({ user: { login: 'Test-Bot' } }),
      comment({ author: 'Test-Bot' }),
    ],
    [
      'times with an offset and ms, kept as they are',
      restComment({
        created_at: '2026-12-11T12:00:00+02:00',
        updated_at: '2026-12-11T10:05:00.123Z',
      }),
      comment({ created_at: '2026-12-11T12:00:00+02:00', updated_at: '2026-12-11T10:05:00.123Z' }),
    ],
    [
      'extra keys, which are dropped',
      restComment({
        [PROBE]: PROBE,
        issue_number: 7,
        user: { login: 'test-bot', [PROBE]: PROBE },
      }),
      COMMENT,
    ],
    [
      'keys in another order',
      {
        updated_at: COMMENT.updated_at,
        created_at: COMMENT.created_at,
        body: COMMENT.body,
        user: { login: COMMENT.author },
        id: COMMENT.id,
      },
      COMMENT,
    ],
  ]

  const goodCases = resultRuns.flatMap(([runName, run]) =>
    good.map(([name, answer, want]): [string, string, Run, unknown, Comment] => [
      runName,
      name,
      run,
      answer,
      want,
    ]),
  )

  it.each(goodCases)(
    '%s maps %s to the 5 keys in order, frozen',
    async (_run, _name, run, answer, want) => {
      const t = run.make(answer)
      const result = await run.call(t.client)
      expectComment(result, want)
      expect(JSON.stringify(result)).not.toContain(PROBE)
    },
  )

  const bad: [string, unknown][] = [
    ['a string', PROBE],
    ['null', null],
    ['a number', 4001],
    ['an array', [restComment()]],
    ['no id', restWithout('id')],
    ['id 0', restComment({ id: 0 })],
    ['id -1', restComment({ id: -1 })],
    ['id 1.5', restComment({ id: 1.5 })],
    ['id 2**53', restComment({ id: 2 ** 53 })],
    ['id as text', restComment({ id: '4001' })],
    ['id null', restComment({ id: null })],
    ['id the probe', restComment({ id: PROBE })],
    ['user a string', restComment({ user: PROBE })],
    ['user an array', restComment({ user: [{ login: 'test-bot' }] })],
    ['user with no login', restComment({ user: { id: 1 } })],
    ['user with login null', restComment({ user: { login: null } })],
    ['user with login a number', restComment({ user: { login: 7 } })],
    ['user false', restComment({ user: false })],
    ['body a number', restComment({ body: 7 })],
    ['body an object', restComment({ body: { text: PROBE } })],
    ['body false', restComment({ body: false })],
    ['no created_at', restWithout('created_at')],
    ['created_at null', restComment({ created_at: null })],
    ['created_at a number', restComment({ created_at: 1_796_983_200_000 })],
    ["created_at ''", restComment({ created_at: '' })],
    ['created_at the probe', restComment({ created_at: PROBE })],
    ['created_at month 13', restComment({ created_at: '2026-13-45T00:00:00Z' })],
    ['no updated_at', restWithout('updated_at')],
    ['updated_at null', restComment({ updated_at: null })],
    ['updated_at a number', restComment({ updated_at: 1_796_983_200_000 })],
    ["updated_at ''", restComment({ updated_at: '' })],
    ['updated_at the probe', restComment({ updated_at: `not a date ${PROBE}` })],
  ]

  const badCases = runs.flatMap(([runName, run]) =>
    bad.map(([name, answer]): [string, string, Run, unknown] => [runName, name, run, answer]),
  )

  it.each(badCases)(
    '%s refuses an answer that is %s with the misfit error',
    async (_run, _name, run, answer) => {
      const t = run.make(answer)
      expectMisfit(await rejectionOf(() => run.call(t.client)), run.place)
      expect(t.sent().map((s) => s.method)).toEqual(run.methods)
    },
  )

  it('names the answer status: a 202 on the POST, a 203 on the PATCH', async () => {
    const post = setup(json(202, restComment({ id: 0 })))
    expectMisfit(await rejectionOf(() => post.client.createComment(7, 'x')), {
      status: 202,
      method: 'POST',
      path: C7,
    })
    const patch = setup(json(203, restComment({ body: 7 })))
    expectMisfit(await rejectionOf(() => patch.client.updateComment(ID, 'x', { force: true })), {
      status: 203,
      method: 'PATCH',
      path: CP,
    })
  })

  it('refuses an empty 2xx answer with the misfit error', async () => {
    const t = setup(empty(201))
    expectMisfit(await rejectionOf(() => t.client.createComment(7, 'x')), {
      status: 201,
      method: 'POST',
      path: C7,
    })
  })

  it('reads only own keys of an answer: an own __proto__ key gives no id', async () => {
    const t = setup(text(201, `{"__proto__":${JSON.stringify(restComment())}}`))
    expectMisfit(await rejectionOf(() => t.client.createComment(7, 'x')), {
      status: 201,
      method: 'POST',
      path: C7,
    })
  })

  it('reads only own keys of an answer: an inherited user is not the author', async () => {
    const t = setupAs('test-bot', json(200, restWithout('user')), json(200, restComment()))
    Object.defineProperty(Object.prototype, 'user', {
      value: { login: 'test-bot' },
      configurable: true,
      writable: true,
      enumerable: false,
    })
    let err: unknown
    try {
      err = await rejectionOf(() => t.client.updateComment(ID, 'x'))
    } finally {
      delete (Object.prototype as Record<string, unknown>).user
    }
    expectUsage(err, otherAuthorMessage(ID))
    expect(t.sent().map((s) => s.method)).toEqual(['GET'])
  })
})

describe('item 5: the comment calls pass the client options on, and the types', () => {
  /** Each call with good arguments, the answers it needs, and the requests it sends. */
  const runs: [string, (c: GitHubClient) => Promise<unknown>, () => Answer[], string[]][] = [
    ['listComments', (c) => c.listComments(7), () => [json(200, [restComment()])], ['GET']],
    ['createComment', (c) => c.createComment(7, 'x'), () => [json(201, restComment())], ['POST']],
    [
      'updateComment',
      (c) => c.updateComment(ID, 'x', { force: true }),
      () => [json(200, restComment())],
      ['PATCH'],
    ],
  ]

  it.each(runs)(
    '%s sends the token as Authorization: Bearer',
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
    '%s waits out a rate limit through the fake sleep and the fixed now',
    async (_name, run, answers, methods) => {
      const t = setup(limited(), ...answers())
      await run(t.client)
      expect(t.waits()).toEqual([11000])
      expect(t.lines()).toHaveLength(1)
      expect(t.sent().map((s) => s.method)).toEqual([methods[0], ...methods])
    },
  )

  it('sends the login in no URL, header or body, the guard included', async () => {
    const login = 'test-bot-probe'
    const t = setupAs(
      login,
      json(200, [restComment()]),
      json(201, restComment()),
      json(200, restComment({ user: { login } })),
      json(200, restComment()),
    )
    await t.client.listComments(7)
    await t.client.createComment(7, 'x')
    await t.client.updateComment(ID, 'x')
    const sent = t.sent()
    expect(sent.map((s) => s.method)).toEqual(['GET', 'POST', 'GET', 'PATCH'])
    for (const s of sent) {
      expect(s.url).not.toContain(login)
      expect(JSON.stringify(s.headers)).not.toContain(login)
      expect(s.body ?? '').not.toContain(login)
    }
  })

  it('the client from createClient has the 3 comment calls as functions', () => {
    const client = createClient({ repo: 'o/r' })
    for (const call of ['listComments', 'createComment', 'updateComment'] as const) {
      expect(typeof client[call]).toBe('function')
    }
  })

  it('UpdateCommentOptions and Comment have the types of the spec', () => {
    expectTypeOf<UpdateCommentOptions>().toEqualTypeOf<{ readonly force?: boolean }>()
    expectTypeOf<Comment>().toEqualTypeOf<{
      readonly id: number
      readonly author: string
      readonly body: string
      readonly created_at: string
      readonly updated_at: string
    }>()
  })

  it('GitHubClient has the 3 comment calls of the spec', () => {
    expectTypeOf<GitHubClient['listComments']>().toEqualTypeOf<
      (number: number) => Promise<Comment[]>
    >()
    expectTypeOf<GitHubClient['createComment']>().toEqualTypeOf<
      (number: number, body: string) => Promise<Comment>
    >()
    expectTypeOf<GitHubClient['updateComment']>().toEqualTypeOf<
      (id: number, body: string, options?: UpdateCommentOptions) => Promise<Comment>
    >()
  })

  it('the core barrel exports UpdateCommentOptions and the calls', () => {
    expectTypeOf<core.UpdateCommentOptions>().toEqualTypeOf<UpdateCommentOptions>()
    expectTypeOf<core.UpdateCommentOptions>().toEqualTypeOf<{ readonly force?: boolean }>()
    expectTypeOf<core.Comment>().toEqualTypeOf<Comment>()
    expectTypeOf<core.GitHubClient['listComments']>().toEqualTypeOf<
      (number: number) => Promise<core.Comment[]>
    >()
    expectTypeOf<core.GitHubClient['createComment']>().toEqualTypeOf<
      (number: number, body: string) => Promise<core.Comment>
    >()
    expectTypeOf<core.GitHubClient['updateComment']>().toEqualTypeOf<
      (id: number, body: string, options?: core.UpdateCommentOptions) => Promise<core.Comment>
    >()
  })

  it('takes typed calls with await', async () => {
    const t = setupAs(
      'test-bot',
      json(200, [restComment()]),
      json(201, restComment()),
      json(200, restComment()),
      json(200, restComment()),
      json(200, restComment()),
    )
    const options: UpdateCommentOptions = { force: false }
    const forced: UpdateCommentOptions = { force: true }
    const listed: Comment[] = await t.client.listComments(7)
    const created: Comment = await t.client.createComment(7, 'x')
    const updated: Comment = await t.client.updateComment(created.id, 'y', options)
    const again: Comment = await t.client.updateComment(updated.id, 'z', forced)
    expect(listed).toHaveLength(1)
    expect(again.id).toBe(ID)
    expect(t.sent().map((s) => s.method)).toEqual(['GET', 'POST', 'GET', 'PATCH', 'PATCH'])
  })
})
