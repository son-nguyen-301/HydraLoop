# Spec: HL-302 Write the request function with retries and rate-limit waits

Depth: feature. The design is in `design.md`; this spec is what the tests and proofs check.

## Goal

The core makes one REST call to api.github.com through one function that retries a short outage, waits out a near rate-limit reset, and fails with `GITHUB_ERROR` and GitHub's message, without ever showing the token.

## In scope

`src/core/github/request.ts` exports, as in `design.md` "The interface":

- `GITHUB_API_URL` (`https://api.github.com`), `GITHUB_API_VERSION` (`2022-11-28`), `USER_AGENT` (`hydraloop`), `RETRY_DELAYS_MS` (`[2000, 4000, 8000, 16000]`, frozen), `MAX_RATE_LIMIT_WAIT_MS` (`300000`), `DEFAULT_RATE_LIMIT_WAIT_MS` (`60000`), `HTTP_METHODS` (`['GET', 'POST', 'PUT', 'PATCH', 'DELETE']`, frozen).
- The types `HttpMethod`, `Fetch`, `Sleep`, `RequestOptions`, `GitHubResponse<T>`.
- `GitHubApiError`, a subclass of `HydraError` with `code` `GITHUB_ERROR` and the fields `status` (`number | null`), `method`, `path` and `tries`.
- `request(method, path, body?, options?)`, with the flow, the retries, the rate-limit rule, the errors and the logging of `design.md`.

These parts go past the issue's words, all on purpose:

- A full URL that starts with `https://api.github.com/` is taken. HL-303 follows `Link` URLs, and the check that keeps the token on one host belongs here.
- A POST is not retried on a 5xx or a network error unless the caller passes `idempotent: true`. This narrows the issue's "retry 5xx and network errors", because GitHub can apply a write and still answer with an error (memory `github/rest-only.md`). The PR text calls it out for Son.
- A 429 with no rate-limit header waits 60 seconds. The story says to wait "with rate-limit headers", but GitHub's docs say to wait at least a minute on a 429 that gives no time.
- A write (any method but GET) whose last or an earlier try got a 5xx or a network error ends its error with ` The change may have gone through; check before you try again.`, so the caller reads the state back.

`src/core/index.ts` re-exports the module. `docs/architecture.md` "Core" lists it.

## Out of scope

- Pagination and the `Link` header (HL-303). `request` only gives back the headers.
- The client interface and typed answers (HL-305 and later).
- A GraphQL ban test (HL-304).
- `GH_HOST` and hosts other than api.github.com; a change to `getToken` (D-051). Note 2 from HL-301 on #47: it becomes a backlog issue at triage.
- A per-try timeout. It becomes a backlog issue at triage.
- Any CLI command or config key.

## Acceptance items

Every test uses a fake `fetch` that returns `new Response(...)`, a fake `sleep` that records its waits and returns at once, a fake `now`, and a made-up token. No test calls the network or waits for real.

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/github/request.test.ts`: the call. `fetch` gets the URL `https://api.github.com` + path, the method, the headers `Accept: application/vnd.github+json`, `Authorization: Bearer <token>`, `User-Agent: hydraloop`, `X-GitHub-Api-Version: 2022-11-28`, and `redirect: 'manual'`. With a body: the JSON text and `Content-Type: application/json`; with none, neither. A 200 with JSON gives `{ status, data, headers }`, with `headers` the answer's headers. A 201 with JSON gives `status: 201` and the parsed data. A 204 gives `status: 204, data: null`. A 200 with an empty body gives `data: null`. A full URL that starts with `https://api.github.com/` calls the same URL. The token is read once per call: a 502 then a 200 calls the `token` option once and `fetch` twice. |
| 2 | test | Same file: retries. A 502 then a 200 gives the 200 result after one retry: `fetch` runs twice, `sleep` once with 2000. Five 5xx answers in a row: `fetch` runs 5 times, the waits are 2000, 4000, 8000, 16000, then a `GitHubApiError` with the last status. A `fetch` that rejects, and a body whose read throws, are retried the same way and end in `status: null` and `Could not reach GitHub for <METHOD> <path>.` |
| 3 | test | Same file: writes. A POST is not retried on a 5xx or a network error (one `fetch`, no `sleep`, `tries` 1), and its error ends with ` The change may have gone through; check before you try again.` A POST with `idempotent: true` is retried. A GET with `idempotent: false` is not. PUT, PATCH and DELETE retry by default. A PUT that gets a 502 then a 405 fails with status 405, `tries` 2, and the "may have gone through" line. A PUT that gets a 429 with `retry-after: 1` then a 405 has no such line. A GET never has it. A POST that gets a 404 has no such line. |
| 4 | test | Same file: rate limits. The fake `now` is on a whole second here. A 403 with `x-ratelimit-remaining: 0` and a reset 30 seconds after `now` waits 31000 ms once, then the 200 result. `retry-after: 30` waits 30000. A 429 with no such header waits 60000. The story says wait only when the wait is under 5 minutes: `retry-after: 299` waits 299000; a reset 299 seconds after `now` waits 300000 (the extra second is added after the cap check); `retry-after: 300` fails at once, and so does a reset 300 seconds after `now`. Each fails with no `sleep` and `GitHub rate limit on <METHOD> <path>: the wait is not under 5 minutes.`; so does `retry-after: 99999999999999999999999`. A rate limit on the last try: five 429s with `retry-after: 1` give 5 fetches, four waits of 1000, then a `GitHubApiError` with status 429 and the plain `GitHub answered 429 to ...` message, not the rate-limit one. A 403 with `x-ratelimit-remaining: 0` and no reset waits 60000. `retry-after` wins over `x-ratelimit-reset`: `retry-after: 5` with remaining 0 and a reset 30 seconds out waits 5000. A 403 with none of these headers fails at once (not a limit). A rate-limited POST is retried. Rate-limit waits and 5xx retries share the 4 retries: 502, 429 with `retry-after: 1`, 502, 502, 502 gives 5 fetches, waits of 2000, 1000, 8000 and 16000, then a `GitHubApiError` with status 502. A header that is not digits after trim is ignored: a 429 with `retry-after: abc` waits 60000; a 403 with `retry-after: 1.5` and nothing else fails at once; `x-ratelimit-remaining: 0` with `x-ratelimit-reset: soon` waits 60000. |
| 5 | test | Same file: errors. A 404 with `{"message":"Not Found"}` gives a `GitHubApiError` that is a `HydraError`, `code` `GITHUB_ERROR`, exit code 21, `status` 404, `method`, `path`, message `GitHub answered 404 to GET <path>: Not Found.`, and no cause, with no retry. A body with no `message`, a `message` that is not a string, a JSON array, a non-JSON body, and a body `{}` while the test has set `Object.prototype.message` (restored after) give `GitHub answered <status> to <METHOD> <path>.` A message with line breaks is folded to one line, and a long one is cut to 200 code points (a surrogate pair at the cut is not split) with no trailing space before the period. GitHub's `Bad credentials.` on a 401 gives `GitHub answered 401 to GET <path>: Bad credentials.` (one period), and a message of only periods gives the line with no message. A 301 and a 422 fail at once. `tries` counts the tries sent: a 404 gives 1; five 5xx answers to a GET give 5; a GET whose `fetch` always rejects gives 5. A 200 with a body that is not JSON fails with the not-JSON message. |
| 6 | test | Same file: input checks. A method not in `HTTP_METHODS` (`get`, `HEAD`, `''`, a number), a path that is not a string, has no leading `/`, starts with `//`, holds a space, a control character or a non-ASCII character, or is a URL for another host (`https://example.com/x`, and the lookalikes `https://api.github.com.example.com/x` and `https://api.github.com@example.com/x`) or for `http://api.github.com/x`, a body with GET (`null` and `{}` included), and a body `JSON.stringify` cannot take (a BigInt, a cycle, a function, a symbol): each throws a `TypeError` whose message does not echo the value, and neither the token nor `fetch` is called. A DELETE and a PUT with no body send no body and no `Content-Type`; a PATCH with `null` sends the text `null`. |
| 7 | test | Same file: the token. With no `token` option, `getToken` (D-051) is used: `GITHUB_TOKEN` stubbed with a made-up token and the cache cleared, the `Authorization` header holds it. A `token` option that rejects with D-051's no-token `HydraError` (the test never runs the real `gh`): the same error object comes back and `fetch` is not called. A token with a line break, a tab, a space, a control character or a non-ASCII character throws a `GitHubApiError` (`GITHUB_ERROR`) with the bad-token message, `status` null, `tries` 0, the `method` and `path`, no cause, and `fetch` is not called; the error does not hold the token. When `fetch` rejects with an error whose message holds the token, the final error's message, cause, stack and `inspect` do not hold it. |
| 8 | test | Same file: logging. Each retry writes one debug line `GitHub <METHOD> <path>: <reason>. Retry <n> of 4 in <s> s.` through `options.log`, with `<s>` the wait in ms divided by 1000 and rounded up (a reset wait with `now` 400 ms past a whole second and the reset 30 seconds after that second gives a wait of 30600 ms and `in 31 s`), and no line holds the token. With no `log`, and in every case, nothing is written to stdout, stderr or the console: spies on `process.stdout.write`, `process.stderr.write` and `console.log`, `info`, `warn`, `error` and `debug` have zero calls after each test in the file. |
| 9 | test | Same file: the constants have the values In scope gives (`GITHUB_API_URL`, `GITHUB_API_VERSION`, `USER_AGENT`, `RETRY_DELAYS_MS`, `MAX_RATE_LIMIT_WAIT_MS`, `DEFAULT_RATE_LIMIT_WAIT_MS`, `HTTP_METHODS`), and `Object.isFrozen` is true for `RETRY_DELAYS_MS` and `HTTP_METHODS`. `src/core/index.ts` re-exports `request`, `GitHubApiError` and the constants, and they are the same values as in `request.ts`. |
| 10 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm ci && npm run check` all pass. |
| 11 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/github/request.ts`, `src/core/index.ts`, `docs/architecture.md`, files under `test/core/github/`, `.hydraloop/specs/HL-302/` and `.hydraloop/memory/` (never `archive/`). `grep -rn -i graphql src/core/github/` finds nothing. |
| 12 | command | `grep -n 'src/core/github/request.ts' docs/architecture.md` finds one line, and it sits in the "Core" list (after the `## Core` heading and before the next `##`). |
