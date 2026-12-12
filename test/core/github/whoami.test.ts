// Acceptance tests for HL-308 items 1 to 7: whoAmI, the login HydraLoop writes as.
// The cases come from .hydraloop/specs/HL-308/spec.md.
//
// No test calls GitHub, the network or a real gh, and no test waits for real time. Each client
// gets a fake fetch that gives a fresh Response per answer, a fake sleep that records its waits,
// a fixed now and a made-up token. The global fetch is a spy and getToken is wrapped in a spy, so
// a call that falls back to a default shows. Every test stubs GITHUB_ACTOR, set or unset, so the
// value on the machine that runs the tests never counts.
//
// The type checks of item 7 run in `npm run typecheck`, not in vitest.
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import type * as core from '../../../src/core/index.js'
import { HydraError } from '../../../src/core/errors.js'
import { createClient } from '../../../src/core/github/client.js'
import type { ClientOptions, GitHubClient } from '../../../src/core/github/client.js'
import { GitHubApiError } from '../../../src/core/github/request.js'
import type { Fetch, Sleep } from '../../../src/core/github/request.js'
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
/** A marker put in odd answers and env values, so a test can check an error does not echo it. */
const PROBE = 'probe7'

const USER_URL = 'https://api.github.com/user'

/** The fixed message for a GET /user answer which whoAmI cannot read. */
const MISFIT = 'GitHub sent a user HydraLoop cannot read for GET /user.'
/** The fixed message for a 403 with no usable GITHUB_ACTOR. */
const NO_ACTOR = 'GitHub answered 403 to GET /user, and GITHUB_ACTOR holds no login.'

/** The GET /user answer of a user token, with many keys whoAmI leaves out. */
function restUser(login: unknown): Record<string, unknown> {
  return {
    id: 1,
    node_id: 'U_test_node_1',
    avatar_url: 'https://avatars.githubusercontent.com/u/1',
    type: 'User',
    site_admin: false,
    name: `Test User ${PROBE}`,
    login,
  }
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

/** A 200 GET /user answer with this login. */
function user(login: unknown): Answer {
  return json(200, restUser(login))
}

/** A fresh 200 GET /user Response with this login. */
function userResponse(login: string): Response {
  return new Response(JSON.stringify(restUser(login)), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

/** The 403 an installation token gets on GET /user: no rate-limit headers. */
function forbidden(): Answer {
  return json(403, {
    message: 'Resource not accessible by integration',
    documentation_url: 'https://docs.github.com/rest/users/users#get-the-authenticated-user',
  })
}

/** A 403 rate limit whose reset is 10 minutes after NOW: request throws at once. */
function longLimit(): Answer {
  return json(
    403,
    { message: 'API rate limit exceeded for user ID 1.' },
    { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW_S + 600) },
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
  /** Header names in lower case. */
  readonly headers: Record<string, string>
  readonly body: unknown
}

interface Setup {
  readonly client: GitHubClient
  readonly fetch: Mock<Fetch>
  readonly sleep: Mock<Sleep>
  readonly token: Mock<() => Promise<string>>
  /** The requests, in order. */
  sent(): Sent[]
}

function makeSetup(login: string | undefined, answers: Answer[]): Setup {
  const fetch = fakeFetch(...answers)
  const sleep = vi.fn<Sleep>(() => Promise.resolve())
  const token = vi.fn<() => Promise<string>>(() => Promise.resolve(TOKEN))
  const options: ClientOptions = {
    fetch,
    sleep,
    now: () => NOW,
    token,
    ...(login === undefined ? {} : { login }),
  }
  return {
    client: createClient({ repo: 'o/r' }, options),
    fetch,
    sleep,
    token,
    sent: () =>
      fetch.mock.calls.map(([url, init]) => ({
        method: init.method,
        url,
        headers: Object.fromEntries(new Headers(init.headers).entries()),
        body: init.body,
      })),
  }
}

/** The fakes and a client for o/r with no login. */
function setup(...answers: Answer[]): Setup {
  return makeSetup(undefined, answers)
}

/** The fakes and a client for o/r with this login. */
function setupAs(login: string, ...answers: Answer[]): Setup {
  return makeSetup(login, answers)
}

/** The error a promise rejects with. Fails the test when it resolves. */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  let value: unknown
  try {
    value = await promise
  } catch (err) {
    return err
  }
  throw new Error(`expected a rejection, got ${String(value)}`)
}

/** A GitHubApiError with exactly this message, status, method GET, path /user and tries. */
function expectApiError(err: unknown, message: string, status: number | null, tries: number): void {
  expect(err).toBeInstanceOf(GitHubApiError)
  const e = err as GitHubApiError
  expect(e).toBeInstanceOf(HydraError)
  expect(e.code).toBe('GITHUB_ERROR')
  expect(e.message).toBe(message)
  expect(e.status).toBe(status)
  expect(e.method).toBe('GET')
  expect(e.path).toBe('/user')
  expect(e.tries).toBe(tries)
  expect(e.message).not.toContain(PROBE)
}

/** Exactly one GET https://api.github.com/user with the token and no body. */
function expectOneUserCall(t: Setup): void {
  const sent = t.sent()
  expect(sent).toHaveLength(1)
  expect(sent[0]?.method).toBe('GET')
  expect(sent[0]?.url).toBe(USER_URL)
  expect(sent[0]?.headers.authorization).toBe(`Bearer ${TOKEN}`)
  expect(sent[0]?.body).toBeUndefined()
  expect(t.token).toHaveBeenCalled()
}

let globalFetch: Mock<Fetch>

beforeEach(() => {
  globalFetch = vi.fn<Fetch>(() => Promise.reject(new Error('the global fetch must not be called')))
  vi.stubGlobal('fetch', globalFetch)
  vi.stubEnv('GITHUB_TOKEN', 'test-token-env-1')
  vi.stubEnv('GH_TOKEN', 'test-token-env-2')
  // Unset by default; a test that needs it sets it.
  vi.stubEnv('GITHUB_ACTOR', undefined)
  getTokenSpy.mockClear()
})

afterEach(() => {
  expect(globalFetch).not.toHaveBeenCalled()
  expect(getTokenSpy).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('item 1: whoAmI reads GET /user', () => {
  it('sends one GET https://api.github.com/user with the token and gives the login', async () => {
    vi.stubEnv('GITHUB_ACTOR', 'test-actor')
    const t = setup(user('test-user'))
    await expect(t.client.whoAmI()).resolves.toBe('test-user')
    expectOneUserCall(t)
    expect(t.sent()[0]?.headers.accept).toBe('application/vnd.github+json')
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it.each([
    { name: 'a mixed-case login', login: 'Test-User' },
    { name: 'a bot login', login: 'hydraloop-test[bot]' },
    { name: 'an all-caps login', login: 'TEST-USER' },
    { name: 'a one-character login', login: 'x' },
    { name: 'a 100-character login', login: 'a'.repeat(100) },
    { name: 'a login with odd visible ASCII', login: '!~a-Z_0.[]' },
  ])('gives $name exactly as GitHub sent it', async ({ login }) => {
    const t = setup(user(login))
    await expect(t.client.whoAmI()).resolves.toBe(login)
    expectOneUserCall(t)
  })

  it('gives a string, not the user object', async () => {
    const t = setup(user('Test-User'))
    const login: unknown = await t.client.whoAmI()
    expect(typeof login).toBe('string')
    expect(login).toBe('Test-User')
  })

  it('ignores the extra keys of the answer, whatever order they come in', async () => {
    const t = setup(json(200, { login: 'test-user', id: 1, name: PROBE, extra: { login: 'x' } }))
    await expect(t.client.whoAmI()).resolves.toBe('test-user')
  })

  it('takes a 2xx that is not 200', async () => {
    const t = setup(json(203, restUser('test-user')))
    await expect(t.client.whoAmI()).resolves.toBe('test-user')
  })

  it('waits out a short rate limit, then reads the login', async () => {
    const t = setup(
      json(
        403,
        { message: 'API rate limit exceeded for user ID 1.' },
        { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW_S + 10) },
      ),
      user('test-user'),
    )
    await expect(t.client.whoAmI()).resolves.toBe('test-user')
    expect(t.fetch).toHaveBeenCalledTimes(2)
    expect(t.sleep.mock.calls.map((call) => call[0])).toEqual([11000])
  })

  it('retries a 502 and then reads the login', async () => {
    const t = setup(json(502, { message: 'Bad Gateway' }), user('test-user'))
    await expect(t.client.whoAmI()).resolves.toBe('test-user')
    expect(t.fetch).toHaveBeenCalledTimes(2)
    expect(t.sleep.mock.calls.map((call) => call[0])).toEqual([2000])
  })
})

describe('item 2: a login option wins', () => {
  it.each([
    { name: 'test-bot', login: 'test-bot' },
    { name: 'a mixed-case login', login: 'Test-Bot' },
    { name: 'a bot login', login: 'hydraloop-test[bot]' },
  ])('gives $name with nothing sent and no token read', async ({ login }) => {
    vi.stubEnv('GITHUB_ACTOR', 'test-actor')
    const t = setupAs(login, user('other-user'))
    await expect(t.client.whoAmI()).resolves.toBe(login)
    expect(t.fetch).not.toHaveBeenCalled()
    expect(t.token).not.toHaveBeenCalled()
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('gives the login on every call, still with nothing sent', async () => {
    const t = setupAs('Test-Bot')
    await expect(t.client.whoAmI()).resolves.toBe('Test-Bot')
    await expect(t.client.whoAmI()).resolves.toBe('Test-Bot')
    const both = await Promise.all([t.client.whoAmI(), t.client.whoAmI()])
    expect(both).toEqual(['Test-Bot', 'Test-Bot'])
    expect(t.fetch).not.toHaveBeenCalled()
    expect(t.token).not.toHaveBeenCalled()
  })

  it('does not read the token even when the token function would fail', async () => {
    const fetch = fakeFetch()
    const token = vi.fn<() => Promise<string>>(() => Promise.reject(new Error(PROBE)))
    const client = createClient({ repo: 'o/r' }, { fetch, token, login: 'test-bot' })
    await expect(client.whoAmI()).resolves.toBe('test-bot')
    expect(fetch).not.toHaveBeenCalled()
    expect(token).not.toHaveBeenCalled()
  })
})

describe('item 3: a 403 that is not a rate limit falls back to GITHUB_ACTOR', () => {
  it.each([
    { name: 'a plain login', actor: 'test-actor', want: 'test-actor' },
    { name: 'a mixed-case login', actor: 'Test-Actor', want: 'Test-Actor' },
    { name: 'a bot login', actor: 'hydraloop-test[bot]', want: 'hydraloop-test[bot]' },
    { name: 'spaces around', actor: '  test-actor  ', want: 'test-actor' },
    { name: 'a tab and a line end around', actor: '\ttest-actor\n', want: 'test-actor' },
    { name: '100 characters', actor: 'a'.repeat(100), want: 'a'.repeat(100) },
    { name: '100 characters, spaces around', actor: ` ${'a'.repeat(100)} `, want: 'a'.repeat(100) },
  ])('gives the trimmed value for $name', async ({ actor, want }) => {
    vi.stubEnv('GITHUB_ACTOR', actor)
    const t = setup(forbidden())
    await expect(t.client.whoAmI()).resolves.toBe(want)
    expectOneUserCall(t)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  // Changed in review round 1: only the 403 "Resource not accessible by integration" falls back.
  it('does not fall back on a 403 with no body', async () => {
    vi.stubEnv('GITHUB_ACTOR', 'test-actor')
    const t = setup(empty(403))
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, 'GitHub answered 403 to GET /user.', 403, 1)
  })

  it('falls back on a 403 with x-ratelimit-remaining above 0', async () => {
    vi.stubEnv('GITHUB_ACTOR', 'test-actor')
    const t = setup(
      json(
        403,
        { message: 'Resource not accessible by integration' },
        { 'x-ratelimit-remaining': '4999', 'x-ratelimit-reset': String(NOW_S + 600) },
      ),
    )
    await expect(t.client.whoAmI()).resolves.toBe('test-actor')
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('reads GITHUB_ACTOR at the call, not when the client is built', async () => {
    const t = setup(forbidden())
    vi.stubEnv('GITHUB_ACTOR', 'test-actor-late')
    await expect(t.client.whoAmI()).resolves.toBe('test-actor-late')
  })

  it('falls back after a 403 that came after a retried 502', async () => {
    vi.stubEnv('GITHUB_ACTOR', 'test-actor')
    const t = setup(json(502, { message: 'Bad Gateway' }), forbidden())
    await expect(t.client.whoAmI()).resolves.toBe('test-actor')
    expect(t.fetch).toHaveBeenCalledTimes(2)
  })

  it.each([
    { name: 'empty', actor: '' },
    { name: 'blank', actor: '   ' },
    { name: 'only a tab and a line end', actor: '\t\n' },
    { name: '101 characters', actor: 'a'.repeat(101) },
    { name: '101 characters with spaces around', actor: ` ${'a'.repeat(101)} ` },
    { name: 'a space inside', actor: `test ${PROBE}` },
    { name: 'a tab inside', actor: `test\t${PROBE}` },
    { name: 'a non-ASCII letter inside', actor: `test-\u00e9${PROBE}` },
    { name: 'a no-break space inside', actor: `test\u00a0${PROBE}` },
    { name: 'a control character inside', actor: `test\u0001${PROBE}` },
    { name: 'a DEL inside', actor: `test\u007f${PROBE}` },
  ])('rejects when GITHUB_ACTOR is $name', async ({ actor }) => {
    vi.stubEnv('GITHUB_ACTOR', actor)
    const t = setup(forbidden())
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, NO_ACTOR, 403, 1)
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('rejects when GITHUB_ACTOR is unset', async () => {
    vi.stubEnv('GITHUB_ACTOR', undefined)
    expect(Object.hasOwn(process.env, 'GITHUB_ACTOR')).toBe(false)
    const t = setup(forbidden())
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, NO_ACTOR, 403, 1)
  })

  it('takes tries from the 403 error', async () => {
    const t = setup(json(502, {}), json(503, {}), forbidden())
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, NO_ACTOR, 403, 3)
  })

  it('reads only an own GITHUB_ACTOR, not one on the prototype', async () => {
    const proto = Object.prototype as Record<string, unknown>
    proto.GITHUB_ACTOR = 'test-proto-actor'
    try {
      const t = setup(forbidden())
      const err = await rejectionOf(t.client.whoAmI())
      expectApiError(err, NO_ACTOR, 403, 1)
    } finally {
      delete proto.GITHUB_ACTOR
    }
  })
})

describe('item 4: no fallback on any other failure', () => {
  beforeEach(() => {
    vi.stubEnv('GITHUB_ACTOR', 'test-actor')
  })

  it('a 401 rejects with the request error', async () => {
    const t = setup(json(401, { message: 'Bad credentials' }))
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, 'GitHub answered 401 to GET /user: Bad credentials.', 401, 1)
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('a 404 rejects with the request error', async () => {
    const t = setup(json(404, { message: 'Not Found' }))
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, 'GitHub answered 404 to GET /user: Not Found.', 404, 1)
  })

  it('a 500 after its retries rejects with the request error', async () => {
    const t = setup(...Array.from({ length: 5 }, () => json(500, {})))
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, 'GitHub answered 500 to GET /user.', 500, 5)
    expect(t.fetch).toHaveBeenCalledTimes(5)
    expect(t.sleep.mock.calls.map((call) => call[0])).toEqual([2000, 4000, 8000, 16000])
  })

  it('a network error after its retries rejects with the request error', async () => {
    const t = setup(...Array.from({ length: 5 }, () => new Error(PROBE)))
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, 'Could not reach GitHub for GET /user.', null, 5)
    expect(t.fetch).toHaveBeenCalledTimes(5)
  })

  it('a 403 rate limit with a reset 10 minutes away rejects with the request error', async () => {
    const t = setup(longLimit())
    const err = await rejectionOf(t.client.whoAmI())
    expect((err as Error).message).toMatch(/^GitHub rate limit/)
    expectApiError(err, 'GitHub rate limit on GET /user: the wait is not under 5 minutes.', 403, 1)
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('a 403 rate limit with a reset exactly 5 minutes away rejects too', async () => {
    const t = setup(
      json(
        403,
        { message: 'API rate limit exceeded for user ID 1.' },
        { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW_S + 300) },
      ),
    )
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, 'GitHub rate limit on GET /user: the wait is not under 5 minutes.', 403, 1)
  })

  it('a 403 with a retry-after of 5 minutes or more rejects with the rate limit', async () => {
    const t = setup(json(403, { message: 'Slow down' }, { 'retry-after': '600' }))
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, 'GitHub rate limit on GET /user: the wait is not under 5 minutes.', 403, 1)
  })

  it('a 429 rate limit rejects with the request error', async () => {
    const t = setup(json(429, { message: 'Too Many Requests' }, { 'retry-after': '600' }))
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, 'GitHub rate limit on GET /user: the wait is not under 5 minutes.', 429, 1)
  })

  it('a 200 whose body is not JSON rejects with the request error', async () => {
    const t = setup(text(200, `not json ${PROBE}`))
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, 'GitHub sent a body that is not JSON for GET /user.', 200, 1)
  })

  it('no token rejects with the error the token function gave, as it is', async () => {
    const thrown = new HydraError('GITHUB_ERROR', 'No GitHub token. Set GITHUB_TOKEN or GH_TOKEN.')
    const fetch = fakeFetch(user('test-user'))
    const token = vi.fn<() => Promise<string>>(() => Promise.reject(thrown))
    const client = createClient({ repo: 'o/r' }, { fetch, token, now: () => NOW })
    const err = await rejectionOf(client.whoAmI())
    expect(err).toBe(thrown)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('a token a header cannot carry rejects with the request error', async () => {
    const fetch = fakeFetch(user('test-user'))
    const token = vi.fn<() => Promise<string>>(() => Promise.resolve('test token 1'))
    const client = createClient({ repo: 'o/r' }, { fetch, token, now: () => NOW })
    const err = await rejectionOf(client.whoAmI())
    expect(err).toBeInstanceOf(GitHubApiError)
    expect((err as GitHubApiError).status).toBeNull()
    expect((err as GitHubApiError).tries).toBe(0)
    expect((err as GitHubApiError).message).toMatch(/^The GitHub token holds a character/)
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('item 5: a GET /user answer whoAmI cannot read', () => {
  beforeEach(() => {
    vi.stubEnv('GITHUB_ACTOR', 'test-actor')
  })

  it.each([
    { name: 'a string', body: PROBE },
    { name: 'a number', body: 7 },
    { name: 'true', body: true },
    { name: 'null', body: null },
    { name: 'an array', body: [{ login: 'test-user' }] },
    { name: 'an empty object', body: {} },
    { name: 'an object with no login', body: { id: 1, name: PROBE } },
    { name: 'a login of null', body: restUser(null) },
    { name: 'a login that is a number', body: restUser(7) },
    { name: 'a login that is true', body: restUser(true) },
    { name: 'a login that is an object', body: restUser({ login: 'test-user' }) },
    { name: 'a login that is an array', body: restUser(['test-user']) },
    { name: 'an empty login', body: restUser('') },
    { name: 'a 101-character login', body: restUser('a'.repeat(101)) },
    { name: 'a login with a space inside', body: restUser(`test ${PROBE}`) },
    { name: 'a login with a space around', body: restUser(` ${PROBE} `) },
    { name: 'a login with a line end', body: restUser(`${PROBE}\n`) },
    { name: 'a login with a tab', body: restUser(`test\t${PROBE}`) },
    { name: 'a login with a non-ASCII letter', body: restUser(`test-\u00e9${PROBE}`) },
    { name: 'a login with a no-break space', body: restUser(`test\u00a0${PROBE}`) },
    { name: 'a login with a control character', body: restUser(`test\u0001${PROBE}`) },
    { name: 'a login with a DEL', body: restUser(`test\u007f${PROBE}`) },
  ])('rejects $name with the fixed misfit message', async ({ body }) => {
    const t = setup(json(200, body))
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, MISFIT, 200, 0)
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('rejects an empty 200 body', async () => {
    const t = setup(empty(200))
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, MISFIT, 200, 0)
  })

  it('names the status of the answer', async () => {
    const t = setup(json(203, { id: 1 }))
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, MISFIT, 203, 0)
  })

  it('does not count a login that sits only under an own __proto__ key', async () => {
    const t = setup(text(200, '{"id":1,"__proto__":{"login":"test-user"}}'))
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, MISFIT, 200, 0)
  })

  it('does not count a login on Object.prototype', async () => {
    const proto = Object.prototype as Record<string, unknown>
    proto.login = 'test-user'
    try {
      const t = setup(json(200, { id: 1 }))
      const err = await rejectionOf(t.client.whoAmI())
      expectApiError(err, MISFIT, 200, 0)
    } finally {
      delete proto.login
    }
  })

  it('does not fall back to GITHUB_ACTOR on a misfit', async () => {
    const t = setup(user(''))
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, MISFIT, 200, 0)
  })
})

describe('item 6: the cache', () => {
  it('two calls in a row send one fetch', async () => {
    const t = setup(user('test-user'), user('other-user'))
    await expect(t.client.whoAmI()).resolves.toBe('test-user')
    await expect(t.client.whoAmI()).resolves.toBe('test-user')
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.token).toHaveBeenCalledTimes(1)
  })

  it('two calls at once send one fetch and give the same login', async () => {
    const t = setup(user('test-user'), user('other-user'))
    const both = await Promise.all([t.client.whoAmI(), t.client.whoAmI()])
    expect(both).toEqual(['test-user', 'test-user'])
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.token).toHaveBeenCalledTimes(1)
  })

  it('a call made while a slow lookup runs sends nothing more', async () => {
    let release: (() => void) | undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const fetch = vi.fn<Fetch>(async () => {
      await gate
      return userResponse('test-user')
    })
    const token = vi.fn<() => Promise<string>>(() => Promise.resolve(TOKEN))
    const client = createClient({ repo: 'o/r' }, { fetch, token, now: () => NOW })
    const first = client.whoAmI()
    await Promise.resolve()
    const second = client.whoAmI()
    release?.()
    await expect(first).resolves.toBe('test-user')
    await expect(second).resolves.toBe('test-user')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('a failed lookup is not cached: the next call fetches again and can succeed', async () => {
    const t = setup(json(401, { message: 'Bad credentials' }), user('test-user'))
    const err = await rejectionOf(t.client.whoAmI())
    expectApiError(err, 'GitHub answered 401 to GET /user: Bad credentials.', 401, 1)
    await expect(t.client.whoAmI()).resolves.toBe('test-user')
    await expect(t.client.whoAmI()).resolves.toBe('test-user')
    expect(t.fetch).toHaveBeenCalledTimes(2)
  })

  it('a misfit is not cached', async () => {
    const t = setup(user(''), user('test-user'))
    expectApiError(await rejectionOf(t.client.whoAmI()), MISFIT, 200, 0)
    await expect(t.client.whoAmI()).resolves.toBe('test-user')
    expect(t.fetch).toHaveBeenCalledTimes(2)
  })

  it('two calls at once during a failed lookup both reject, and the next call fetches', async () => {
    const t = setup(json(401, { message: 'Bad credentials' }), user('test-user'))
    const results = await Promise.allSettled([t.client.whoAmI(), t.client.whoAmI()])
    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected'])
    expect(t.fetch).toHaveBeenCalledTimes(1)
    await expect(t.client.whoAmI()).resolves.toBe('test-user')
    expect(t.fetch).toHaveBeenCalledTimes(2)
  })

  it('a fallback answer is cached: a later change to GITHUB_ACTOR is not seen', async () => {
    vi.stubEnv('GITHUB_ACTOR', 'test-actor-1')
    const t = setup(forbidden(), forbidden())
    await expect(t.client.whoAmI()).resolves.toBe('test-actor-1')
    vi.stubEnv('GITHUB_ACTOR', 'test-actor-2')
    await expect(t.client.whoAmI()).resolves.toBe('test-actor-1')
    vi.stubEnv('GITHUB_ACTOR', undefined)
    await expect(t.client.whoAmI()).resolves.toBe('test-actor-1')
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('a 403 with no GITHUB_ACTOR is not cached: the next call can fall back', async () => {
    vi.stubEnv('GITHUB_ACTOR', undefined)
    const t = setup(forbidden(), forbidden())
    expectApiError(await rejectionOf(t.client.whoAmI()), NO_ACTOR, 403, 1)
    vi.stubEnv('GITHUB_ACTOR', 'test-actor')
    await expect(t.client.whoAmI()).resolves.toBe('test-actor')
    expect(t.fetch).toHaveBeenCalledTimes(2)
  })

  it('a no-token failure is not cached', async () => {
    const fetch = fakeFetch(user('test-user'))
    const token = vi
      .fn<() => Promise<string>>()
      .mockImplementationOnce(() => Promise.reject(new HydraError('GITHUB_ERROR', 'No token.')))
      .mockImplementation(() => Promise.resolve(TOKEN))
    const client = createClient({ repo: 'o/r' }, { fetch, token, now: () => NOW })
    await rejectionOf(client.whoAmI())
    await expect(client.whoAmI()).resolves.toBe('test-user')
    expect(token).toHaveBeenCalledTimes(2)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('two clients each fetch once', async () => {
    const a = setup(user('test-user-a'), user('other-user'))
    const b = setup(user('test-user-b'), user('other-user'))
    await expect(a.client.whoAmI()).resolves.toBe('test-user-a')
    await expect(b.client.whoAmI()).resolves.toBe('test-user-b')
    await expect(a.client.whoAmI()).resolves.toBe('test-user-a')
    await expect(b.client.whoAmI()).resolves.toBe('test-user-b')
    expect(a.fetch).toHaveBeenCalledTimes(1)
    expect(b.fetch).toHaveBeenCalledTimes(1)
  })

  it('two clients on one fetch send two GETs', async () => {
    const fetch = fakeFetch(user('test-user-a'), user('test-user-b'), user('other-user'))
    const token = vi.fn<() => Promise<string>>(() => Promise.resolve(TOKEN))
    const a = createClient({ repo: 'o/r' }, { fetch, token, now: () => NOW })
    const b = createClient({ repo: 'o/r2' }, { fetch, token, now: () => NOW })
    await expect(a.whoAmI()).resolves.toBe('test-user-a')
    await expect(b.whoAmI()).resolves.toBe('test-user-b')
    await expect(a.whoAmI()).resolves.toBe('test-user-a')
    await expect(b.whoAmI()).resolves.toBe('test-user-b')
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

describe('item 7: the type and the fake', () => {
  it('GitHubClient whoAmI takes nothing and gives Promise<string>', () => {
    expectTypeOf<GitHubClient['whoAmI']>().toEqualTypeOf<() => Promise<string>>()
    expectTypeOf<core.GitHubClient['whoAmI']>().toEqualTypeOf<() => Promise<string>>()
    expectTypeOf<FakeGitHub['whoAmI']>().toEqualTypeOf<() => Promise<string>>()
  })

  it('the real client has whoAmI as a function', () => {
    const client = createClient(
      { repo: 'o/r' },
      { fetch: fakeFetch(), token: () => Promise.resolve(TOKEN) },
    )
    expect(typeof client.whoAmI).toBe('function')
  })

  it('FakeGitHub gives its login as it is', async () => {
    const fake = new FakeGitHub({ login: 'Test-Bot' })
    await expect(fake.whoAmI()).resolves.toBe('Test-Bot')
    expect(fake.writes).toEqual([])
  })

  it('FakeGitHub with no login gives test-bot, the author it writes as', async () => {
    const fake = new FakeGitHub()
    await expect(fake.whoAmI()).resolves.toBe('test-bot')
    const issue = await fake.createIssue({ title: 'One', body: 'Body.' })
    expect(issue.author).toBe(await fake.whoAmI())
  })

  it('FakeGitHub whoAmI adds nothing to writes', async () => {
    const fake = new FakeGitHub({ login: 'test-bot' })
    await fake.createIssue({ title: 'One', body: 'Body.' })
    expect(fake.writes).toHaveLength(1)
    await fake.whoAmI()
    await fake.whoAmI()
    expect(fake.writes).toHaveLength(1)
  })

  it('FakeGitHub works through the GitHubClient type', async () => {
    const client: GitHubClient = new FakeGitHub({ login: 'test-bot' })
    await expect(client.whoAmI()).resolves.toBe('test-bot')
  })
})
