# Investigation: HL-302 Write the request function with retries and rate-limit waits

Issue #47. Story #45 (3.1 REST client with token lookup, retries and pagination). Epic #44. Sprint 2. P0, `size:feature`.

## What exists today

- `src/core/github/token.ts` (HL-301, D-051): `getToken(options?)` gives the token as a `Promise<string>`, cached for the process. With no token it throws `HydraError('GITHUB_ERROR', NO_TOKEN_MESSAGE)`. The value is trimmed at the ends only, so a token with a line break or another control character inside still counts.
- `src/core/errors.ts`: `HydraError(code, message, { cause })`, `GITHUB_ERROR` is exit 21 (D-008). A thrown `HydraError` prints one line (D-009).
- `src/core/log.ts`: `Logger` with `debug`, `info`, `warn`, `error` (D-041). `debug` writes only with `verbose`. A logger is passed in; there is no global one.
- `src/core/one-line.ts`: `oneLine(text)` folds any text to one line in linear time (D-041, D-047). Not exported from the core.
- `src/core/index.ts`: re-exports every core module, the token module included.
- No file in `src/` calls `fetch` or any network today.
- `docs/architecture.md` "Core" lists `src/core/github/token.ts`. The request function is not listed.
- Node 20 and newer has a global `fetch` (undici). `new Headers()` and `fetch` throw a `TypeError` whose message holds the whole header value when it has a line break: `Headers.append: "Bearer x\ny" is an invalid header value.` (checked in this run on Node 22).
- Next tasks: HL-303 (#48) adds `paginate` to `request.ts` and needs the `Link` header of each answer. HL-305 (#51) defines the client interface. HL-307 (#53) treats a 404 on remove-label as fine, so it needs the status of a failed call.

## What the issue asks

`request(method, path, body?)` for api.github.com. Headers `Accept: application/vnd.github+json` and `X-GitHub-Api-Version`. Retry 5xx and network errors with backoff. Wait on rate limits when the reset is close. A 4xx answer becomes `HydraError` `GITHUB_ERROR` with the status and GitHub's message. Read `x-ratelimit-remaining`, `x-ratelimit-reset` and `retry-after`. The sleep is injectable. Each retry logs at debug level with the path, never the token. File: `src/core/github/request.ts`. Proof: `test/core/github/request.test.ts` with a mock fetch for 502 then 200, a rate-limit wait, and a 404.

Story 3.1 adds the numbers: up to 4 retries, waits of 2, 4, 8 and 16 seconds; on a 403 or 429 with rate-limit headers, wait for the reset if it is under 5 minutes, else fail with `GITHUB_ERROR`; a generic User-Agent with no personal details; plain `fetch` on Node 20.

## Depth

Feature. The issue has `size:feature`. One new core module with a new API that later tasks build on (HL-303, HL-305 to HL-318), so a short design goes first. No decision in `DECISIONS.md` changes: the module adds D-rows, it does not replace one.

## Open questions, settled in the design

- **Retrying writes.** Memory `github/rest-only.md` says GitHub can answer a write with "Something went wrong" and still apply it, so a retry must check whether the first try worked. The request function cannot check that for every call. Pick: retry 5xx and network errors for GET, PUT, PATCH and DELETE; a POST retries them only when the caller says it is safe (`idempotent: true`). A rate-limit answer is retried for every method, since GitHub did not run the call.
- **A token a header cannot hold.** Note 1 from HL-301 on #47. Check the token before the header is built, and throw a fixed message with no cause.
- **`GH_HOST`.** Note 2 from HL-301 on #47. Fixing it means `gh auth token --hostname github.com` in `token.ts`, which changes D-051. Out of scope here; it goes to triage.
- **Where a request may go.** Only `https://api.github.com`. A path starts with `/`. A full URL is taken only when it starts with `https://api.github.com/` (HL-303 follows `Link` URLs). Anything else is refused before the token is read, so the token never goes to another host.
- **Redirects.** `fetch` follows them by default. Pick `redirect: 'manual'`: a 3xx is a failed call, so the token is never sent on to a host this module did not check.
- **The status of a failed call.** HL-307 needs it. A `GitHubApiError` subclass of `HydraError` carries `status`, `method` and `path`.
