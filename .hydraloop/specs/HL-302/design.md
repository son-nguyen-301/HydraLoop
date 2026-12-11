# Design: HL-302 Write the request function with retries and rate-limit waits

## Goal

One function in the core, `request(method, path, body?, options?)`, makes one REST call to `https://api.github.com` and gives back the status, the parsed JSON and the headers. It retries a short outage, waits out a near rate-limit reset, and turns every failed answer into `GITHUB_ERROR` (exit 21). Every later GitHub call in the core (HL-303 to HL-318) goes through it.

## Parts

One new file, `src/core/github/request.ts`. `src/core/index.ts` re-exports it. It imports `getToken` (D-051), `HydraError` (D-008), the `Logger` type (D-041) and `oneLine` (`src/core/one-line.ts`). It holds no state between calls.

## The interface

```ts
/** The only host. */
export const GITHUB_API_URL = 'https://api.github.com'
/** The REST API version sent in X-GitHub-Api-Version. */
export const GITHUB_API_VERSION = '2022-11-28'
/** A generic User-Agent, with no personal details. */
export const USER_AGENT = 'hydraloop'
/** The wait before each retry, in ms: up to 4 retries. Frozen. */
export const RETRY_DELAYS_MS: readonly number[] // [2000, 4000, 8000, 16000]
/** A rate-limit wait of this or more, in ms (5 minutes), fails at once. */
export const MAX_RATE_LIMIT_WAIT_MS = 300_000
/** The wait on a rate-limit answer that gives no time, in ms. */
export const DEFAULT_RATE_LIMIT_WAIT_MS = 60_000
/** The methods request takes, frozen. */
export const HTTP_METHODS: readonly HttpMethod[] // ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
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

/** A failed GitHub call. code is always GITHUB_ERROR. status is null when GitHub was not reached. */
export class GitHubApiError extends HydraError {
  readonly status: number | null
  readonly method: HttpMethod
  readonly path: string
  /** How many tries were sent, 1 to 5. 0 when the call failed before the first try. */
  readonly tries: number
  constructor(
    message: string,
    fields: { status: number | null; method: HttpMethod; path: string; tries: number },
  )
}

export function request<T = unknown>(
  method: HttpMethod,
  path: string,
  body?: unknown,
  options?: RequestOptions,
): Promise<GitHubResponse<T>>
```

`GitHubApiError` keeps `name` `'HydraError'` (the literal `HydraError` fixes) and its constructor calls `super('GITHUB_ERROR', message)` with no cause. The fake client (HL-305, HL-316) builds the same error with the same constructor. Its `path`, its message and the log line use the path after the `https://api.github.com` prefix is cut, never the full URL.

`T` is the caller's claim about the JSON; nothing checks it. HL-305 maps answers to typed values.

## The flow

1. **Check the input, before the token is read.** A wrong call is a bug in the caller, so it throws a `TypeError` with a fixed message that does not echo the value (memory `markers/null-prototype-table.md`), and `fetch` never runs:
   - `method` is one of `HTTP_METHODS` (a `Set` lookup).
   - `path` is a string. A full URL is taken only when it starts with `https://api.github.com/`; the rest is the path (HL-303 follows `Link` URLs). The path starts with `/`, not `//`, and every character is visible ASCII (U+0021 to U+007E). So the URL is always `GITHUB_API_URL + path`, and the token never goes to another host.
   - `body` `undefined` means no body, for every method (a DELETE or a PUT with no body is fine). A GET with any other body is the `TypeError`. Any other value, `null` included, goes through `JSON.stringify` and is sent (`null` as the text `null`); a throw (a BigInt, a cycle) or an `undefined` result (a function, a symbol) is the `TypeError`.
2. **Read the token** once per call with `options.token ?? getToken`. Its own error (the no-token error) goes up as it is. A token with any character outside U+0021 to U+007E throws `GITHUB_ERROR` with a fixed message and no cause, before a header is built, so Node's "invalid header value" error, which holds the whole value, never happens (note 1 from HL-301 on #47).
3. **Send.** Headers: `Accept: application/vnd.github+json`, `Authorization: Bearer <token>`, `User-Agent: hydraloop`, `X-GitHub-Api-Version: 2022-11-28`, and `Content-Type: application/json` when there is a body. `redirect: 'manual'`, so a redirect is never followed to a host this module did not check. The body text is read inside the same try as `fetch`.
4. **Sort the answer.** Up to 5 tries: the first and 4 retries. The `i`-th retry (from 0) waits `RETRY_DELAYS_MS[i]`, or the rate-limit wait. Rate-limit waits and backoff retries share the 4 retries.

| Answer | What happens |
| --- | --- |
| 2xx | Return `{ status, data, headers }`. An empty body gives `data: null`. A body that is not JSON is a `GitHubApiError`. Its `status` is the 2xx status and `tries` the tries sent. GitHub's REST API always answers in JSON, so the 2xx itself does not add the "may have gone through" line; an earlier 5xx or network error on a write still does, by the rule in Errors. |
| `fetch` throws, or reading the body throws | A network error. Retry with backoff when idempotent and a retry is left. Else `GitHubApiError` with `status: null`. A body read that fails drops the status on purpose: the answer is not whole, so it is not trusted. |
| 403 or 429, rate-limited (below) | Wait, then retry, for every method: GitHub did not run the call. A time to wait of 5 minutes or more fails at once with no sleep (the story: wait if the reset is under 5 minutes). The extra skew second is added after this check. No retry left: the plain error. |
| 500 to 599 | Retry with backoff when idempotent and a retry is left. Else the plain error. |
| Anything else (3xx, 4xx, 1xx) | The plain error at once. |

A 403 or 429 is rate-limited when it has a valid `retry-after`, or `x-ratelimit-remaining` is `0`, or the status is 429. The wait is, in this order: `retry-after` seconds; else, when `x-ratelimit-remaining` is `0` and `x-ratelimit-reset` is valid, `max(0, reset * 1000 - now())`; else `DEFAULT_RATE_LIMIT_WAIT_MS`. This time is checked against the 5 minute cap. A reset-based wait then gets one more second for clock skew, so the sleep is the time plus 1000. A valid header value is digits only, after trim. A 403 with none of these is a permission error, not a limit.

5. **Retrying writes.** GitHub can answer a write with a 5xx and still apply it (memory `github/rest-only.md`). A POST (create an issue, a comment, a PR) would then run twice. So `idempotent` defaults to false for POST and true for the rest. A caller whose POST is safe to repeat (add labels) passes `idempotent: true`. A PUT, PATCH or DELETE is retried, but its first try may have worked: a merge that went through behind a 502 gets a 405 on the retry, a DELETE a 404. So the error says when the change may have gone through (below), and `tries` tells the caller a retry happened.

## Errors

Every failure after the token is read is a `GitHubApiError` (the no-token error of `getToken` goes up as the plain `HydraError` it is): `code` `GITHUB_ERROR`, exit 21, with `status`, `method` and `path`, and no `cause`, so no error from `fetch` (which can hold the headers) rides along. Messages:

| Case | Message |
| --- | --- |
| A non-2xx answer | `GitHub answered <status> to <METHOD> <path>: <message>.` GitHub's `message` from a JSON object body (own key, a string), folded with `oneLine`, cut by code points to 200, trimmed again, with any trailing periods and spaces dropped (GitHub writes `Bad credentials.`), so the line ends in one period. With no such message, or one that is empty after this: `GitHub answered <status> to <METHOD> <path>.` |
| Not reached | `Could not reach GitHub for <METHOD> <path>.` |
| A 2xx body that is not JSON | `GitHub sent a body that is not JSON for <METHOD> <path>.` |
| A rate-limit wait of 5 minutes or more | `GitHub rate limit on <METHOD> <path>: the wait is not under 5 minutes.` (no number: a header can hold any digits). `status` is the answer's (403 or 429), `tries` the tries sent. |
| A bad token | `The GitHub token holds a character a header cannot carry. Check GITHUB_TOKEN, GH_TOKEN or gh auth token.` (`status: null`) |

A write (any method but GET) adds ` The change may have gone through; check before you try again.` when its last try got a 5xx or a network error, or an earlier try did. A rate-limit answer does not count: GitHub did not run that try.

## Logging

Each retry writes one debug line through `options.log`: `GitHub <METHOD> <path>: <reason>. Retry <n> of 4 in <s> s.`, with `<s>` the wait in seconds rounded up, where the reason is `answered <status>`, `network error` or `rate limit`. The line never holds the token, a header or the text of an error. With no `log`, nothing is written. The module never writes to stdout or stderr.

## What changes for other modules

- `src/core/index.ts` re-exports `request.ts`.
- `docs/architecture.md` "Core" gets one line.
- HL-303 adds `paginate` to this file and reads `headers.get('link')`. HL-305 builds the client on `request`. HL-307 reads `err.status === 404`. HL-306 and HL-310 create issues and comments with POST and must check for a duplicate themselves before they retry.
- A caller builds the path with each segment encoded by `encodeURIComponent` (a label such as `in progress` holds a space, and a raw space is refused).
- A caller whose write fails with the "may have gone through" line (the merge, HL-309) reads the state back before it reports a failure.

## Options weighed

- **Retry every method, as the issue's words read.** Simple, but a 502 on "create comment" can post the comment twice. Not picked; the default protects writes and a caller can opt in.
- **`@octokit/request`.** The story allows it. A new dependency (a decision) and its own retry rules. Plain `fetch` is enough and keeps the rules here. Not picked.
- **Follow redirects.** `fetch` keeps the `Authorization` header on a same-host redirect and drops it on another host only in newer undici. `redirect: 'manual'` makes a redirect a plain error. A renamed repo then needs its new name in the config. Picked: manual.
- **A secondary rate limit as a 403 with no `retry-after` and a non-zero `x-ratelimit-remaining`.** GitHub documents it, but the story says to wait only "with rate-limit headers". Such a 403 fails at once as a permission error. A caller sees GitHub's message. Picked: follow the story.
- **A per-try timeout.** Not asked. A hung connection would hang the call. Triage opens a backlog issue for it.
- **`GH_HOST`.** A token from `gh auth token` with `GH_HOST` set is for that host, and today it would go to api.github.com. The fix is `gh auth token --hostname github.com` in `token.ts`, a D-051 change. Triage opens a backlog issue for it.
