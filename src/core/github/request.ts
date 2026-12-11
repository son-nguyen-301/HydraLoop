// One REST call to api.github.com: the headers, retries with backoff, rate-limit waits, and
// GITHUB_ERROR on a failed answer. The token never goes to another host, never lands in a log
// line, and never rides along in an error. paginate reads a whole list through request, one page
// at a time, and follows only next links on the same host.
//
// Pure but for the defaults: the global fetch, a setTimeout sleep, Date.now and getToken.

import { HydraError } from '../errors.js'
import type { Logger } from '../log.js'
import { oneLine } from '../one-line.js'
import { getToken } from './token.js'

/** The only host. */
export const GITHUB_API_URL = 'https://api.github.com'

/** The REST API version sent in X-GitHub-Api-Version. */
export const GITHUB_API_VERSION = '2022-11-28'

/** A generic User-Agent, with no personal details. */
export const USER_AGENT = 'hydraloop'

/** The wait before each retry, in ms: up to 4 retries. Frozen. */
export const RETRY_DELAYS_MS: readonly number[] = Object.freeze([2000, 4000, 8000, 16000])

/** The longest rate-limit wait, in ms: 5 minutes. A longer one fails at once. */
export const MAX_RATE_LIMIT_WAIT_MS = 300_000

/** The wait on a rate-limit answer that gives no time, in ms. */
export const DEFAULT_RATE_LIMIT_WAIT_MS = 60_000

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/** The methods request takes. Frozen. */
export const HTTP_METHODS: readonly HttpMethod[] = Object.freeze([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
] as const)

export type Fetch = (url: string, init: RequestInit) => Promise<Response>
export type Sleep = (ms: number) => Promise<void>

export interface RequestOptions {
  /** Default: the global fetch, read at the call. */
  readonly fetch?: Fetch
  /** Default: a setTimeout promise. Tests pass a fake so they do not wait. */
  readonly sleep?: Sleep
  /** Ms since the epoch, for x-ratelimit-reset. Default: Date.now. */
  readonly now?: () => number
  /** Gives the token. Default: getToken (D-051). */
  readonly token?: () => Promise<string>
  /** Gets one debug line per retry. Default: none. */
  readonly log?: Pick<Logger, 'debug'>
  /** True when the call may run twice. Default: true for GET, PUT, PATCH, DELETE; false for POST. */
  readonly idempotent?: boolean
}

export interface GitHubResponse<T = unknown> {
  readonly status: number
  /** The parsed JSON body, or null when the body is empty (204). A call that can get a 204 passes a T that holds null. */
  readonly data: T
  readonly headers: Headers
}

/** Where a GitHub call failed. */
interface ErrorWhere {
  readonly status: number | null
  readonly method: HttpMethod
  readonly path: string
  readonly tries: number
}

/** A failed GitHub call. code is always GITHUB_ERROR. status is null when GitHub was not reached. */
export class GitHubApiError extends HydraError {
  readonly status: number | null
  readonly method: HttpMethod
  readonly path: string
  /**
   * How many tries were sent, 1 to 5. 0 when the call failed before the first try, or when
   * paginate refused an answer GitHub sent.
   */
  readonly tries: number

  constructor(message: string, where: ErrorWhere) {
    super('GITHUB_ERROR', message)
    this.status = where.status
    this.method = where.method
    this.path = where.path
    this.tries = where.tries
  }
}

/** The error line for a token a header cannot carry. Fixed: it never holds the token. */
const BAD_TOKEN_MESSAGE =
  'The GitHub token holds a character a header cannot carry. Check GITHUB_TOKEN, GH_TOKEN or gh auth token.'

const METHOD_SET: ReadonlySet<string> = new Set(HTTP_METHODS)

/** The most code points of GitHub's message kept in an error. */
const MESSAGE_MAX = 200

/** Added to an error when a call that must not run twice may have run. */
const MAY_HAVE_RUN = ' The change may have gone through; check before you try again.'

/** True when every character is visible ASCII, U+0021 to U+007E, and there is at least one. */
function isVisibleAscii(text: string): boolean {
  if (text === '') {
    return false
  }
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (code < 0x21 || code > 0x7e) {
      return false
    }
  }
  return true
}

/**
 * The path rule of D-052: the path after the https://api.github.com prefix (cut only when the
 * text starts with https://api.github.com/), when it starts with one / and holds only visible
 * ASCII. Else null.
 */
function apiPath(path: unknown): string | null {
  if (typeof path !== 'string') {
    return null
  }
  const prefix = `${GITHUB_API_URL}/`
  const rest = path.startsWith(prefix) ? path.slice(GITHUB_API_URL.length) : path
  return rest.startsWith('/') && !rest.startsWith('//') && isVisibleAscii(rest) ? rest : null
}

interface CheckedInput {
  readonly method: HttpMethod
  readonly path: string
  readonly bodyText: string | undefined
}

/** Checks the arguments. Throws a TypeError with a fixed message that never echoes a value. */
function checkInput(method: unknown, path: unknown, body: unknown): CheckedInput {
  if (typeof method !== 'string' || !METHOD_SET.has(method)) {
    throw new TypeError('request: method must be GET, POST, PUT, PATCH or DELETE')
  }
  if (typeof path !== 'string') {
    throw new TypeError('request: path must be a string')
  }
  const rest = apiPath(path)
  if (rest === null) {
    throw new TypeError(
      'request: path must start with one / (or https://api.github.com/) and hold only visible ASCII',
    )
  }
  const checkedMethod = method as HttpMethod
  if (body === undefined) {
    return { method: checkedMethod, path: rest, bodyText: undefined }
  }
  if (checkedMethod === 'GET') {
    throw new TypeError('request: a GET takes no body')
  }
  const bodyText = jsonText(body)
  if (bodyText === null) {
    throw new TypeError('request: body must be JSON')
  }
  return { method: checkedMethod, path: rest, bodyText }
}

/** The JSON text of a value, or null when JSON.stringify throws or gives no text. */
function jsonText(value: unknown): string | null {
  try {
    const text: unknown = JSON.stringify(value)
    return typeof text === 'string' ? text : null
  } catch {
    return null
  }
}

/** A header's value when it is digits only after trim, as a number; else null. */
function headerInt(headers: Headers, name: string): number | null {
  const value = headers.get(name)
  if (value === null) {
    return null
  }
  const text = value.trim()
  return /^[0-9]+$/.test(text) ? Number(text) : null
}

/** A rate-limit wait: the time to wait in ms, and whether it comes from x-ratelimit-reset. */
interface LimitWait {
  readonly time: number
  readonly fromReset: boolean
}

/**
 * The wait when the answer is a rate limit, else null. A 403 or 429 is one when it has a valid
 * retry-after, or x-ratelimit-remaining is 0, or the status is 429.
 */
function rateLimitWait(status: number, headers: Headers, now: number): LimitWait | null {
  if (status !== 403 && status !== 429) {
    return null
  }
  const retryAfter = headerInt(headers, 'retry-after')
  if (retryAfter !== null) {
    return { time: retryAfter * 1000, fromReset: false }
  }
  if (headerInt(headers, 'x-ratelimit-remaining') === 0) {
    const reset = headerInt(headers, 'x-ratelimit-reset')
    return reset === null
      ? { time: DEFAULT_RATE_LIMIT_WAIT_MS, fromReset: false }
      : { time: Math.max(0, reset * 1000 - now), fromReset: true }
  }
  return status === 429 ? { time: DEFAULT_RATE_LIMIT_WAIT_MS, fromReset: false } : null
}

/** GitHub's message from a JSON object body: an own string key, one line, cut to 200. */
function githubMessage(text: string): string | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return null
  }
  if (!Object.prototype.hasOwnProperty.call(parsed, 'message')) {
    return null
  }
  const message: unknown = (parsed as Record<string, unknown>).message
  if (typeof message !== 'string') {
    return null
  }
  // 400 code units hold at least 200 code points; Array.from never splits a surrogate pair.
  const cut = Array.from(oneLine(message).slice(0, MESSAGE_MAX * 2))
    .slice(0, MESSAGE_MAX)
    .join('')
  const line = dropEndPeriods(cut.trim())
  return line === '' ? null : line
}

/** The text with trailing spaces and periods dropped. Linear: one scan from the end. */
function dropEndPeriods(text: string): string {
  let end = text.length
  while (end > 0 && (text[end - 1] === '.' || text[end - 1] === ' ')) {
    end -= 1
  }
  return text.slice(0, end)
}

/** The default sleep: a setTimeout promise. */
function realSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/** The answer of one try: a response and its body text, or null when GitHub was not reached. */
interface Answer {
  readonly status: number
  readonly headers: Headers
  readonly text: string
}

async function send(fetch: Fetch, url: string, init: RequestInit): Promise<Answer | null> {
  try {
    const res = await fetch(url, init)
    const text = await res.text()
    return { status: res.status, headers: res.headers, text }
  } catch {
    return null
  }
}

/**
 * One REST call to api.github.com. Up to 5 tries: a 5xx or a network error is retried with
 * backoff when the call is idempotent; a rate limit is waited out for every method when the wait
 * is under 5 minutes. Any other failure throws GitHubApiError (GITHUB_ERROR). A wrong argument
 * throws a TypeError before the token is read.
 */
export async function request<T = unknown>(
  method: HttpMethod,
  path: string,
  body?: unknown,
  options?: RequestOptions,
): Promise<GitHubResponse<T>> {
  const input = checkInput(method, path, body)
  const { method: verb } = input
  const label = `${verb} ${input.path}`
  const token = await (options?.token ?? getToken)()
  if (typeof token !== 'string' || !isVisibleAscii(token)) {
    throw new GitHubApiError(BAD_TOKEN_MESSAGE, {
      status: null,
      method: verb,
      path: input.path,
      tries: 0,
    })
  }
  const fetch: Fetch = options?.fetch ?? ((url, init) => globalThis.fetch(url, init))
  const sleep = options?.sleep ?? realSleep
  const now = options?.now ?? Date.now
  const idempotent = options?.idempotent ?? verb !== 'POST'
  const log = options?.log

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'User-Agent': USER_AGENT,
    'X-GitHub-Api-Version': GITHUB_API_VERSION,
  }
  if (input.bodyText !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  const init: RequestInit = { method: verb, headers, redirect: 'manual' }
  if (input.bodyText !== undefined) {
    init.body = input.bodyText
  }
  const url = `${GITHUB_API_URL}${input.path}`

  // True once a try of a write got a 5xx or a network error: GitHub may have run it.
  let mayHaveRun = false
  for (let tries = 1; ; tries += 1) {
    const left = tries <= RETRY_DELAYS_MS.length
    const backoff = RETRY_DELAYS_MS[tries - 1] ?? 0
    const fail = (message: string, status: number | null): GitHubApiError =>
      new GitHubApiError(`${message}${mayHaveRun ? MAY_HAVE_RUN : ''}`, {
        status,
        method: verb,
        path: input.path,
        tries,
      })
    const answer = await send(fetch, url, init)

    let wait: number
    let reason: string
    if (answer === null) {
      mayHaveRun = mayHaveRun || verb !== 'GET'
      if (!idempotent || !left) {
        throw fail(`Could not reach GitHub for ${label}.`, null)
      }
      wait = backoff
      reason = 'network error'
    } else {
      const { status } = answer
      if (status >= 200 && status <= 299) {
        return {
          status,
          data: parseData<T>(answer.text, () =>
            fail(`GitHub sent a body that is not JSON for ${label}.`, status),
          ),
          headers: answer.headers,
        }
      }
      const isServer = status >= 500 && status <= 599
      if (isServer) {
        mayHaveRun = mayHaveRun || verb !== 'GET'
      }
      const limit = rateLimitWait(status, answer.headers, now())
      if (limit !== null && limit.time >= MAX_RATE_LIMIT_WAIT_MS) {
        throw fail(`GitHub rate limit on ${label}: the wait is not under 5 minutes.`, status)
      }
      if (limit !== null && left) {
        // One more second after a reset, for clock skew.
        wait = limit.fromReset ? limit.time + 1000 : limit.time
        reason = 'rate limit'
      } else if (isServer && idempotent && left) {
        wait = backoff
        reason = `answered ${status}`
      } else {
        const message = githubMessage(answer.text)
        const head = `GitHub answered ${status} to ${label}`
        throw fail(message === null ? `${head}.` : `${head}: ${message}.`, status)
      }
    }
    log?.debug(
      `GitHub ${label}: ${reason}. Retry ${tries} of ${RETRY_DELAYS_MS.length} in ${Math.ceil(wait / 1000)} s.`,
    )
    await sleep(wait)
  }
}

/** The parsed JSON of a 2xx body, or null when it is empty. Not JSON throws the error from fail. */
function parseData<T>(text: string, fail: () => GitHubApiError): T {
  if (text === '') {
    return null as T
  }
  try {
    return JSON.parse(text) as T
  } catch {
    throw fail()
  }
}

/** The page size paginate asks for. */
export const PAGE_SIZE = 100

/** The most pages one paginate call reads: 100,000 items. A next link past it is an error. */
export const MAX_PAGES = 1000

/** One query value. */
export type QueryValue = string | number | boolean

/** Query params for paginate. */
export type QueryParams = Readonly<Record<string, QueryValue>>

/** The request options paginate passes on to each page, plus a limit. */
export interface PaginateOptions {
  readonly fetch?: Fetch
  readonly sleep?: Sleep
  readonly now?: () => number
  readonly token?: () => Promise<string>
  readonly log?: Pick<Logger, 'debug'>
  /** Stop once this many items are read. A safe integer of 1 or more. Default: no limit. */
  readonly limit?: number
}

const PAGINATE_PATH_MESSAGE =
  'paginate: path must start with one / (or https://api.github.com/) and hold only visible ASCII'
const PAGINATE_PARAMS_MESSAGE =
  'paginate: params must be a map of text, number or true/false values'
const PAGINATE_LIMIT_MESSAGE = 'paginate: limit must be a whole number of 1 or more'

/** True for a space or a tab. */
function isBlank(ch: string | undefined): boolean {
  return ch === ' ' || ch === '\t'
}

/** The text with A-Z made a-z, and nothing else changed. */
function foldAscii(text: string): string {
  return text.replace(/[A-Z]/g, (ch) => ch.toLowerCase())
}

/**
 * Reads a Link header into a Map from each rel name to its URL. The first entry for a name wins.
 * Linear time: the index only moves forward, and no regex can backtrack. Never throws.
 */
export function parseLinkHeader(value: string | null): Map<string, string> {
  const links = new Map<string, string>()
  if (typeof value !== 'string') {
    return links
  }
  const text = value
  const n = text.length
  let i = 0

  /** Moves i past spaces and tabs. */
  const skipBlanks = (): void => {
    while (i < n && isBlank(text[i])) {
      i += 1
    }
  }
  /** The index of the quote that closes the quoted string at start, or n when none does. */
  const closingQuote = (start: number): number => {
    let j = start + 1
    while (j < n && text[j] !== '"') {
      j += text[j] === '\\' ? 2 : 1
    }
    return Math.min(j, n)
  }
  /** Moves i to the next comma outside quotes, or the end. */
  const skipToComma = (): void => {
    while (i < n && text[i] !== ',') {
      i = text[i] === '"' ? Math.min(closingQuote(i) + 1, n) : i + 1
    }
  }

  while (i < n) {
    while (i < n && (isBlank(text[i]) || text[i] === ',')) {
      i += 1
    }
    if (i >= n) {
      break
    }
    if (text[i] !== '<') {
      skipToComma()
      continue
    }
    const close = text.indexOf('>', i + 1)
    if (close === -1) {
      break
    }
    const url = text.slice(i + 1, close)
    i = close + 1
    let rel: string | null = null
    for (;;) {
      skipBlanks()
      if (i >= n || text[i] === ',') {
        break
      }
      if (text[i] !== ';') {
        skipToComma()
        break
      }
      i += 1
      skipBlanks()
      const nameStart = i
      while (i < n && !isBlank(text[i]) && text[i] !== '=' && text[i] !== ';' && text[i] !== ',') {
        i += 1
      }
      const name = foldAscii(text.slice(nameStart, i))
      skipBlanks()
      let paramValue = ''
      if (text[i] === '=') {
        i += 1
        skipBlanks()
        if (text[i] === '"') {
          const quoteEnd = closingQuote(i)
          paramValue = unquote(text.slice(i + 1, quoteEnd))
          i = Math.min(quoteEnd + 1, n)
        } else {
          const valueStart = i
          while (i < n && !isBlank(text[i]) && text[i] !== ';' && text[i] !== ',') {
            i += 1
          }
          paramValue = text.slice(valueStart, i)
        }
      }
      if (name === 'rel' && rel === null) {
        rel = paramValue
      }
    }
    if (rel !== null) {
      for (const relName of rel.split(/[ \t]/)) {
        const key = foldAscii(relName)
        if (key !== '' && !links.has(key)) {
          links.set(key, url)
        }
      }
    }
  }
  return links
}

/** The inside of a quoted string with each \ escape resolved. */
function unquote(inside: string): string {
  let out = ''
  for (let i = 0; i < inside.length; i += 1) {
    if (inside[i] === '\\' && i + 1 < inside.length) {
      i += 1
    }
    out += inside[i]
  }
  return out
}

/** True when params is undefined or a map of text, finite number or boolean values. */
function isQueryParams(params: unknown): params is QueryParams | undefined {
  if (params === undefined) {
    return true
  }
  if (typeof params !== 'object' || params === null || Array.isArray(params)) {
    return false
  }
  for (const key of Object.keys(params)) {
    const value: unknown = (params as Record<string, unknown>)[key]
    const ok =
      typeof value === 'string' ||
      typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value))
    if (!ok) {
      return false
    }
  }
  return true
}

/**
 * True when paginate may follow a next link: it starts with https://api.github.com/, meets the
 * path rule, and still meets it once URL drops dot segments (so /a/..//x is refused).
 */
function canFollow(link: string): boolean {
  if (!link.startsWith(`${GITHUB_API_URL}/`) || apiPath(link) === null) {
    return false
  }
  try {
    return apiPath(new URL(link).href) !== null
  } catch {
    return false
  }
}

/** The page path of a page URL: the URL with the https://api.github.com prefix cut. */
function pagePath(url: string): string {
  return url.slice(GITHUB_API_URL.length)
}

/**
 * Reads a whole GitHub list: every page, in order, or the first limit items. Asks for
 * per_page=100 and follows the next link of the Link header. Each page is one GET through
 * request, with its retries and rate-limit waits. A page that is not a list, a next link off
 * https://api.github.com or one whose path starts with // (also after URL drops dot segments), a
 * next link to a URL already asked for, or a next link past MAX_PAGES throws GitHubApiError. A
 * wrong argument throws a TypeError before the token is read.
 */
export async function paginate<T = unknown>(
  path: string,
  params?: QueryParams,
  options?: PaginateOptions,
): Promise<T[]> {
  const rest = apiPath(path)
  // URL drops dot segments, so /.//x becomes //x: check the href too, as part of the path check.
  const first = rest === null ? null : new URL(`${GITHUB_API_URL}${rest}`)
  if (first === null || apiPath(first.href) === null) {
    throw new TypeError(PAGINATE_PATH_MESSAGE)
  }
  if (!isQueryParams(params)) {
    throw new TypeError(PAGINATE_PARAMS_MESSAGE)
  }
  const limit: unknown = options?.limit
  if (limit !== undefined && !(Number.isSafeInteger(limit) && (limit as number) >= 1)) {
    throw new TypeError(PAGINATE_LIMIT_MESSAGE)
  }
  const max = limit === undefined ? Infinity : (limit as number)

  first.hash = ''
  if (params !== undefined) {
    for (const key of Object.keys(params)) {
      first.searchParams.set(key, String(params[key]))
    }
  }
  first.searchParams.set('per_page', String(PAGE_SIZE))

  const pageOptions: RequestOptions = {
    fetch: options?.fetch,
    sleep: options?.sleep,
    now: options?.now,
    token: options?.token,
    log: options?.log,
  }
  const items: T[] = []
  const asked = new Set<string>()
  let url = first.href
  for (;;) {
    asked.add(url)
    const page = await request<unknown>('GET', url, undefined, pageOptions)
    const where = { status: page.status, method: 'GET' as const, path: pagePath(url), tries: 0 }
    if (!Array.isArray(page.data)) {
      throw new GitHubApiError(
        `GitHub sent a page that is not a list for GET ${where.path}.`,
        where,
      )
    }
    for (const item of page.data as T[]) {
      if (items.length >= max) {
        break
      }
      items.push(item)
    }
    if (items.length >= max) {
      return items
    }
    const next = parseLinkHeader(page.headers.get('link')).get('next')
    if (next === undefined) {
      return items
    }
    if (!canFollow(next)) {
      throw new GitHubApiError(
        `GitHub sent a next link HydraLoop cannot follow for GET ${where.path}.`,
        where,
      )
    }
    if (asked.has(next)) {
      throw new GitHubApiError(
        `GitHub sent a next link to a page already read for GET ${where.path}.`,
        where,
      )
    }
    if (asked.size >= MAX_PAGES) {
      throw new GitHubApiError(
        `GitHub sent more than ${MAX_PAGES} pages for GET ${where.path}.`,
        where,
      )
    }
    url = next
  }
}
