// Acceptance tests for HL-302 items 1 to 9 and 13: the request function with retries and
// rate-limit waits. The cases come from .hydraloop/specs/HL-302/spec.md.
//
// No test calls the network, runs the real gh or waits for real time. Each call gets a fake
// fetch that gives a fresh Response per answer (or rejects), a fake sleep that records its
// waits, a fixed now and a made-up token. Item 13 reaches the defaults only through
// vi.stubGlobal and fake timers.
import { inspect } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock, MockInstance } from 'vitest'
import * as core from '../../../src/core/index.js'
import {
  HydraError,
  NO_TOKEN_MESSAGE,
  clearTokenCache,
  findToken,
} from '../../../src/core/index.js'
import * as requestModule from '../../../src/core/github/request.js'
import {
  DEFAULT_RATE_LIMIT_WAIT_MS,
  GITHUB_API_URL,
  GITHUB_API_VERSION,
  GitHubApiError,
  HTTP_METHODS,
  MAX_RATE_LIMIT_WAIT_MS,
  RETRY_DELAYS_MS,
  USER_AGENT,
  request,
} from '../../../src/core/github/request.js'
import type {
  Fetch,
  GitHubResponse,
  HttpMethod,
  RequestOptions,
  Sleep,
} from '../../../src/core/github/request.js'

/** A fixed now on a whole second, in ms. */
const NOW = 1_800_000_000_000
/** The same now in seconds, as x-ratelimit-reset gives it. */
const NOW_S = NOW / 1000
const TOKEN = 'test-token-1'
/** The line a write's error ends with when a try got a 5xx or a network error. */
const MAY = ' The change may have gone through; check before you try again.'
const BAD_TOKEN_MESSAGE =
  'The GitHub token holds a character a header cannot carry. Check GITHUB_TOKEN, GH_TOKEN or gh auth token.'
/** A marker put in bad input, so a test can check that an error does not echo it. */
const PROBE = 'probe7'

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
function text(status: number, body: string, headers: Record<string, string> = {}): Answer {
  return () => new Response(body, { status, headers })
}

/** An answer with no body. */
function empty(status: number, headers: Record<string, string> = {}): Answer {
  return () => new Response(null, { status, headers })
}

/** An answer whose body read throws. */
function brokenBody(status: number): Answer {
  return () =>
    new Response(
      new ReadableStream<Uint8Array>({
        pull(controller) {
          controller.error(new Error('socket hang up'))
        },
      }),
      { status },
    )
}

/** A fetch that rejects, as undici does when it cannot connect. */
function netError(message = 'fetch failed'): Answer {
  return new TypeError(message)
}

/** A rate-limit answer with GitHub's message. */
function limit(status: number, headers: Record<string, string>): Answer {
  return json(status, { message: 'API rate limit exceeded for user ID 1.' }, headers)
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

/** A fake token option that gives this token. */
function tokenGives(value: string = TOKEN): Mock<() => Promise<string>> {
  return vi.fn<() => Promise<string>>(() => Promise.resolve(value))
}

interface Setup {
  fetch: Mock<Fetch>
  sleep: Mock<Sleep>
  token: Mock<() => Promise<string>>
  debug: Mock<(message: string) => void>
  options: RequestOptions
  /** The waits sleep got, in ms. */
  waits: () => number[]
  /** The debug lines, in order. */
  lines: () => string[]
}

/** The fakes for one call: fetch with these answers, sleep, a fixed now, the token and a log. */
function setup(...answers: Answer[]): Setup {
  const fetch = fakeFetch(...answers)
  const sleep = vi.fn<Sleep>(() => Promise.resolve())
  const token = tokenGives()
  const debug = vi.fn<(message: string) => void>()
  return {
    fetch,
    sleep,
    token,
    debug,
    options: { fetch, sleep, now: () => NOW, token, log: { debug } },
    waits: () => sleep.mock.calls.map((call) => call[0]),
    lines: () => debug.mock.calls.map((call) => call[0]),
  }
}

/** The URL and init of the n-th fetch call. */
function sent(fetch: Mock<Fetch>, n = 0): { url: string; init: RequestInit } {
  const call = fetch.mock.calls[n]
  if (call === undefined) {
    throw new Error(`fetch was not called ${n + 1} times`)
  }
  return { url: call[0], init: call[1] }
}

/** The headers of a fetch call as a plain object, names in lower case. */
function headersOf(init: RequestInit): Record<string, string> {
  return Object.fromEntries(new Headers(init.headers).entries())
}

/** The headers every call sends. */
const BASE_HEADERS = {
  accept: 'application/vnd.github+json',
  authorization: `Bearer ${TOKEN}`,
  'user-agent': 'hydraloop',
  'x-github-api-version': '2022-11-28',
}

/** What a call throws or rejects with. Fails when it works. */
async function failureOf(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run()
  } catch (err) {
    return err
  }
  throw new Error('expected the call to fail, and it worked')
}

interface WantedError {
  status: number | null
  method: HttpMethod
  path: string
  tries: number
  message: string
}

/** Checks a GitHubApiError: a HydraError, GITHUB_ERROR, exit 21, these fields and no cause. */
function expectApiError(err: unknown, want: WantedError): void {
  expect(err).toBeInstanceOf(GitHubApiError)
  expect(err).toBeInstanceOf(HydraError)
  expect(err).toBeInstanceOf(Error)
  const error = err as GitHubApiError
  expect(error.code).toBe('GITHUB_ERROR')
  expect(error.exitCode).toBe(21)
  expect({
    status: error.status,
    method: error.method,
    path: error.path,
    tries: error.tries,
    message: error.message,
  }).toEqual(want)
  expect(error.cause).toBeUndefined()
}

/** Checks a TypeError for a bad argument that does not echo the marker. */
function expectTypeError(err: unknown): void {
  expect(err).toBeInstanceOf(TypeError)
  expect(err).not.toBeInstanceOf(HydraError)
  expect((err as Error).message.toLowerCase()).not.toContain(PROBE)
}

// Every way to write to stdout, stderr or the console. Each test must leave them unused.
let outputSpies: MockInstance[] = []

beforeEach(() => {
  clearTokenCache()
  outputSpies = [
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true),
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true),
    vi.spyOn(console, 'log').mockImplementation(() => undefined),
    vi.spyOn(console, 'info').mockImplementation(() => undefined),
    vi.spyOn(console, 'warn').mockImplementation(() => undefined),
    vi.spyOn(console, 'error').mockImplementation(() => undefined),
    vi.spyOn(console, 'debug').mockImplementation(() => undefined),
  ]
})

afterEach(() => {
  const written = outputSpies.flatMap((spy) => spy.mock.calls as unknown[][])
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  clearTokenCache()
  expect(written).toEqual([])
})

describe('item 1: the call', () => {
  it('a GET sends the URL, the method, the four headers and redirect manual, with no body', async () => {
    const t = setup(json(200, { id: 1 }))
    await request('GET', '/repos/o/r/issues?state=open', undefined, t.options)
    expect(t.fetch).toHaveBeenCalledTimes(1)
    const { url, init } = sent(t.fetch)
    expect(url).toBe('https://api.github.com/repos/o/r/issues?state=open')
    expect(init.method).toBe('GET')
    expect(headersOf(init)).toEqual(BASE_HEADERS)
    expect(init.redirect).toBe('manual')
    expect(init.body ?? null).toBeNull()
  })

  it.each(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const)(
    '%s is sent as the method',
    async (method) => {
      const t = setup(json(200, { ok: true }))
      await request(method, '/x', undefined, t.options)
      expect(sent(t.fetch).init.method).toBe(method)
    },
  )

  it('a body is sent as JSON text with Content-Type: application/json', async () => {
    const t = setup(json(201, { number: 7 }))
    const body = { title: 'A title', labels: ['bug'], draft: false }
    await request('POST', '/repos/o/r/issues', body, t.options)
    const { url, init } = sent(t.fetch)
    expect(url).toBe('https://api.github.com/repos/o/r/issues')
    expect(init.method).toBe('POST')
    expect(init.body).toBe(JSON.stringify(body))
    expect(headersOf(init)).toEqual({ ...BASE_HEADERS, 'content-type': 'application/json' })
    expect(init.redirect).toBe('manual')
  })

  it('with no body there is no Content-Type', async () => {
    const t = setup(json(200, {}))
    await request('POST', '/x', undefined, t.options)
    const { init } = sent(t.fetch)
    expect(init.body ?? null).toBeNull()
    expect(headersOf(init)).not.toHaveProperty('content-type')
  })

  it('a 200 with JSON gives { status, data, headers }, headers the answer headers', async () => {
    const t = setup(
      json(
        200,
        { id: 1, title: 'x' },
        { link: '<https://api.github.com/x?page=2>; rel="next"', 'x-test': 'yes' },
      ),
    )
    const result: GitHubResponse<{ id: number; title: string }> = await request(
      'GET',
      '/x',
      undefined,
      t.options,
    )
    expect(result.status).toBe(200)
    expect(result.data).toEqual({ id: 1, title: 'x' })
    expect(result.headers).toBeInstanceOf(Headers)
    expect(result.headers.get('x-test')).toBe('yes')
    expect(result.headers.get('link')).toBe('<https://api.github.com/x?page=2>; rel="next"')
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('a 201 with JSON gives status 201 and the parsed data', async () => {
    const t = setup(json(201, { number: 12, labels: [] }))
    const result = await request('POST', '/repos/o/r/issues', { title: 't' }, t.options)
    expect(result.status).toBe(201)
    expect(result.data).toEqual({ number: 12, labels: [] })
  })

  it('a 204 gives status 204 and data null', async () => {
    const t = setup(empty(204))
    const result = await request('DELETE', '/repos/o/r/issues/1/labels/bug', undefined, t.options)
    expect(result.status).toBe(204)
    expect(result.data).toBeNull()
  })

  it('a 200 with an empty body gives data null', async () => {
    const t = setup(text(200, ''), empty(200))
    const first = await request('GET', '/x', undefined, t.options)
    expect(first.status).toBe(200)
    expect(first.data).toBeNull()
    const second = await request('GET', '/x', undefined, t.options)
    expect(second.status).toBe(200)
    expect(second.data).toBeNull()
  })

  it('a full URL that starts with https://api.github.com/ calls the same URL', async () => {
    const t = setup(json(200, []))
    const url = 'https://api.github.com/repos/o/r/issues?page=2&per_page=100'
    await request('GET', url, undefined, t.options)
    expect(sent(t.fetch).url).toBe(url)
    expect(headersOf(sent(t.fetch).init)).toEqual(BASE_HEADERS)
  })

  it('the token is read once per call: a 502 then a 200 calls token once and fetch twice', async () => {
    const t = setup(json(502, {}), json(200, { ok: true }))
    const result = await request('GET', '/x', undefined, t.options)
    expect(result.status).toBe(200)
    expect(t.token).toHaveBeenCalledTimes(1)
    expect(t.fetch).toHaveBeenCalledTimes(2)
    expect(headersOf(sent(t.fetch, 0).init).authorization).toBe(`Bearer ${TOKEN}`)
    expect(headersOf(sent(t.fetch, 1).init).authorization).toBe(`Bearer ${TOKEN}`)
  })
})

describe('item 2: retries', () => {
  it('a 502 then a 200 gives the 200 result after one retry of 2000 ms', async () => {
    const t = setup(json(502, { message: 'Bad Gateway' }), json(200, { id: 2 }))
    const result = await request('GET', '/x', undefined, t.options)
    expect(result.status).toBe(200)
    expect(result.data).toEqual({ id: 2 })
    expect(t.fetch).toHaveBeenCalledTimes(2)
    expect(t.waits()).toEqual([2000])
    expect(sent(t.fetch, 1).url).toBe('https://api.github.com/x')
  })

  it('five 5xx answers: 5 fetches, waits 2000, 4000, 8000, 16000, then the last status', async () => {
    const t = setup(
      json(500, {}),
      json(501, {}),
      json(502, {}),
      json(503, {}),
      json(504, { message: 'Gateway Timeout' }),
    )
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expectApiError(err, {
      status: 504,
      method: 'GET',
      path: '/x',
      tries: 5,
      message: 'GitHub answered 504 to GET /x: Gateway Timeout.',
    })
    expect(t.fetch).toHaveBeenCalledTimes(5)
    expect(t.waits()).toEqual([2000, 4000, 8000, 16000])
  })

  it('a 599 is retried as a 5xx', async () => {
    const t = setup(json(599, {}), json(200, {}))
    await expect(request('GET', '/x', undefined, t.options)).resolves.toMatchObject({ status: 200 })
    expect(t.waits()).toEqual([2000])
  })

  it('a fetch that rejects then a 200 gives the 200 result', async () => {
    const t = setup(netError(), json(200, { id: 3 }))
    const result = await request('GET', '/x', undefined, t.options)
    expect(result.data).toEqual({ id: 3 })
    expect(t.fetch).toHaveBeenCalledTimes(2)
    expect(t.waits()).toEqual([2000])
  })

  it('a GET whose fetch always rejects: 5 fetches, the same waits, status null', async () => {
    const t = setup(netError(), netError(), netError(), netError(), netError())
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expectApiError(err, {
      status: null,
      method: 'GET',
      path: '/x',
      tries: 5,
      message: 'Could not reach GitHub for GET /x.',
    })
    expect(t.fetch).toHaveBeenCalledTimes(5)
    expect(t.waits()).toEqual([2000, 4000, 8000, 16000])
  })

  it('a body read that throws then a 200 gives the 200 result', async () => {
    const t = setup(brokenBody(200), json(200, { id: 4 }))
    const result = await request('GET', '/x', undefined, t.options)
    expect(result.data).toEqual({ id: 4 })
    expect(t.fetch).toHaveBeenCalledTimes(2)
    expect(t.waits()).toEqual([2000])
  })

  it('a GET whose body read always throws: 5 fetches, the same waits, status null', async () => {
    const t = setup(
      brokenBody(200),
      brokenBody(502),
      brokenBody(200),
      brokenBody(404),
      brokenBody(200),
    )
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expectApiError(err, {
      status: null,
      method: 'GET',
      path: '/x',
      tries: 5,
      message: 'Could not reach GitHub for GET /x.',
    })
    expect(t.fetch).toHaveBeenCalledTimes(5)
    expect(t.waits()).toEqual([2000, 4000, 8000, 16000])
  })

  it('a 5xx answer and a network error mix in one call', async () => {
    const t = setup(json(503, {}), netError(), brokenBody(200), json(200, { id: 5 }))
    const result = await request('GET', '/x', undefined, t.options)
    expect(result.data).toEqual({ id: 5 })
    expect(t.waits()).toEqual([2000, 4000, 8000])
  })
})

describe('item 3: writes', () => {
  it('a POST is not retried on a 5xx, and its error says the change may have gone through', async () => {
    const t = setup(json(502, { message: 'Server Error' }), json(201, {}))
    const err = await failureOf(() =>
      request('POST', '/repos/o/r/issues', { title: 't' }, t.options),
    )
    expectApiError(err, {
      status: 502,
      method: 'POST',
      path: '/repos/o/r/issues',
      tries: 1,
      message: `GitHub answered 502 to POST /repos/o/r/issues: Server Error.${MAY}`,
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('a POST is not retried on a network error', async () => {
    const t = setup(netError(), json(201, {}))
    const err = await failureOf(() => request('POST', '/x', { a: 1 }, t.options))
    expectApiError(err, {
      status: null,
      method: 'POST',
      path: '/x',
      tries: 1,
      message: `Could not reach GitHub for POST /x.${MAY}`,
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('a POST is not retried when its body read throws', async () => {
    const t = setup(brokenBody(201), json(201, {}))
    const err = await failureOf(() => request('POST', '/x', { a: 1 }, t.options))
    expectApiError(err, {
      status: null,
      method: 'POST',
      path: '/x',
      tries: 1,
      message: `Could not reach GitHub for POST /x.${MAY}`,
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('a POST with idempotent: true is retried on a 5xx and on a network error', async () => {
    const t = setup(json(502, {}), netError(), json(200, [{ name: 'bug' }]))
    const result = await request(
      'POST',
      '/repos/o/r/issues/1/labels',
      { labels: ['bug'] },
      {
        ...t.options,
        idempotent: true,
      },
    )
    expect(result.status).toBe(200)
    expect(result.data).toEqual([{ name: 'bug' }])
    expect(t.fetch).toHaveBeenCalledTimes(3)
    expect(t.waits()).toEqual([2000, 4000])
  })

  it('a POST with idempotent: true that runs out of tries says the change may have gone through', async () => {
    const t = setup(json(502, {}), json(502, {}), json(502, {}), json(502, {}), json(502, {}))
    const err = await failureOf(() =>
      request('POST', '/x', { a: 1 }, { ...t.options, idempotent: true }),
    )
    expectApiError(err, {
      status: 502,
      method: 'POST',
      path: '/x',
      tries: 5,
      message: `GitHub answered 502 to POST /x.${MAY}`,
    })
  })

  it('a GET with idempotent: false is not retried, and has no such line', async () => {
    const t = setup(json(502, {}), json(200, {}))
    const err = await failureOf(() =>
      request('GET', '/x', undefined, { ...t.options, idempotent: false }),
    )
    expectApiError(err, {
      status: 502,
      method: 'GET',
      path: '/x',
      tries: 1,
      message: 'GitHub answered 502 to GET /x.',
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()

    const n = setup(netError(), json(200, {}))
    const netErr = await failureOf(() =>
      request('GET', '/x', undefined, { ...n.options, idempotent: false }),
    )
    expectApiError(netErr, {
      status: null,
      method: 'GET',
      path: '/x',
      tries: 1,
      message: 'Could not reach GitHub for GET /x.',
    })
    expect(n.fetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['PUT', { merge_method: 'squash' }],
    ['PATCH', { state: 'closed' }],
    ['DELETE', undefined],
  ] as const)('%s retries a 5xx and a network error by default', async (method, body) => {
    const t = setup(json(502, {}), netError(), json(200, { ok: true }))
    const result = await request(method, '/x', body, t.options)
    expect(result.status).toBe(200)
    expect(t.fetch).toHaveBeenCalledTimes(3)
    expect(t.waits()).toEqual([2000, 4000])
  })

  it('a PUT that gets a 502 then a 405 fails with 405, tries 2 and the line', async () => {
    const t = setup(json(502, {}), json(405, { message: 'Pull Request is not mergeable' }))
    const err = await failureOf(() =>
      request('PUT', '/repos/o/r/pulls/1/merge', { merge_method: 'squash' }, t.options),
    )
    expectApiError(err, {
      status: 405,
      method: 'PUT',
      path: '/repos/o/r/pulls/1/merge',
      tries: 2,
      message: `GitHub answered 405 to PUT /repos/o/r/pulls/1/merge: Pull Request is not mergeable.${MAY}`,
    })
    expect(t.waits()).toEqual([2000])
  })

  it('a DELETE that gets a network error then a 404 has the line', async () => {
    const t = setup(netError(), json(404, { message: 'Label does not exist' }))
    const err = await failureOf(() =>
      request('DELETE', '/repos/o/r/issues/1/labels/bug', undefined, t.options),
    )
    expectApiError(err, {
      status: 404,
      method: 'DELETE',
      path: '/repos/o/r/issues/1/labels/bug',
      tries: 2,
      message: `GitHub answered 404 to DELETE /repos/o/r/issues/1/labels/bug: Label does not exist.${MAY}`,
    })
  })

  it('a PATCH that gets five 5xx answers has the line', async () => {
    const t = setup(json(500, {}), json(500, {}), json(500, {}), json(500, {}), json(503, {}))
    const err = await failureOf(() => request('PATCH', '/x', { state: 'closed' }, t.options))
    expectApiError(err, {
      status: 503,
      method: 'PATCH',
      path: '/x',
      tries: 5,
      message: `GitHub answered 503 to PATCH /x.${MAY}`,
    })
  })

  it('a PUT that gets a 429 with retry-after: 1 then a 405 has no such line', async () => {
    const t = setup(
      limit(429, { 'retry-after': '1' }),
      json(405, { message: 'Method Not Allowed' }),
    )
    const err = await failureOf(() => request('PUT', '/x', { a: 1 }, t.options))
    expectApiError(err, {
      status: 405,
      method: 'PUT',
      path: '/x',
      tries: 2,
      message: 'GitHub answered 405 to PUT /x: Method Not Allowed.',
    })
    expect(t.waits()).toEqual([1000])
  })

  it('a PUT that gets only a 404 has no such line', async () => {
    const t = setup(json(404, { message: 'Not Found' }))
    const err = await failureOf(() => request('PUT', '/x', { a: 1 }, t.options))
    expectApiError(err, {
      status: 404,
      method: 'PUT',
      path: '/x',
      tries: 1,
      message: 'GitHub answered 404 to PUT /x: Not Found.',
    })
  })

  it('a GET never has the line: five 5xx answers, or five network errors', async () => {
    const t = setup(json(502, {}), json(502, {}), json(502, {}), json(502, {}), json(502, {}))
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expect((err as Error).message).toBe('GitHub answered 502 to GET /x.')
    const n = setup(netError(), netError(), netError(), netError(), netError())
    const netErr = await failureOf(() => request('GET', '/x', undefined, n.options))
    expect((netErr as Error).message).toBe('Could not reach GitHub for GET /x.')
    const m = setup(json(502, {}), json(404, { message: 'Not Found' }))
    const mixed = await failureOf(() => request('GET', '/x', undefined, m.options))
    expect((mixed as Error).message).toBe('GitHub answered 404 to GET /x: Not Found.')
  })

  it('a POST that gets a 404 has no such line', async () => {
    const t = setup(json(404, { message: 'Not Found' }))
    const err = await failureOf(() => request('POST', '/x', { a: 1 }, t.options))
    expectApiError(err, {
      status: 404,
      method: 'POST',
      path: '/x',
      tries: 1,
      message: 'GitHub answered 404 to POST /x: Not Found.',
    })
  })

  it('a POST whose 201 body is not JSON has no such line', async () => {
    const t = setup(text(201, '<html>created</html>'))
    const err = await failureOf(() => request('POST', '/x', { a: 1 }, t.options))
    expectApiError(err, {
      status: 201,
      method: 'POST',
      path: '/x',
      tries: 1,
      message: 'GitHub sent a body that is not JSON for POST /x.',
    })
  })

  it('a PUT that gets a 502 then a 200 that is not JSON: status 200, not-JSON message and the line', async () => {
    const t = setup(json(502, {}), text(200, '<html>ok</html>'))
    const err = await failureOf(() => request('PUT', '/x', { a: 1 }, t.options))
    expectApiError(err, {
      status: 200,
      method: 'PUT',
      path: '/x',
      tries: 2,
      message: `GitHub sent a body that is not JSON for PUT /x.${MAY}`,
    })
  })
})

describe('item 4: rate limits', () => {
  const capMessage = (method: HttpMethod, path: string): string =>
    `GitHub rate limit on ${method} ${path}: the wait is not under 5 minutes.`

  it('a 403 with x-ratelimit-remaining: 0 and a reset 30 s after now waits 31000 ms once', async () => {
    const t = setup(
      limit(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW_S + 30) }),
      json(200, { id: 1 }),
    )
    const result = await request('GET', '/x', undefined, t.options)
    expect(result.status).toBe(200)
    expect(result.data).toEqual({ id: 1 })
    expect(t.fetch).toHaveBeenCalledTimes(2)
    expect(t.waits()).toEqual([31000])
  })

  it('a reset in the past waits only the extra second', async () => {
    const t = setup(
      limit(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW_S - 10) }),
      json(200, {}),
    )
    await request('GET', '/x', undefined, t.options)
    expect(t.waits()).toEqual([1000])
  })

  it.each([403, 429])('a %i with retry-after: 30 waits 30000 ms', async (status) => {
    const t = setup(limit(status, { 'retry-after': '30' }), json(200, {}))
    await expect(request('GET', '/x', undefined, t.options)).resolves.toMatchObject({ status: 200 })
    expect(t.waits()).toEqual([30000])
  })

  it('a 429 with no rate-limit header waits 60000 ms', async () => {
    const t = setup(limit(429, {}), json(200, {}))
    await request('GET', '/x', undefined, t.options)
    expect(t.waits()).toEqual([60000])
  })

  it('a 403 with x-ratelimit-remaining: 0 and no reset waits 60000 ms', async () => {
    const t = setup(limit(403, { 'x-ratelimit-remaining': '0' }), json(200, {}))
    await request('GET', '/x', undefined, t.options)
    expect(t.waits()).toEqual([60000])
  })

  it('retry-after: 299 waits 299000 ms', async () => {
    const t = setup(limit(429, { 'retry-after': '299' }), json(200, {}))
    await request('GET', '/x', undefined, t.options)
    expect(t.waits()).toEqual([299000])
  })

  it('a reset 299 s after now waits 300000 ms: the extra second comes after the cap check', async () => {
    const t = setup(
      limit(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW_S + 299) }),
      json(200, {}),
    )
    await request('GET', '/x', undefined, t.options)
    expect(t.waits()).toEqual([300000])
  })

  it.each([
    ['a 429 with retry-after: 300', 429, { 'retry-after': '300' }],
    ['a 403 with retry-after: 300', 403, { 'retry-after': '300' }],
    [
      'a reset 300 s after now',
      403,
      { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW_S + 300) },
    ],
    [
      'a 429 with a reset 3600 s after now',
      429,
      { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW_S + 3600) },
    ],
    ['retry-after: 99999999999999999999999', 429, { 'retry-after': '99999999999999999999999' }],
  ] as const)('%s fails at once with no sleep', async (_name, status, headers) => {
    const t = setup(limit(status, headers), json(200, {}))
    const err = await failureOf(() => request('GET', '/repos/o/r', undefined, t.options))
    expectApiError(err, {
      status,
      method: 'GET',
      path: '/repos/o/r',
      tries: 1,
      message: capMessage('GET', '/repos/o/r'),
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('the cap message names the method: a POST with retry-after: 300', async () => {
    const t = setup(limit(429, { 'retry-after': '300' }))
    const err = await failureOf(() => request('POST', '/x', { a: 1 }, t.options))
    expectApiError(err, {
      status: 429,
      method: 'POST',
      path: '/x',
      tries: 1,
      message: capMessage('POST', '/x'),
    })
  })

  it('five 429s with retry-after: 1: 5 fetches, four waits of 1000, then the plain message', async () => {
    const t = setup(
      limit(429, { 'retry-after': '1' }),
      limit(429, { 'retry-after': '1' }),
      limit(429, { 'retry-after': '1' }),
      limit(429, { 'retry-after': '1' }),
      limit(429, { 'retry-after': '1' }),
    )
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expectApiError(err, {
      status: 429,
      method: 'GET',
      path: '/x',
      tries: 5,
      message: 'GitHub answered 429 to GET /x: API rate limit exceeded for user ID 1.',
    })
    expect(t.fetch).toHaveBeenCalledTimes(5)
    expect(t.waits()).toEqual([1000, 1000, 1000, 1000])
  })

  it('retry-after wins over x-ratelimit-reset', async () => {
    const t = setup(
      limit(403, {
        'retry-after': '5',
        'x-ratelimit-remaining': '0',
        'x-ratelimit-reset': String(NOW_S + 30),
      }),
      json(200, {}),
    )
    await request('GET', '/x', undefined, t.options)
    expect(t.waits()).toEqual([5000])
  })

  it('a 403 with none of the headers fails at once: not a limit', async () => {
    const t = setup(json(403, { message: 'Resource not accessible by integration' }), json(200, {}))
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expectApiError(err, {
      status: 403,
      method: 'GET',
      path: '/x',
      tries: 1,
      message: 'GitHub answered 403 to GET /x: Resource not accessible by integration.',
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('a 403 with x-ratelimit-remaining above 0 and a reset fails at once', async () => {
    const t = setup(
      json(
        403,
        { message: 'Forbidden' },
        { 'x-ratelimit-remaining': '4999', 'x-ratelimit-reset': String(NOW_S + 30) },
      ),
      json(200, {}),
    )
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expect((err as GitHubApiError).status).toBe(403)
    expect((err as GitHubApiError).tries).toBe(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('a 5xx with retry-after is a 5xx: it waits the backoff, not retry-after', async () => {
    const t = setup(json(503, {}, { 'retry-after': '30' }), json(200, {}))
    await request('GET', '/x', undefined, t.options)
    expect(t.waits()).toEqual([2000])
  })

  it.each([
    ['a 429 with retry-after: 1', limit(429, { 'retry-after': '1' }), 1000],
    ['a 403 with x-ratelimit-remaining: 0', limit(403, { 'x-ratelimit-remaining': '0' }), 60000],
  ] as const)('a rate-limited POST is retried: %s', async (_name, answer, wait) => {
    const t = setup(answer, json(201, { number: 3 }))
    const result = await request('POST', '/repos/o/r/issues', { title: 't' }, t.options)
    expect(result.status).toBe(201)
    expect(t.fetch).toHaveBeenCalledTimes(2)
    expect(t.waits()).toEqual([wait])
  })

  it('a rate-limited POST that runs out of tries has no "may have gone through" line', async () => {
    const t = setup(
      limit(429, { 'retry-after': '1' }),
      limit(429, { 'retry-after': '1' }),
      limit(429, { 'retry-after': '1' }),
      limit(429, { 'retry-after': '1' }),
      limit(429, { 'retry-after': '1' }),
    )
    const err = await failureOf(() => request('POST', '/x', { a: 1 }, t.options))
    expectApiError(err, {
      status: 429,
      method: 'POST',
      path: '/x',
      tries: 5,
      message: 'GitHub answered 429 to POST /x: API rate limit exceeded for user ID 1.',
    })
  })

  it('rate-limit waits and 5xx retries share the 4 retries', async () => {
    const t = setup(
      json(502, {}),
      limit(429, { 'retry-after': '1' }),
      json(502, {}),
      json(502, {}),
      json(502, {}),
    )
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expectApiError(err, {
      status: 502,
      method: 'GET',
      path: '/x',
      tries: 5,
      message: 'GitHub answered 502 to GET /x.',
    })
    expect(t.fetch).toHaveBeenCalledTimes(5)
    expect(t.waits()).toEqual([2000, 1000, 8000, 16000])
  })

  it('a 429 with retry-after: abc waits 60000 ms', async () => {
    const t = setup(limit(429, { 'retry-after': 'abc' }), json(200, {}))
    await request('GET', '/x', undefined, t.options)
    expect(t.waits()).toEqual([60000])
  })

  it('a 429 with retry-after: -5 or 1e3 waits 60000 ms: not digits', async () => {
    const t = setup(
      limit(429, { 'retry-after': '-5' }),
      limit(429, { 'retry-after': '1e3' }),
      json(200, {}),
    )
    await request('GET', '/x', undefined, t.options)
    expect(t.waits()).toEqual([60000, 60000])
  })

  it('a 403 with retry-after: 1.5 and nothing else fails at once', async () => {
    const t = setup(json(403, { message: 'Forbidden' }, { 'retry-after': '1.5' }), json(200, {}))
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expectApiError(err, {
      status: 403,
      method: 'GET',
      path: '/x',
      tries: 1,
      message: 'GitHub answered 403 to GET /x: Forbidden.',
    })
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('a 403 with x-ratelimit-remaining: 0 and x-ratelimit-reset: soon waits 60000 ms', async () => {
    const t = setup(
      limit(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': 'soon' }),
      json(200, {}),
    )
    await request('GET', '/x', undefined, t.options)
    expect(t.waits()).toEqual([60000])
  })

  it('the cap holds on the last try: four 502s then a 429 with retry-after: 300', async () => {
    const t = setup(
      json(502, {}),
      json(502, {}),
      json(502, {}),
      json(502, {}),
      limit(429, { 'retry-after': '300' }),
    )
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expectApiError(err, {
      status: 429,
      method: 'GET',
      path: '/x',
      tries: 5,
      message: capMessage('GET', '/x'),
    })
    expect(t.waits()).toEqual([2000, 4000, 8000, 16000])
  })

  it('the constants hold the cap and the default wait', () => {
    expect(MAX_RATE_LIMIT_WAIT_MS).toBe(300000)
    expect(DEFAULT_RATE_LIMIT_WAIT_MS).toBe(60000)
  })
})

describe('item 5: errors', () => {
  it('a 404 gives a GitHubApiError with every field, no cause and no retry', async () => {
    const t = setup(
      json(404, { message: 'Not Found', documentation_url: 'https://docs.github.com' }),
    )
    const err = await failureOf(() => request('GET', '/repos/o/r/issues/9', undefined, t.options))
    expectApiError(err, {
      status: 404,
      method: 'GET',
      path: '/repos/o/r/issues/9',
      tries: 1,
      message: 'GitHub answered 404 to GET /repos/o/r/issues/9: Not Found.',
    })
    expect((err as GitHubApiError).name).toBe('HydraError')
    expect(err).toBeInstanceOf(core.HydraError)
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it.each([
    ['a body with no message', json(400, { documentation_url: 'https://docs.github.com' })],
    ['an empty object', json(400, {})],
    ['a message that is a number', json(400, { message: 42 })],
    ['a message that is null', json(400, { message: null })],
    ['a message that is an object', json(400, { message: { text: 'Bad' } })],
    ['a message that is an array', json(400, { message: ['Bad'] })],
    ['a JSON array', json(400, [{ message: 'Bad' }])],
    ['a JSON string', json(400, 'Bad')],
    ['JSON null', text(400, 'null')],
    ['a body that is not JSON', text(400, '<html>Bad</html>')],
    ['an empty body', empty(400)],
    ['an empty message', json(400, { message: '' })],
    ['a blank message', json(400, { message: ' \n\t ' })],
  ] as const)('%s gives the line with no message', async (_name, answer) => {
    const t = setup(answer)
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expectApiError(err, {
      status: 400,
      method: 'GET',
      path: '/x',
      tries: 1,
      message: 'GitHub answered 400 to GET /x.',
    })
  })

  it('a body {} while Object.prototype.message is set gives the line with no message', async () => {
    const t = setup(json(400, {}))
    Object.defineProperty(Object.prototype, 'message', {
      value: 'From the prototype',
      configurable: true,
      writable: true,
      enumerable: false,
    })
    let err: unknown
    try {
      err = await failureOf(() => request('GET', '/x', undefined, t.options))
    } finally {
      delete (Object.prototype as { message?: unknown }).message
    }
    expect(Object.prototype).not.toHaveProperty('message')
    expectApiError(err, {
      status: 400,
      method: 'GET',
      path: '/x',
      tries: 1,
      message: 'GitHub answered 400 to GET /x.',
    })
  })

  it('a message with line breaks is folded to one line', async () => {
    const t = setup(
      json(422, { message: 'Validation Failed\n  field: title\r\nis missing\u2028end' }),
    )
    const err = await failureOf(() => request('POST', '/x', { a: 1 }, t.options))
    expectApiError(err, {
      status: 422,
      method: 'POST',
      path: '/x',
      tries: 1,
      message: 'GitHub answered 422 to POST /x: Validation Failed field: title is missing end.',
    })
  })

  it('a long message is cut to 200 code points', async () => {
    const t = setup(json(400, { message: 'a'.repeat(300) }))
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expect((err as Error).message).toBe(`GitHub answered 400 to GET /x: ${'a'.repeat(200)}.`)
  })

  it('the cut leaves no trailing space before the period', async () => {
    const t = setup(json(400, { message: `${'a'.repeat(199)} ${'b'.repeat(50)}` }))
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expect((err as Error).message).toBe(`GitHub answered 400 to GET /x: ${'a'.repeat(199)}.`)
  })

  it('the text is trimmed again after the cut: a tab at the cut goes too', async () => {
    const t = setup(json(400, { message: `${'a'.repeat(199)}\tbbb` }))
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expect((err as Error).message).toBe(`GitHub answered 400 to GET /x: ${'a'.repeat(199)}.`)
  })

  it('the cut counts code points and does not split a surrogate pair', async () => {
    const t = setup(json(400, { message: `${'a'.repeat(199)}\u{1F600}bbb` }))
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expect((err as Error).message).toBe(
      `GitHub answered 400 to GET /x: ${'a'.repeat(199)}\u{1F600}.`,
    )
    const all = setup(json(400, { message: '\u{1F600}'.repeat(250) }))
    const allErr = await failureOf(() => request('GET', '/x', undefined, all.options))
    expect((allErr as Error).message).toBe(
      `GitHub answered 400 to GET /x: ${'\u{1F600}'.repeat(200)}.`,
    )
  })

  it('a 401 with Bad credentials. gives one period', async () => {
    const t = setup(json(401, { message: 'Bad credentials.' }))
    const err = await failureOf(() => request('GET', '/user', undefined, t.options))
    expectApiError(err, {
      status: 401,
      method: 'GET',
      path: '/user',
      tries: 1,
      message: 'GitHub answered 401 to GET /user: Bad credentials.',
    })
  })

  it('trailing periods and spaces are dropped', async () => {
    const t = setup(json(400, { message: 'Not Found. . ' }))
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expect((err as Error).message).toBe('GitHub answered 400 to GET /x: Not Found.')
  })

  it.each(['...', '.', '. . .'])(
    'a message of only periods (%j) gives the line with no message',
    async (message) => {
      const t = setup(json(400, { message }))
      const err = await failureOf(() => request('GET', '/x', undefined, t.options))
      expect((err as Error).message).toBe('GitHub answered 400 to GET /x.')
    },
  )

  it('a 301 fails at once: no redirect is followed', async () => {
    const t = setup(
      empty(301, { location: 'https://api.github.com/repositories/1' }),
      json(200, {}),
    )
    const err = await failureOf(() => request('GET', '/repos/o/old', undefined, t.options))
    expectApiError(err, {
      status: 301,
      method: 'GET',
      path: '/repos/o/old',
      tries: 1,
      message: 'GitHub answered 301 to GET /repos/o/old.',
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('a 422 fails at once', async () => {
    const t = setup(json(422, { message: 'Validation Failed' }), json(200, {}))
    const err = await failureOf(() => request('PATCH', '/x', { a: 1 }, t.options))
    expectApiError(err, {
      status: 422,
      method: 'PATCH',
      path: '/x',
      tries: 1,
      message: 'GitHub answered 422 to PATCH /x: Validation Failed.',
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('tries counts the tries sent: 1, 5 and 5', async () => {
    const one = setup(json(404, {}))
    expect(
      ((await failureOf(() => request('GET', '/x', undefined, one.options))) as GitHubApiError)
        .tries,
    ).toBe(1)
    const five = setup(json(500, {}), json(500, {}), json(500, {}), json(500, {}), json(500, {}))
    expect(
      ((await failureOf(() => request('GET', '/x', undefined, five.options))) as GitHubApiError)
        .tries,
    ).toBe(5)
    const net = setup(netError(), netError(), netError(), netError(), netError())
    expect(
      ((await failureOf(() => request('GET', '/x', undefined, net.options))) as GitHubApiError)
        .tries,
    ).toBe(5)
  })

  it('a 200 with a body that is not JSON fails with status 200 and tries 1', async () => {
    const t = setup(text(200, '<html>not json</html>'), json(200, {}))
    const err = await failureOf(() => request('GET', '/x', undefined, t.options))
    expectApiError(err, {
      status: 200,
      method: 'GET',
      path: '/x',
      tries: 1,
      message: 'GitHub sent a body that is not JSON for GET /x.',
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('a full URL that gets a 404 gives the path, not the URL', async () => {
    const t = setup(json(404, { message: 'Not Found' }))
    const err = await failureOf(() =>
      request('GET', 'https://api.github.com/x', undefined, t.options),
    )
    expectApiError(err, {
      status: 404,
      method: 'GET',
      path: '/x',
      tries: 1,
      message: 'GitHub answered 404 to GET /x: Not Found.',
    })
  })

  it('a full URL that gets a 502 first logs the path, not the URL', async () => {
    const t = setup(json(502, {}), json(404, { message: 'Not Found' }))
    const err = await failureOf(() =>
      request('GET', 'https://api.github.com/x', undefined, t.options),
    )
    expect((err as GitHubApiError).path).toBe('/x')
    expect(t.lines()).toEqual(['GitHub GET /x: answered 502. Retry 1 of 4 in 2 s.'])
    expect(t.lines().join('\n')).not.toContain('https://')
  })
})

describe('item 6: input checks', () => {
  /** Runs request with bad input and checks the TypeError, and that neither token nor fetch ran. */
  async function expectRefused(method: unknown, path: unknown, body?: unknown): Promise<void> {
    const t = setup(json(200, {}))
    const err = await failureOf(() =>
      request(method as HttpMethod, path as string, body, t.options),
    )
    expectTypeError(err)
    expect(t.token).not.toHaveBeenCalled()
    expect(t.fetch).not.toHaveBeenCalled()
  }

  it.each([
    ['get', 'get'],
    ['HEAD', 'HEAD'],
    ['an empty string', ''],
    ['a number', 42],
    ['undefined', undefined],
    ['null', null],
    ['OPTIONS', 'OPTIONS'],
    ['GET with a space', 'GET '],
    ['a marker', 'PROBE7'],
    ['constructor', 'constructor'],
    ['__proto__', '__proto__'],
    ['toString', 'toString'],
  ])('a method that is not in HTTP_METHODS: %s', async (_name, method) => {
    await expectRefused(method, '/x')
  })

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a number', 42],
    ['a URL object', new URL(`https://api.github.com/${PROBE}`)],
    ['an empty string', ''],
    ['no leading slash', `repos/${PROBE}`],
    ['a leading //', `//${PROBE}/x`],
    ['a space', `/repos/${PROBE} x`],
    ['a tab', `/repos/${PROBE}\tx`],
    ['a line feed', `/repos/${PROBE}\nx`],
    ['a carriage return', `/repos/${PROBE}\rx`],
    ['a NUL', `/repos/${PROBE}\u0000x`],
    ['a DEL', `/repos/${PROBE}\u007fx`],
    ['a non-ASCII letter', `/repos/${PROBE}\u00e9`],
    ['a no-break space', `/repos/${PROBE}\u00a0x`],
    ['a line separator', `/repos/${PROBE}\u2028x`],
    ['an emoji', `/repos/${PROBE}\u{1F600}`],
    ['another host', `https://example.com/${PROBE}`],
    ['a lookalike host', `https://api.github.com.example.com/${PROBE}`],
    ['a user-info lookalike', `https://api.github.com@example.com/${PROBE}`],
    ['http', `http://api.github.com/${PROBE}`],
    ['the host with no path', 'https://api.github.com'],
    ['the host then //', `https://api.github.com//${PROBE}`],
    ['the host in upper case', `HTTPS://API.GITHUB.COM/${PROBE}`],
    ['a full URL with a space', `https://api.github.com/${PROBE} x`],
  ])('a bad path: %s', async (_name, path) => {
    await expectRefused('GET', path)
  })

  it.each([
    ['null', null],
    ['an empty object', {}],
    ['an empty array', []],
    ['a string', PROBE],
    ['zero', 0],
    ['false', false],
  ])('a GET with a body: %s', async (_name, body) => {
    await expectRefused('GET', '/x', body)
  })

  it('a bad path is refused for each method', async () => {
    for (const method of HTTP_METHODS) {
      await expectRefused(method, `https://example.com/${PROBE}`, method === 'GET' ? undefined : {})
    }
  })

  const cycle: Record<string, unknown> = {}
  cycle[PROBE] = cycle

  it.each([
    ['a BigInt', 1n],
    ['an object with a BigInt', { [PROBE]: 7n }],
    ['a cycle', cycle],
    ['a function', function probe7(): void {}],
    ['a symbol', Symbol(PROBE)],
    ['a toJSON that gives undefined', { toJSON: (): undefined => undefined }],
  ])('a body JSON.stringify cannot take: %s', async (_name, body) => {
    await expectRefused('POST', '/x', body)
  })

  it.each(['DELETE', 'PUT'] as const)(
    'a %s with no body sends no body and no Content-Type',
    async (method) => {
      const t = setup(empty(204))
      await request(method, '/x', undefined, t.options)
      const { init } = sent(t.fetch)
      expect(init.body ?? null).toBeNull()
      expect(headersOf(init)).toEqual(BASE_HEADERS)
    },
  )

  it('a PATCH with null sends the text null with Content-Type', async () => {
    const t = setup(json(200, {}))
    await request('PATCH', '/x', null, t.options)
    const { init } = sent(t.fetch)
    expect(init.body).toBe('null')
    expect(headersOf(init)).toEqual({ ...BASE_HEADERS, 'content-type': 'application/json' })
  })

  it('a path with every visible ASCII character but space is taken', async () => {
    const t = setup(json(200, {}))
    const path = '/a-z_A.Z~0!$&\'()*+,;=:@%20?q=[x]{y}|\\^`"<>#'
    await request('GET', path, undefined, t.options)
    expect(sent(t.fetch).url).toBe(`https://api.github.com${path}`)
  })
})

describe('item 7: the token', () => {
  it('with no token option, getToken gives the token from GITHUB_TOKEN', async () => {
    vi.stubEnv('GITHUB_TOKEN', 'test-token-env-1')
    vi.stubEnv('GH_TOKEN', 'test-token-env-2')
    clearTokenCache()
    const t = setup(json(200, {}))
    const { fetch, sleep, now } = t.options
    await request('GET', '/x', undefined, { fetch, sleep, now })
    expect(headersOf(sent(t.fetch).init).authorization).toBe('Bearer test-token-env-1')
  })

  it('a token option that rejects with the no-token error: the same error, no fetch', async () => {
    const noToken = new HydraError('GITHUB_ERROR', NO_TOKEN_MESSAGE)
    const t = setup(json(200, {}))
    const token = vi.fn<() => Promise<string>>(() => Promise.reject(noToken))
    const err = await failureOf(() => request('GET', '/x', undefined, { ...t.options, token }))
    expect(err).toBe(noToken)
    expect(err).not.toBeInstanceOf(GitHubApiError)
    expect(t.fetch).not.toHaveBeenCalled()
  })

  it('findToken with no source gives its no-token error through request', async () => {
    const t = setup(json(200, {}))
    const token = (): Promise<string> =>
      findToken({ env: {}, ghToken: () => Promise.resolve(null) })
    const err = await failureOf(() => request('GET', '/x', undefined, { ...t.options, token }))
    expect(err).toBeInstanceOf(HydraError)
    expect((err as HydraError).code).toBe('GITHUB_ERROR')
    expect((err as HydraError).message).toBe(NO_TOKEN_MESSAGE)
    expect(t.fetch).not.toHaveBeenCalled()
  })

  it.each([
    ['a line feed', 'test-token-secret-7\nx'],
    ['a carriage return', 'test-token-secret-7\rx'],
    ['a tab', 'test-token-secret-7\tx'],
    ['a space', 'test-token-secret-7 x'],
    ['a NUL', 'test-token-secret-7\u0000x'],
    ['an escape', 'test-token-secret-7\u001bx'],
    ['a DEL', 'test-token-secret-7\u007fx'],
    ['a non-ASCII letter', 'test-token-secret-7\u00e9'],
    ['a char above U+00FF', 'test-token-secret-7\u20ac'],
    ['a line separator', 'test-token-secret-7\u2028x'],
  ])('a token with %s throws the bad-token error, with no fetch', async (_name, value) => {
    const t = setup(json(200, {}))
    const err = await failureOf(() =>
      request('POST', '/repos/o/r/issues', { a: 1 }, { ...t.options, token: tokenGives(value) }),
    )
    expectApiError(err, {
      status: null,
      method: 'POST',
      path: '/repos/o/r/issues',
      tries: 0,
      message: BAD_TOKEN_MESSAGE,
    })
    const error = err as Error
    expect(String(error.stack)).not.toContain('secret-7')
    expect(inspect(error, { depth: 10, showHidden: true })).not.toContain('secret-7')
    expect(t.fetch).not.toHaveBeenCalled()
  })

  it('the bad-token error uses the path after the URL prefix', async () => {
    const t = setup(json(200, {}))
    const err = await failureOf(() =>
      request('GET', 'https://api.github.com/x', undefined, {
        ...t.options,
        token: tokenGives('test-token 1'),
      }),
    )
    expectApiError(err, {
      status: null,
      method: 'GET',
      path: '/x',
      tries: 0,
      message: BAD_TOKEN_MESSAGE,
    })
  })

  it('a fetch error that holds the token does not reach the final error or the log', async () => {
    const secret = 'test-token-secret-9'
    const leak = (): Error =>
      Object.assign(new TypeError(`fetch failed: Authorization: Bearer ${secret}`), {
        cause: new Error(`header ${secret}`),
        headers: { authorization: `Bearer ${secret}` },
      })
    const t = setup(leak(), leak(), leak(), leak(), leak())
    const err = await failureOf(() =>
      request('GET', '/x', undefined, { ...t.options, token: tokenGives(secret) }),
    )
    expectApiError(err, {
      status: null,
      method: 'GET',
      path: '/x',
      tries: 5,
      message: 'Could not reach GitHub for GET /x.',
    })
    const error = err as Error
    expect(error.message).not.toContain(secret)
    expect(error.cause).toBeUndefined()
    expect(String(error.stack)).not.toContain(secret)
    expect(inspect(error, { depth: 10, showHidden: true })).not.toContain(secret)
    expect(t.lines()).toHaveLength(4)
    expect(t.lines().join('\n')).not.toContain(secret)
  })

  it('a POST whose fetch error holds the token does not leak it either', async () => {
    const secret = 'test-token-secret-9'
    const t = setup(new TypeError(`fetch failed for Bearer ${secret}`))
    const err = await failureOf(() =>
      request('POST', '/x', { a: 1 }, { ...t.options, token: tokenGives(secret) }),
    )
    expect((err as Error).message).toBe(`Could not reach GitHub for POST /x.${MAY}`)
    expect(inspect(err, { depth: 10, showHidden: true })).not.toContain(secret)
  })
})

describe('item 8: logging', () => {
  it('a 502 then a 200 logs one line', async () => {
    const t = setup(json(502, {}), json(200, {}))
    await request('GET', '/x', undefined, t.options)
    expect(t.lines()).toEqual(['GitHub GET /x: answered 502. Retry 1 of 4 in 2 s.'])
  })

  it('a rejecting fetch then a 200 logs a network error', async () => {
    const t = setup(netError(), json(200, {}))
    await request('GET', '/x', undefined, t.options)
    expect(t.lines()).toEqual(['GitHub GET /x: network error. Retry 1 of 4 in 2 s.'])
  })

  it('a body read that throws then a 200 logs a network error', async () => {
    const t = setup(brokenBody(200), json(200, {}))
    await request('GET', '/x', undefined, t.options)
    expect(t.lines()).toEqual(['GitHub GET /x: network error. Retry 1 of 4 in 2 s.'])
  })

  it('a 429 with retry-after: 1 then a 200 logs a rate limit', async () => {
    const t = setup(limit(429, { 'retry-after': '1' }), json(200, {}))
    await request('GET', '/x', undefined, t.options)
    expect(t.lines()).toEqual(['GitHub GET /x: rate limit. Retry 1 of 4 in 1 s.'])
  })

  it('a 403 rate limit logs a rate limit, not the status', async () => {
    const t = setup(
      limit(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW_S + 30) }),
      json(200, {}),
    )
    await request('POST', '/x', { a: 1 }, t.options)
    expect(t.lines()).toEqual(['GitHub POST /x: rate limit. Retry 1 of 4 in 31 s.'])
  })

  it('the seconds are rounded up: now 400 ms past a second, a reset 30 s after it', async () => {
    const t = setup(
      limit(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW_S + 30) }),
      json(200, {}),
    )
    await request('GET', '/x', undefined, { ...t.options, now: () => NOW + 400 })
    expect(t.waits()).toEqual([30600])
    expect(t.lines()).toEqual(['GitHub GET /x: rate limit. Retry 1 of 4 in 31 s.'])
  })

  it('five 5xx answers log four lines, n from 1 to 4, and none after the last try', async () => {
    const t = setup(json(500, {}), json(502, {}), json(503, {}), json(504, {}), json(500, {}))
    await failureOf(() => request('GET', '/repos/o/r', undefined, t.options))
    expect(t.lines()).toEqual([
      'GitHub GET /repos/o/r: answered 500. Retry 1 of 4 in 2 s.',
      'GitHub GET /repos/o/r: answered 502. Retry 2 of 4 in 4 s.',
      'GitHub GET /repos/o/r: answered 503. Retry 3 of 4 in 8 s.',
      'GitHub GET /repos/o/r: answered 504. Retry 4 of 4 in 16 s.',
    ])
  })

  it('a mix of reasons logs each one', async () => {
    const t = setup(json(502, {}), limit(429, { 'retry-after': '1' }), netError(), json(200, {}))
    await request('PUT', '/x', { a: 1 }, t.options)
    expect(t.lines()).toEqual([
      'GitHub PUT /x: answered 502. Retry 1 of 4 in 2 s.',
      'GitHub PUT /x: rate limit. Retry 2 of 4 in 1 s.',
      'GitHub PUT /x: network error. Retry 3 of 4 in 8 s.',
    ])
  })

  it('a call with no retry logs nothing', async () => {
    const t = setup(json(404, { message: 'Not Found' }))
    await failureOf(() => request('GET', '/x', undefined, t.options))
    const ok = setup(json(200, {}))
    await request('GET', '/x', undefined, ok.options)
    expect(t.debug).not.toHaveBeenCalled()
    expect(ok.debug).not.toHaveBeenCalled()
  })

  it('no line holds the token', async () => {
    const secret = 'test-token-secret-8'
    const t = setup(
      json(502, {}),
      netError(`fetch failed ${secret}`),
      limit(429, { 'retry-after': '1' }),
      json(200, {}),
    )
    await request('GET', '/x', undefined, { ...t.options, token: tokenGives(secret) })
    expect(t.lines()).toHaveLength(3)
    for (const line of t.lines()) {
      expect(line).not.toContain(secret)
    }
  })

  it('with no log option, retries work and nothing is written', async () => {
    const t = setup(
      json(502, {}),
      netError(),
      limit(429, { 'retry-after': '1' }),
      json(200, { id: 1 }),
    )
    const { fetch, sleep, now, token } = t.options
    const result = await request('GET', '/x', undefined, { fetch, sleep, now, token })
    expect(result.data).toEqual({ id: 1 })
    expect(t.waits()).toEqual([2000, 4000, 1000])
    // The shared afterEach checks that stdout, stderr and the console were not used.
  })

  it('a failed call with no log writes nothing', async () => {
    const t = setup(netError(), netError(), netError(), netError(), netError())
    const { fetch, sleep, now, token } = t.options
    await failureOf(() => request('DELETE', '/x', undefined, { fetch, sleep, now, token }))
    expect(t.fetch).toHaveBeenCalledTimes(5)
  })
})

describe('item 9: the constants and the core exports', () => {
  it('the constants have their values', () => {
    expect(GITHUB_API_URL).toBe('https://api.github.com')
    expect(GITHUB_API_VERSION).toBe('2022-11-28')
    expect(USER_AGENT).toBe('hydraloop')
    expect(RETRY_DELAYS_MS).toEqual([2000, 4000, 8000, 16000])
    expect(MAX_RATE_LIMIT_WAIT_MS).toBe(300000)
    expect(DEFAULT_RATE_LIMIT_WAIT_MS).toBe(60000)
    expect(HTTP_METHODS).toEqual(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])
  })

  it('RETRY_DELAYS_MS and HTTP_METHODS are frozen', () => {
    expect(Object.isFrozen(RETRY_DELAYS_MS)).toBe(true)
    expect(Object.isFrozen(HTTP_METHODS)).toBe(true)
  })

  it('src/core/index.ts re-exports request, GitHubApiError and the constants', () => {
    expect(core.request).toBe(requestModule.request)
    expect(core.GitHubApiError).toBe(requestModule.GitHubApiError)
    expect(core.GITHUB_API_URL).toBe(requestModule.GITHUB_API_URL)
    expect(core.GITHUB_API_VERSION).toBe(requestModule.GITHUB_API_VERSION)
    expect(core.USER_AGENT).toBe(requestModule.USER_AGENT)
    expect(core.RETRY_DELAYS_MS).toBe(requestModule.RETRY_DELAYS_MS)
    expect(core.MAX_RATE_LIMIT_WAIT_MS).toBe(requestModule.MAX_RATE_LIMIT_WAIT_MS)
    expect(core.DEFAULT_RATE_LIMIT_WAIT_MS).toBe(requestModule.DEFAULT_RATE_LIMIT_WAIT_MS)
    expect(core.HTTP_METHODS).toBe(requestModule.HTTP_METHODS)
    expect(typeof core.request).toBe('function')
  })

  it('the core types are exported and the core request works', async () => {
    const t = setup(json(200, { id: 1 }))
    const options: core.RequestOptions = t.options
    const method: core.HttpMethod = 'GET'
    const result: core.GitHubResponse<{ id: number }> = await core.request(
      method,
      '/x',
      undefined,
      options,
    )
    expect(result.data).toEqual({ id: 1 })
  })

  it('a GitHubApiError built by hand has its fields', () => {
    const err = new GitHubApiError('GitHub answered 404 to GET /x.', {
      status: 404,
      method: 'GET',
      path: '/x',
      tries: 1,
    })
    expectApiError(err, {
      status: 404,
      method: 'GET',
      path: '/x',
      tries: 1,
      message: 'GitHub answered 404 to GET /x.',
    })
    expect(err.name).toBe('HydraError')
  })

  it('the older core exports are still there', () => {
    expect(typeof core.HydraError).toBe('function')
    expect(typeof core.getToken).toBe('function')
    expect(typeof core.clearTokenCache).toBe('function')
  })
})

describe('item 13: the defaults, with no network', () => {
  it('with no fetch option, the global fetch is read at the call', async () => {
    const first = fakeFetch(json(200, { n: 1 }))
    vi.stubGlobal('fetch', first)
    const options = {
      sleep: vi.fn<Sleep>(() => Promise.resolve()),
      now: () => NOW,
      token: tokenGives(),
    }
    const one = await request('GET', '/x', undefined, options)
    expect(one.data).toEqual({ n: 1 })
    expect(first).toHaveBeenCalledTimes(1)
    expect(sent(first).url).toBe('https://api.github.com/x')

    const second = fakeFetch(json(200, { n: 2 }))
    vi.stubGlobal('fetch', second)
    const two = await request('GET', '/x', undefined, options)
    expect(two.data).toEqual({ n: 2 })
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('with no sleep option, a 502 then a 200 resolves only after 2000 ms are advanced', async () => {
    vi.useFakeTimers()
    const fetch = fakeFetch(json(502, {}), json(200, { id: 1 }))
    let settled = false
    const pending = request('GET', '/x', undefined, {
      fetch,
      now: () => NOW,
      token: tokenGives(),
    }).then((result) => {
      settled = true
      return result
    })
    await vi.advanceTimersByTimeAsync(1999)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    // A sleep on real time would take 2 s more; waitFor gives up after 1 s.
    await vi.waitFor(
      () => {
        expect(settled).toBe(true)
      },
      { timeout: 1000, interval: 5 },
    )
    const result = await pending
    expect(result.status).toBe(200)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('with no now option, Date.now gives the time: a reset 30 s later sleeps 31000 ms', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    const t = setup(
      limit(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW_S + 30) }),
      json(200, {}),
    )
    const { fetch, sleep, token } = t.options
    const pending = request('GET', '/x', undefined, { fetch, sleep, token })
    await vi.advanceTimersByTimeAsync(0)
    const result = await pending
    expect(result.status).toBe(200)
    expect(t.waits()).toEqual([31000])
  })
})
