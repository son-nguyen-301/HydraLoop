// Acceptance tests for HL-303 items 1 to 9: paginate and parseLinkHeader. The cases come from
// .hydraloop/specs/HL-303/spec.md.
//
// No test calls the network, runs the real gh or waits for real time. Each call gets a fake
// fetch that gives a fresh Response per answer, a fake sleep that records its waits, a fixed
// now and a made-up token. Item 8 reaches the defaults only through vi.stubGlobal, vi.stubEnv
// and fake timers.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock, MockInstance } from 'vitest'
import * as core from '../../../src/core/index.js'
import { HydraError, clearTokenCache } from '../../../src/core/index.js'
import * as requestModule from '../../../src/core/github/request.js'
import {
  GitHubApiError,
  PAGE_SIZE,
  paginate,
  parseLinkHeader,
} from '../../../src/core/github/request.js'
import type { Fetch, PaginateOptions, Sleep } from '../../../src/core/github/request.js'

/** A fixed now on a whole second, in ms. */
const NOW = 1_800_000_000_000
/** The same now in seconds, as x-ratelimit-reset gives it. */
const NOW_S = NOW / 1000
const TOKEN = 'test-token-1'
/** A marker put in bad input, so a test can check that an error does not echo it. */
const PROBE = 'probe7'

/** The list URL of the spec's acceptance items. */
const U = 'https://api.github.com/repos/o/r/issues'
const PATH = '/repos/o/r/issues'

const PATH_MESSAGE =
  'paginate: path must start with one / (or https://api.github.com/) and hold only visible ASCII'
const PARAMS_MESSAGE = 'paginate: params must be a map of text, number or true/false values'
const LIMIT_MESSAGE = 'paginate: limit must be a whole number of 1 or more'

// One answer of the fake fetch: a function that builds a fresh Response (a body reads only
// once).
type Answer = () => Response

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

/** A fake fetch that gives the answers in order, then rejects. */
function fakeFetch(...answers: Answer[]): Mock<Fetch> {
  let next = 0
  return vi.fn<Fetch>(() => {
    const answer = answers[next]
    next += 1
    if (answer === undefined) {
      return Promise.reject(new Error('the fake fetch has no more answers'))
    }
    return Promise.resolve(answer())
  })
}

interface Setup {
  fetch: Mock<Fetch>
  sleep: Mock<Sleep>
  token: Mock<() => Promise<string>>
  debug: Mock<(message: string) => void>
  options: PaginateOptions
  /** The waits sleep got, in ms. */
  waits: () => number[]
  /** The debug lines, in order. */
  lines: () => string[]
  /** The URLs fetch got, in order. */
  urls: () => string[]
}

/** The fakes for one call: fetch with these answers, sleep, a fixed now, the token and a log. */
function setup(...answers: Answer[]): Setup {
  const fetch = fakeFetch(...answers)
  const sleep = vi.fn<Sleep>(() => Promise.resolve())
  const token = vi.fn<() => Promise<string>>(() => Promise.resolve(TOKEN))
  const debug = vi.fn<(message: string) => void>()
  return {
    fetch,
    sleep,
    token,
    debug,
    options: { fetch, sleep, now: () => NOW, token, log: { debug } },
    waits: () => sleep.mock.calls.map((call) => call[0]),
    lines: () => debug.mock.calls.map((call) => call[0]),
    urls: () => fetch.mock.calls.map((call) => call[0]),
  }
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

/** Items { n: from } to { n: to }. */
function items(from: number, to: number): { n: number }[] {
  const list: { n: number }[] = []
  for (let n = from; n <= to; n += 1) {
    list.push({ n })
  }
  return list
}

/** A Link header from [url, rel] pairs, as GitHub writes it. */
function link(...entries: [string, string][]): string {
  return entries.map(([url, rel]) => `<${url}>; rel="${rel}"`).join(', ')
}

const P1 = `${U}?state=open&per_page=100`
const P1_LINK = `${U}?state=open&per_page=100&page=1`
const P2 = `${U}?state=open&per_page=100&page=2`
const P3 = `${U}?state=open&per_page=100&page=3`

/** The 3 pages of item 1: 100, 100 and 37 items. */
function threePages(): Answer[] {
  return [
    json(200, items(1, 100), { link: link([P2, 'next'], [P3, 'last']) }),
    json(200, items(101, 200), {
      link: link([P3, 'next'], [P1_LINK, 'prev'], [P1_LINK, 'first'], [P3, 'last']),
    }),
    json(200, items(201, 237), { link: link([P2, 'prev'], [P1_LINK, 'first']) }),
  ]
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
  path: string
  tries: number
  message: string
}

/** Checks a GitHubApiError: a HydraError, GITHUB_ERROR, exit 21, method GET, these fields, no cause. */
function expectApiError(err: unknown, want: WantedError): void {
  expect(err).toBeInstanceOf(GitHubApiError)
  expect(err).toBeInstanceOf(HydraError)
  const error = err as GitHubApiError
  expect(error.code).toBe('GITHUB_ERROR')
  expect(error.exitCode).toBe(21)
  expect({
    status: error.status,
    method: error.method,
    path: error.path,
    tries: error.tries,
    message: error.message,
  }).toEqual({ ...want, method: 'GET' })
  expect(error.cause).toBeUndefined()
}

/** Checks a TypeError with this message that does not echo the marker. */
function expectTypeError(err: unknown, message: string): void {
  expect(err).toBeInstanceOf(TypeError)
  expect(err).not.toBeInstanceOf(HydraError)
  expect((err as Error).message).toBe(message)
  expect((err as Error).message.toLowerCase()).not.toContain(PROBE)
}

/** The entries of a Map as a plain list, for a clear diff. Order is not checked. */
function expectMap(value: unknown, want: [string, string][]): void {
  expect(value).toBeInstanceOf(Map)
  const map = value as Map<string, string>
  expect(map.size).toBe(want.length)
  expect(map).toEqual(new Map(want))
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

describe('item 1: 3 pages', () => {
  it('gives the 237 items in order after 3 GETs with the 4 headers, to the first URL then the next links', async () => {
    const t = setup(...threePages())
    const result = await paginate<{ n: number }>(PATH, { state: 'open' }, t.options)
    expect(result).toEqual(items(1, 237))
    expect(result).toHaveLength(237)
    expect(t.fetch).toHaveBeenCalledTimes(3)
    expect(t.urls()).toEqual([P1, P2, P3])
    for (const call of t.fetch.mock.calls) {
      expect(call[1].method).toBe('GET')
      expect(headersOf(call[1])).toEqual(BASE_HEADERS)
    }
    expect(t.sleep).not.toHaveBeenCalled()
  })
})

describe('item 2: the limit', () => {
  it.each([
    [1, 1, 1],
    [100, 100, 1],
    [101, 101, 2],
    [200, 200, 2],
    [201, 201, 3],
    [237, 237, 3],
    [1000, 237, 3],
  ])('limit %i on the 3 pages gives %i items after %i fetches', async (limit, count, fetches) => {
    const t = setup(...threePages())
    const result = await paginate(PATH, { state: 'open' }, { ...t.options, limit })
    expect(result).toEqual(items(1, count))
    expect(t.fetch).toHaveBeenCalledTimes(fetches)
    expect(t.urls()).toEqual([P1, P2, P3].slice(0, fetches))
  })

  it('one page of 5 with no Link and limit 10 gives 5 items after 1 fetch', async () => {
    const t = setup(json(200, items(1, 5)))
    const result = await paginate(PATH, undefined, { ...t.options, limit: 10 })
    expect(result).toEqual(items(1, 5))
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('once the limit is reached, the Link header is not read: a bad next link does not fail', async () => {
    const t = setup(
      json(200, items(1, 3), { link: '<https://example.com/x>; rel="next"' }),
      json(200, items(4, 6)),
    )
    const result = await paginate(PATH, undefined, { ...t.options, limit: 3 })
    expect(result).toEqual(items(1, 3))
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })
})

describe('item 3: the first URL', () => {
  it.each<[string, string, Record<string, string | number | boolean> | undefined, string]>([
    ['no params', PATH, undefined, `${U}?per_page=100`],
    [
      'state and labels',
      PATH,
      { state: 'open', labels: 'task,P0' },
      `${U}?state=open&labels=task%2CP0&per_page=100`,
    ],
    [
      'a query in the path, a param of the same name',
      `${PATH}?state=all&per_page=30`,
      { state: 'open' },
      `${U}?state=open&per_page=100`,
    ],
    ['per_page in the params', PATH, { per_page: 5 }, `${U}?per_page=100`],
    [
      'a number, a boolean and a space',
      PATH,
      { page: 3, draft: true, q: 'a b' },
      `${U}?page=3&draft=true&q=a+b&per_page=100`,
    ],
    [
      'a full URL',
      'https://api.github.com/repos/o/r/issues?state=closed',
      undefined,
      `${U}?state=closed&per_page=100`,
    ],
    ['a fragment', `${PATH}#top`, undefined, `${U}?per_page=100`],
    ['empty params', PATH, {}, `${U}?per_page=100`],
  ])('%s: %s with %o fetches %s', async (_name, path, params, url) => {
    const t = setup(json(200, []))
    const result = await paginate(path, params, t.options)
    expect(result).toEqual([])
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.urls()).toEqual([url])
  })
})

describe('item 4: parseLinkHeader', () => {
  const GH2 = 'https://api.github.com/repositories/1/issues?per_page=100&page=2'
  const GH5 = 'https://api.github.com/repositories/1/issues?per_page=100&page=5'

  it.each<[string, [string, string][]]>([
    [
      `<${GH2}>; rel="next", <${GH5}>; rel="last"`,
      [
        ['next', GH2],
        ['last', GH5],
      ],
    ],
    [
      '<https://api.github.com/x?labels=a,b&page=2>; rel="next"',
      [['next', 'https://api.github.com/x?labels=a,b&page=2']],
    ],
    ['<a>; title="x, y; rel=last"; rel="next"', [['next', 'a']]],
    ['<a>;rel=next', [['next', 'a']]],
    ['<a>; REL="Next"', [['next', 'a']]],
    [
      '<a>; rel="prev next"',
      [
        ['prev', 'a'],
        ['next', 'a'],
      ],
    ],
    ['<a>; rel="next", <b>; rel="next"', [['next', 'a']]],
    ['<a>; rel="next"; rel="last"', [['next', 'a']]],
    ['junk, <b>; rel="next"', [['next', 'b']]],
    ['<a>; rel="next", <b; rel="last"', [['next', 'a']]],
    ['<a>', []],
    ['<a>; rel=""', []],
    ['<a>; title="next"', []],
    ['<a>; rel="\\"next\\""', [['"next"', 'a']]],
    [
      '<a>; rel=next junk, <b>; rel=last',
      [
        ['next', 'a'],
        ['last', 'b'],
      ],
    ],
    ['<a> junk; rel=next', []],
  ])('%s', (header, want) => {
    expectMap(parseLinkHeader(header), want)
  })

  it('__proto__ and constructor are plain keys', () => {
    const map = parseLinkHeader('<a>; rel="__proto__", <b>; rel="constructor"')
    expectMap(map, [
      ['__proto__', 'a'],
      ['constructor', 'b'],
    ])
    expect(map.get('__proto__')).toBe('a')
    expect(map.get('constructor')).toBe('b')
    expect(Object.getPrototypeOf({})).toBe(Object.prototype)
    expect({}.constructor).toBe(Object)
  })

  it.each<[string, string, [string, string][]]>([
    ['spaces around =', '<a>; rel = next', [['next', 'a']]],
    ['tabs everywhere', '\t<a>\t;\trel\t=\t"next"', [['next', 'a']]],
    [
      'names split by a tab',
      '<a>; rel="prev\tnext"',
      [
        ['prev', 'a'],
        ['next', 'a'],
      ],
    ],
    ['an empty token rel', '<a>; rel=', []],
    ['only A-Z is folded', '<a>; rel="NE\u212AT"', [['ne\u212At', 'a']]],
    [
      'a space before the comma',
      '<a>; rel=next , <b>; rel=last',
      [
        ['next', 'a'],
        ['last', 'b'],
      ],
    ],
  ])('%s', (_name, header, want) => {
    expectMap(parseLinkHeader(header), want)
  })

  it.each<[string, unknown]>([
    ['null', null],
    ["''", ''],
    ['42', 42],
    ['undefined', undefined],
  ])('%s gives an empty Map and does not throw', (_name, value) => {
    expectMap(parseLinkHeader(value as string | null), [])
  })

  it('gives a new Map on each call', () => {
    const header = '<a>; rel="next"'
    const first = parseLinkHeader(header)
    const second = parseLinkHeader(header)
    expect(first).not.toBe(second)
    first.set('last', 'z')
    first.delete('next')
    expectMap(parseLinkHeader(header), [['next', 'a']])
    expectMap(second, [['next', 'a']])
    const none1 = parseLinkHeader(null)
    const none2 = parseLinkHeader(null)
    expect(none1).not.toBe(none2)
    none1.set('next', 'x')
    expectMap(parseLinkHeader(null), [])
    expectMap(parseLinkHeader(''), [])
  })

  it.each(['<', '>', ',', ';', '"', '\\', '<a>; rel=', '<a>;rel="', ' '])(
    'a header of 1,000,000 characters made of %j parses in under 1 second',
    (unit) => {
      const header = unit.repeat(Math.ceil(1_000_000 / unit.length)).slice(0, 1_000_000)
      expect(header).toHaveLength(1_000_000)
      const start = performance.now()
      const map = parseLinkHeader(header)
      const ms = performance.now() - start
      expect(map).toBeInstanceOf(Map)
      expect(ms).toBeLessThan(1000)
    },
  )
})

describe('item 5: next links', () => {
  const FIRST = `${U}?per_page=100`
  const FIRST_PATH = '/repos/o/r/issues?per_page=100'
  const PAGE2 = `${U}?per_page=100&page=2`
  const PAGE3 = `${U}?per_page=100&page=3`

  it('no Link header ends after 1 fetch', async () => {
    const t = setup(json(200, items(1, 2)), json(200, items(3, 4)))
    expect(await paginate(PATH, undefined, t.options)).toEqual(items(1, 2))
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('a Link with only prev, first and last ends', async () => {
    const t = setup(
      json(200, items(1, 2), {
        link: link([PAGE2, 'prev'], [FIRST, 'first'], [PAGE3, 'last']),
      }),
      json(200, items(3, 4)),
    )
    expect(await paginate(PATH, undefined, t.options)).toEqual(items(1, 2))
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('a next link with rel="Next" is followed', async () => {
    const t = setup(json(200, items(1, 2), { link: link([PAGE2, 'Next']) }), json(200, items(3, 4)))
    expect(await paginate(PATH, undefined, t.options)).toEqual(items(1, 4))
    expect(t.urls()).toEqual([FIRST, PAGE2])
  })

  it('an empty page with a next link is followed', async () => {
    const t = setup(json(200, [], { link: link([PAGE2, 'next']) }), json(200, [{ n: 1 }]))
    expect(await paginate(PATH, undefined, t.options)).toEqual([{ n: 1 }])
    expect(t.urls()).toEqual([FIRST, PAGE2])
  })

  it.each([
    'https://example.com/x',
    'http://api.github.com/x',
    'https://api.github.com.example.com/x',
    'https://api.github.com@example.com/x',
    'https://api.github.com//x',
    '/repos/o/r/issues?page=2',
    'https://api.github.com/x y',
    'https://api.github.com/\u00e9',
  ])('a next link to %j is refused, with no second fetch', async (next) => {
    const t = setup(json(200, items(1, 2), { link: `<${next}>; rel="next"` }), json(200, []))
    const err = await failureOf(() => paginate(PATH, undefined, t.options))
    expectApiError(err, {
      status: 200,
      path: FIRST_PATH,
      tries: 0,
      message: `GitHub sent a next link HydraLoop cannot follow for GET ${FIRST_PATH}.`,
    })
    const { message } = err as Error
    expect(message).not.toContain('example.com')
    expect(message).not.toContain(next)
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('a next link equal to the first URL is refused after 1 fetch', async () => {
    const t = setup(json(200, items(1, 2), { link: link([FIRST, 'next']) }), json(200, []))
    const err = await failureOf(() => paginate(PATH, undefined, t.options))
    expectApiError(err, {
      status: 200,
      path: FIRST_PATH,
      tries: 0,
      message: `GitHub sent a next link to a page already read for GET ${FIRST_PATH}.`,
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('a page 2 whose next link is page 2 again is refused after 2 fetches', async () => {
    const t = setup(
      json(200, items(1, 2), { link: link([PAGE2, 'next']) }),
      json(200, items(3, 4), { link: link([PAGE2, 'next']) }),
      json(200, []),
    )
    const err = await failureOf(() => paginate(PATH, undefined, t.options))
    expectApiError(err, {
      status: 200,
      path: '/repos/o/r/issues?per_page=100&page=2',
      tries: 0,
      message:
        'GitHub sent a next link to a page already read for GET /repos/o/r/issues?per_page=100&page=2.',
    })
    expect(t.fetch).toHaveBeenCalledTimes(2)
  })

  it('a page 3 whose next link is page 1 is refused after 3 fetches', async () => {
    const t = setup(
      json(200, items(1, 2), { link: link([PAGE2, 'next']) }),
      json(200, items(3, 4), { link: link([PAGE3, 'next']) }),
      json(200, items(5, 6), { link: link([FIRST, 'next']) }),
      json(200, []),
    )
    const err = await failureOf(() => paginate(PATH, undefined, t.options))
    expectApiError(err, {
      status: 200,
      path: '/repos/o/r/issues?per_page=100&page=3',
      tries: 0,
      message:
        'GitHub sent a next link to a page already read for GET /repos/o/r/issues?per_page=100&page=3.',
    })
    expect(t.fetch).toHaveBeenCalledTimes(3)
  })
})

describe('item 6: page errors', () => {
  const FIRST_PATH = '/repos/o/r/issues?per_page=100'
  const PAGE2 = `${U}?per_page=100&page=2`
  const PAGE2_PATH = '/repos/o/r/issues?per_page=100&page=2'
  const NOT_A_LIST = (path: string): string =>
    `GitHub sent a page that is not a list for GET ${path}.`

  it.each<[string, Answer]>([
    ['{}', json(200, {})],
    ['null', json(200, null)],
    ['an empty body', text(200, '')],
    ['"x"', json(200, 'x')],
    ['5', json(200, 5)],
  ])('a first page of %s is not a list', async (_name, answer) => {
    const t = setup(answer, json(200, []))
    const err = await failureOf(() => paginate(PATH, undefined, t.options))
    expectApiError(err, {
      status: 200,
      path: FIRST_PATH,
      tries: 0,
      message: NOT_A_LIST(FIRST_PATH),
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('a 204 first page is not a list, with status 204', async () => {
    const t = setup(empty(204))
    const err = await failureOf(() => paginate(PATH, undefined, t.options))
    expectApiError(err, {
      status: 204,
      path: FIRST_PATH,
      tries: 0,
      message: NOT_A_LIST(FIRST_PATH),
    })
  })

  it('a page 2 of { message: "x" } is not a list, with page 2 path', async () => {
    const t = setup(
      json(200, items(1, 2), { link: link([PAGE2, 'next']) }),
      json(200, { message: 'x' }),
    )
    const err = await failureOf(() => paginate(PATH, undefined, t.options))
    expectApiError(err, {
      status: 200,
      path: PAGE2_PATH,
      tries: 0,
      message: NOT_A_LIST(PAGE2_PATH),
    })
    expect(t.fetch).toHaveBeenCalledTimes(2)
  })

  it('a 404 on page 2 rejects with the request error', async () => {
    const t = setup(
      json(200, items(1, 2), { link: link([PAGE2, 'next']) }),
      json(404, {
        message: 'Not Found',
        documentation_url: 'https://docs.github.com/rest',
      }),
    )
    const err = await failureOf(() => paginate(PATH, undefined, t.options))
    expectApiError(err, {
      status: 404,
      path: PAGE2_PATH,
      tries: 1,
      message: `GitHub answered 404 to GET ${PAGE2_PATH}: Not Found.`,
    })
    expect(t.fetch).toHaveBeenCalledTimes(2)
  })

  it('a 502 then a 200 on page 2 gives all items after a 2000 ms sleep and 3 fetches', async () => {
    const t = setup(
      json(200, items(1, 2), { link: link([PAGE2, 'next']) }),
      json(502, {}),
      json(200, items(3, 4)),
    )
    expect(await paginate(PATH, undefined, t.options)).toEqual(items(1, 4))
    expect(t.waits()).toEqual([2000])
    expect(t.fetch).toHaveBeenCalledTimes(3)
    expect(t.urls()).toEqual([`${U}?per_page=100`, PAGE2, PAGE2])
  })

  it('a 429 with retry-after: 1 then a 200 on page 1 sleeps 1000 ms', async () => {
    const t = setup(
      json(429, { message: 'API rate limit exceeded for user ID 1.' }, { 'retry-after': '1' }),
      json(200, items(1, 2)),
    )
    expect(await paginate(PATH, undefined, t.options)).toEqual(items(1, 2))
    expect(t.waits()).toEqual([1000])
    expect(t.fetch).toHaveBeenCalledTimes(2)
  })
})

describe('item 7: input checks', () => {
  /** Runs paginate with bad input and checks the TypeError, and that no token or fetch ran. */
  async function expectRefused(
    message: string,
    path: unknown,
    params: unknown,
    limit?: unknown,
  ): Promise<void> {
    const t = setup(json(200, []))
    const options = { ...t.options, limit } as unknown as PaginateOptions
    const err = await failureOf(() =>
      paginate(path as string, params as Record<string, string>, options),
    )
    expectTypeError(err, message)
    expect(t.token).not.toHaveBeenCalled()
    expect(t.fetch).not.toHaveBeenCalled()
  }

  it.each<[string, unknown]>([
    ['undefined', undefined],
    ['null', null],
    ['42', 42],
    ["''", ''],
    ['repos/probe7', 'repos/probe7'],
    ['//probe7', '//probe7'],
    ['/probe7 x', '/probe7 x'],
    ['/probe7 and a line feed', '/probe7\n'],
    ['/\u00e9probe7', '/\u00e9probe7'],
    ['https://example.com/probe7', 'https://example.com/probe7'],
    ['https://api.github.com.example.com/probe7', 'https://api.github.com.example.com/probe7'],
    ['http://api.github.com/probe7', 'http://api.github.com/probe7'],
    ['https://api.github.com//probe7', 'https://api.github.com//probe7'],
    ['/.//probe7', '/.//probe7'],
    ['/a/..//probe7', '/a/..//probe7'],
    ['/%2e//probe7', '/%2e//probe7'],
    ['/..//probe7', '/..//probe7'],
    ['https://api.github.com/.//probe7', 'https://api.github.com/.//probe7'],
  ])('path %s is refused', async (_name, path) => {
    await expectRefused(PATH_MESSAGE, path, undefined)
  })

  it.each<[string, unknown]>([
    ['null', null],
    ['[]', []],
    ["'probe7'", 'probe7'],
    ['42', 42],
    ['{ probe7: null }', { probe7: null }],
    ['{ probe7: undefined }', { probe7: undefined }],
    ['{ probe7: {} }', { probe7: {} }],
    ['{ probe7: [] }', { probe7: [] }],
    ['{ probe7: NaN }', { probe7: NaN }],
    ['{ probe7: Infinity }', { probe7: Infinity }],
    ['{ probe7: 1n }', { probe7: 1n }],
    ["{ probe7: Symbol('probe7') }", { probe7: Symbol('probe7') }],
    ['{ probe7: () => 1 }', { probe7: () => 1 }],
  ])('params %s are refused', async (_name, params) => {
    await expectRefused(PARAMS_MESSAGE, PATH, params)
  })

  it.each<[string, unknown]>([
    ['0', 0],
    ['-1', -1],
    ['1.5', 1.5],
    ['NaN', NaN],
    ['Infinity', Infinity],
    ["'5'", '5'],
    ['2 ** 53', 2 ** 53],
    ['null', null],
  ])('limit %s is refused', async (_name, limit) => {
    await expectRefused(LIMIT_MESSAGE, PATH, undefined, limit)
  })

  it('a bad path wins over bad params and a bad limit', async () => {
    await expectRefused(PATH_MESSAGE, '//probe7', { probe7: null }, 0)
  })

  it('a path whose href starts with // wins over bad params and a bad limit', async () => {
    await expectRefused(PATH_MESSAGE, '/.//probe7', { probe7: null }, 0)
  })

  it('a path whose href starts with // wins over a bad limit', async () => {
    await expectRefused(PATH_MESSAGE, '/.//probe7', undefined, 0)
  })

  it('bad params win over a bad limit', async () => {
    await expectRefused(PARAMS_MESSAGE, PATH, { probe7: null }, 0)
  })

  it('a dot segment that leaves one / is taken: /./repos/o/r/issues fetches U?per_page=100', async () => {
    const t = setup(json(200, []))
    expect(await paginate('/./repos/o/r/issues', undefined, t.options)).toEqual([])
    expect(t.urls()).toEqual([`${U}?per_page=100`])
  })

  it('the largest safe integer is a valid limit', async () => {
    const t = setup(json(200, items(1, 2)))
    const result = await paginate(PATH, undefined, {
      ...t.options,
      limit: Number.MAX_SAFE_INTEGER,
    })
    expect(result).toEqual(items(1, 2))
  })

  it('only own enumerable string keys are read: inherited keys and symbol keys are skipped', async () => {
    const params = Object.create({ inherited: null }) as Record<string, string>
    params.state = 'open'
    Object.defineProperty(params, 'hidden', { value: null, enumerable: false })
    Object.defineProperty(params, Symbol('probe7'), { value: null, enumerable: true })
    const t = setup(json(200, []))
    expect(await paginate(PATH, params, t.options)).toEqual([])
    expect(t.urls()).toEqual([`${U}?state=open&per_page=100`])
  })

  it('params with no prototype are taken', async () => {
    const params = Object.assign(Object.create(null) as Record<string, string>, { state: 'open' })
    const t = setup(json(200, []))
    expect(await paginate(PATH, params, t.options)).toEqual([])
    expect(t.urls()).toEqual([`${U}?state=open&per_page=100`])
  })
})

describe('item 8: the options', () => {
  it('the token option is called once per page', async () => {
    const t = setup(...threePages())
    await paginate(PATH, { state: 'open' }, t.options)
    expect(t.token).toHaveBeenCalledTimes(3)
  })

  it('a log gets the retry line of a retried page', async () => {
    const t = setup(json(502, {}), json(200, items(1, 2)))
    expect(await paginate(PATH, undefined, t.options)).toEqual(items(1, 2))
    expect(t.lines()).toEqual([
      'GitHub GET /repos/o/r/issues?per_page=100: answered 502. Retry 1 of 4 in 2 s.',
    ])
  })

  it('now reaches request: a reset 30 s later on page 1 waits 31000 ms', async () => {
    const t = setup(
      json(
        403,
        { message: 'API rate limit exceeded for user ID 1.' },
        { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW_S + 30) },
      ),
      json(200, items(1, 2)),
    )
    expect(await paginate(PATH, undefined, t.options)).toEqual(items(1, 2))
    expect(t.waits()).toEqual([31000])
  })

  it('idempotent: false given at run time is not passed on: a 502 page is still retried', async () => {
    const t = setup(json(502, {}), json(200, items(1, 2)))
    const options = { ...t.options, idempotent: false }
    expect(await paginate(PATH, undefined, options)).toEqual(items(1, 2))
    expect(t.fetch).toHaveBeenCalledTimes(2)
    expect(t.waits()).toEqual([2000])
  })

  it('with no options at all, a one-page call works', async () => {
    vi.useFakeTimers()
    vi.stubEnv('GITHUB_TOKEN', 'test-token-env-1')
    vi.stubEnv('GH_TOKEN', 'test-token-env-2')
    const fetch = fakeFetch(json(200, items(1, 2)))
    vi.stubGlobal('fetch', fetch)
    expect(await paginate(PATH)).toEqual(items(1, 2))
    expect(fetch).toHaveBeenCalledTimes(1)
    const call = fetch.mock.calls[0]
    expect(call?.[0]).toBe(`${U}?per_page=100`)
    expect(call === undefined ? {} : headersOf(call[1])).toEqual({
      ...BASE_HEADERS,
      authorization: 'Bearer test-token-env-1',
    })
  })
})

describe('item 9: exports', () => {
  it('PAGE_SIZE is 100', () => {
    expect(PAGE_SIZE).toBe(100)
  })

  it('the core gives the same paginate, parseLinkHeader and PAGE_SIZE as request.ts', () => {
    expect(typeof paginate).toBe('function')
    expect(typeof parseLinkHeader).toBe('function')
    expect(core.paginate).toBe(paginate)
    expect(core.parseLinkHeader).toBe(parseLinkHeader)
    expect(core.PAGE_SIZE).toBe(PAGE_SIZE)
    expect(requestModule.paginate).toBe(paginate)
  })

  it('PaginateOptions, QueryParams and QueryValue are core types, and core.paginate works', async () => {
    const t = setup(json(200, items(1, 3)))
    const value: core.QueryValue = 'open'
    const flag: core.QueryValue = true
    const count: core.QueryValue = 2
    const params: core.QueryParams = { state: value, draft: flag, page: count }
    const options: core.PaginateOptions = { ...t.options, limit: 2 }
    const result: { n: number }[] = await core.paginate<{ n: number }>(PATH, params, options)
    expect(result).toEqual(items(1, 2))
    expect(t.urls()).toEqual([`${U}?state=open&draft=true&page=2&per_page=100`])
  })
})
