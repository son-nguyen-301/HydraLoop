# Spec: HL-302 Write the request function with retries and rate-limit waits

Depth: feature. The design is in `design.md`; this spec is what the tests and proofs check.

## Goal

The core makes one REST call to api.github.com through one function that retries a short outage, waits out a near rate-limit reset, and fails with `GITHUB_ERROR` and GitHub's message, without ever showing the token.

## In scope

`src/core/github/request.ts` exports, as in `design.md` "The interface":

- `GITHUB_API_URL` (`https://api.github.com`), `GITHUB_API_VERSION` (`2022-11-28`), `USER_AGENT` (`hydraloop`), `RETRY_DELAYS_MS` (`[2000, 4000, 8000, 16000]`, frozen), `MAX_RATE_LIMIT_WAIT_MS` (`300000`), `DEFAULT_RATE_LIMIT_WAIT_MS` (`60000`), `HTTP_METHODS` (`['GET', 'POST', 'PUT', 'PATCH', 'DELETE']`, frozen).
- The types `HttpMethod`, `Fetch`, `Sleep`, `RequestOptions`, `GitHubResponse<T>`.
- `GitHubApiError`, a subclass of `HydraError` with `code` `GITHUB_ERROR` and the fields `status` (`number | null`), `method` and `path`.
- `request(method, path, body?, options?)`, with the flow, the retries, the rate-limit rule, the errors and the logging of `design.md`.

`src/core/index.ts` re-exports the module. `docs/architecture.md` "Core" lists it.

## Out of scope

- Pagination and the `Link` header (HL-303). `request` only gives back the headers.
- The client interface and typed answers (HL-305 and later).
- A GraphQL ban test (HL-304).
- `GH_HOST` and hosts other than api.github.com; a change to `getToken` (D-051).
- A per-try timeout.
- Any CLI command or config key.

## Acceptance items

Every test uses a fake `fetch` that returns `new Response(...)`, a fake `sleep` that records its waits and returns at once, a fake `now`, and a made-up token. No test calls the network or waits for real.

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/github/request.test.ts`: the call. `fetch` gets the URL `https://api.github.com` + path, the method, the headers `Accept: application/vnd.github+json`, `Authorization: Bearer <token>`, `User-Agent: hydraloop`, `X-GitHub-Api-Version: 2022-11-28`, and `redirect: 'manual'`. With a body: the JSON text and `Content-Type: application/json`; with none, neither. A 200 with JSON gives `{ status, data, headers }`; a 201 and a 204 work; an empty body gives `data: null`. A full URL that starts with `https://api.github.com/` calls the same URL. The token is read once per call. |
| 2 | test | Same file: retries. A 502 then a 200 gives the 200 result after one retry: `fetch` runs twice, `sleep` once with 2000. Five 5xx answers in a row: `fetch` runs 5 times, the waits are 2000, 4000, 8000, 16000, then a `GitHubApiError` with the last status. A `fetch` that rejects, and a body whose read throws, are retried the same way and end in `status: null` and `Could not reach GitHub for <METHOD> <path>.` |
| 3 | test | Same file: writes. A POST is not retried on a 5xx or a network error (one `fetch`, no `sleep`), and its error ends with `The change may have gone through; check before you try again.` A POST with `idempotent: true` is retried. A GET with `idempotent: false` is not. PUT, PATCH and DELETE retry by default. |
| 4 | test | Same file: rate limits. A 403 with `x-ratelimit-remaining: 0` and a reset 30 seconds after `now` waits 31000 ms once, then the 200 result. `retry-after: 30` waits 30000. A 429 with no such header waits 60000. A wait over 300000 ms fails at once with no `sleep` and the rate-limit message. A 403 with none of these headers fails at once (not a limit). A rate-limited POST is retried. Rate-limit waits and 5xx retries share the 4 retries. A header that is not digits is ignored. |
| 5 | test | Same file: errors. A 404 with `{"message":"Not Found"}` gives a `GitHubApiError` that is a `HydraError`, `code` `GITHUB_ERROR`, exit code 21, `status` 404, `method`, `path`, message `GitHub answered 404 to GET <path>: Not Found.`, and no cause, with no retry. A body with no `message`, a non-JSON body, and an inherited `message` give `GitHub answered <status> to <METHOD> <path>.` A message with line breaks is folded to one line, and a long one is cut to 200 characters. A 301 and a 422 fail at once. A 200 with a body that is not JSON fails with the not-JSON message. |
| 6 | test | Same file: input checks. A method not in `HTTP_METHODS` (`get`, `HEAD`, `''`, a number), a path that is not a string, has no leading `/`, starts with `//`, holds a space, a control character or a non-ASCII character, or is a URL for another host or for `http://api.github.com`, a body with GET, and a body `JSON.stringify` cannot take (a BigInt, a cycle, a function): each throws a `TypeError` whose message does not echo the value, and neither the token nor `fetch` is called. |
| 7 | test | Same file: the token. With no `token` option, `getToken` (D-051) is used (the env stubbed with a made-up token, the cache cleared). Its no-token error goes up as it is, `fetch` not called. A token with a line break, a tab, a space, a control character or a non-ASCII character throws `GITHUB_ERROR` with the bad-token message, no cause, and `fetch` is not called; the error does not hold the token. When `fetch` rejects with an error whose message holds the token, the final error's message, cause, stack and `inspect` do not hold it. |
| 8 | test | Same file: logging. Each retry writes one debug line `GitHub <METHOD> <path>: <reason>. Retry <n> of 4 in <s> s.` through `options.log`, and no line holds the token. With no `log`, and in every case, nothing is written to stdout, stderr or the console. |
| 9 | test | Same file: `src/core/index.ts` re-exports `request`, `GitHubApiError` and the constants, and they are the same values as in `request.ts`. |
| 10 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` all pass. |
| 11 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/github/request.ts`, `src/core/index.ts`, `docs/architecture.md`, files under `test/core/github/`, `.hydraloop/specs/HL-302/` and `.hydraloop/memory/` (never `archive/`). `grep -rn -i graphql src/core/github/` finds nothing. |
