// One REST call to api.github.com: the headers, retries with backoff, rate-limit waits, and
// GITHUB_ERROR on a failed answer. The token never goes to another host, never lands in a log
// line, and never rides along in an error.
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
export interface ErrorWhere {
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
  /** How many tries were sent, 1 to 5. 0 when the call failed before the first try. */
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
export const BAD_TOKEN_MESSAGE =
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
  const prefix = `${GITHUB_API_URL}/`
  const rest = path.startsWith(prefix) ? path.slice(GITHUB_API_URL.length) : path
  if (!rest.startsWith('/') || rest.startsWith('//') || !isVisibleAscii(rest)) {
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
