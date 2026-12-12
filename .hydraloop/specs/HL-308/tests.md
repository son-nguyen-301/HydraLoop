# Tests: HL-308 Read the bot login once

Which test proves which acceptance item of `spec.md`. One new file:

- `test/core/github/whoami.test.ts` (97 tests): items 1 to 7.

Items 8 and 9 are command proofs. They run in the prove phase, not here.

## How the tests work

- No test calls GitHub, the network or a real gh, and no test waits for real time. Every value is made up: `test-token-1`, `test-user`, `test-actor`, `test-bot`.
- Each test builds the real client with `createClient({ repo: 'o/r' }, options)`, with a `login` only where the test says so. The options are a fake `fetch` that gives a fresh `Response` per answer (or rejects with an error), a fake `sleep` that records its waits, a fixed `now` (1,800,000,000,000 ms) and a `token` spy that gives `test-token-1`.
- The global `fetch` is a spy that rejects, and `getToken` is wrapped in a spy with `vi.mock` and `vi.hoisted`. `afterEach` fails a test that reached either.
- `GITHUB_ACTOR` is stubbed in every test: `beforeEach` unsets it with `vi.stubEnv('GITHUB_ACTOR', undefined)`, a test that needs it sets it, and `afterEach` runs `vi.unstubAllEnvs()`. The value on the machine never counts.
- `expectOneUserCall(t)`: one request, `GET`, URL exactly `https://api.github.com/user`, `Authorization: Bearer test-token-1`, no body, token spy called.
- `expectApiError(err, message, status, tries)`: a `GitHubApiError` (and a `HydraError`), code `GITHUB_ERROR`, exactly that message, `status`, `method` `GET`, `path` `/user`, `tries`, and no `probe7` in the message.
- `forbidden()` is the 403 an installation token gets: `Resource not accessible by integration`, no rate-limit headers. `longLimit()` is a 403 with `x-ratelimit-remaining: 0` and `x-ratelimit-reset` 10 minutes after `now`, so `request` throws at once.
- `MISFIT` is `GitHub sent a user HydraLoop cannot read for GET /user.` `NO_ACTOR` is `GitHub answered 403 to GET /user, and GITHUB_ACTOR holds no login.`

## Item to test

| # | describe | Tests: inputs and expected results |
| --- | --- | --- |
| 1 | `item 1: whoAmI reads GET /user` (12) | With no `login` option and `GITHUB_ACTOR` set, `whoAmI()` sends one `GET https://api.github.com/user` with `Bearer test-token-1` and `Accept: application/vnd.github+json`, no body, no sleep, and resolves `test-user`. These logins come back exactly as sent: `Test-User`, `hydraloop-test[bot]`, `TEST-USER`, `x`, 100 `a`s, `!~a-Z_0.[]`. The result is a string. Extra keys (also a nested `login`) are ignored. A 203 answer works. A short rate limit (reset 10 s away) is waited out (`[11000]`), then the login comes back. A 502 is retried after 2000 ms, then the login comes back. |
| 2 | `item 2: a login option wins` (5) | With `login` `test-bot`, `Test-Bot` or `hydraloop-test[bot]` (and `GITHUB_ACTOR` set, and a fetch answer ready with another login), `whoAmI()` resolves the option. `fetch`, the token spy and `sleep` are never called. Four calls (two in a row, two at once) all give the option, still with nothing sent. A token function that would reject is never called. |
| 3 | `item 3: a 403 that is not a rate limit falls back to GITHUB_ACTOR` (25) | `forbidden()` with `GITHUB_ACTOR` resolves the trimmed value: `test-actor`, `Test-Actor`, `hydraloop-test[bot]`, `'  test-actor  '` gives `test-actor`, `'\ttest-actor\n'` gives `test-actor`, 100 `a`s, 100 `a`s with a space around. One GET sent, no sleep. Also falls back on: a 403 with `x-ratelimit-remaining: 4999`; `GITHUB_ACTOR` set after the client is built (read at the call); a 403 after a retried 502. An empty 403 does not fall back: it rejects with `GitHub answered 403 to GET /user.` (changed in round 1). Rejects with `NO_ACTOR`, status 403, `GET`, `/user`, tries 1 when `GITHUB_ACTOR` is unset, `''`, `'   '`, `'\t\n'`, 101 `a`s, 101 `a`s with spaces around, or holds a space, a tab, `é`, ` `, `\u0001` or `\u007f` inside (no `probe7` in the message). After 502, 503, 403 the error has tries 3. With `Object.prototype.GITHUB_ACTOR` set and no own key: rejects with `NO_ACTOR`. |
| 4 | `item 4: no fallback on any other failure` (11) | `GITHUB_ACTOR` is `test-actor` in each. A 401 rejects with `GitHub answered 401 to GET /user: Bad credentials.`, 401, tries 1. A 404 with `...404 to GET /user: Not Found.`. Five 500s with `GitHub answered 500 to GET /user.`, tries 5, waits `[2000, 4000, 8000, 16000]`. Five network errors with `Could not reach GitHub for GET /user.`, status null, tries 5. `longLimit()` with `GitHub rate limit on GET /user: the wait is not under 5 minutes.`, 403, tries 1, no sleep. The same for a reset exactly 5 minutes away, a 403 with `retry-after: 600`, and a 429 with `retry-after: 600` (status 429). A 200 that is not JSON with `GitHub sent a body that is not JSON for GET /user.`. A token function that rejects: `whoAmI` rejects with that same error object (`toBe`), nothing sent. A token with a space: the `request` error (status null, tries 0), nothing sent. |
| 5 | `item 5: a GET /user answer whoAmI cannot read` (27) | Each rejects with `MISFIT`, status 200, `GET`, `/user`, tries 0, one fetch, no fallback (`GITHUB_ACTOR` is set): the answer `'probe7'`, `7`, `true`, `null`, an array holding a user, `{}`, an object with no `login`; `login` `null`, `7`, `true`, an object, an array, `''`, 101 `a`s, with a space inside, with spaces around (no trim), with a line end, a tab, `é`, ` `, `\u0001`, `\u007f`. An empty 200 body. A 203 misfit names 203. `{"id":1,"__proto__":{"login":"test-user"}}` (an own `__proto__` key) is a misfit. `{ id: 1 }` with `Object.prototype.login` set for the call is a misfit (see the note below). A `login: ''` answer does not fall back to `GITHUB_ACTOR`. |
| 6 | `item 6: the cache` (11) | Two calls in a row: one fetch, one token read, same login. Two at once: one fetch, both `test-user`. A call made while a slow fetch is held: one fetch, both resolve. A 401, then a call: the second fetches and resolves, a third sends nothing (2 fetches). A misfit is not cached. Two calls at once during a 401: both reject, one fetch; the next call fetches and resolves. A fallback answer is cached: `test-actor-1`, then `GITHUB_ACTOR` changed to `test-actor-2` and then unset, both later calls give `test-actor-1`, one fetch. A 403 with no `GITHUB_ACTOR` is not cached: set it, call again, a second fetch and it resolves. A token failure is not cached: the second call reads the token again and resolves. Two clients with their own fetch each fetch once, each gives its own login. Two clients on one fetch send two GETs. |
| 7 | `item 7: the type and the fake` (6) | Type checks (`expectTypeOf`, run by `npm run typecheck`): `GitHubClient['whoAmI']`, `core.GitHubClient['whoAmI']` (the barrel) and `FakeGitHub['whoAmI']` are each `() => Promise<string>`. The real client has `whoAmI` as a function. `new FakeGitHub({ login: 'Test-Bot' }).whoAmI()` gives `Test-Bot` and `writes` stays `[]`. `new FakeGitHub().whoAmI()` gives `test-bot`, the author of an issue it creates. After one `createIssue`, two `whoAmI` calls leave `writes` at length 1. A `FakeGitHub` typed as `GitHubClient` gives its login. |
| 8 | command | Prove phase: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`. |
| 9 | command | Prove phase: `git diff --name-only origin/main...HEAD` lists only the allowed files. |

## Fails before the build

On the branch at `80e31d4` (no `whoAmI`).

- `npx vitest run test/core/github/whoami.test.ts`: `Test Files 1 failed (1)`, `Tests 96 failed | 1 passed (97)`. Each call test fails with `<client>.whoAmI is not a function` (on the real client and on `FakeGitHub`). The one that passes is the `expectTypeOf` test: vitest strips types, so it proves nothing until `npm run typecheck` runs.
- `npm run typecheck` fails, as it must: 78 errors, all `TS2339` (`Property 'whoAmI' does not exist on type 'GitHubClient'`, and on `FakeGitHub`), all in `whoami.test.ts`.
- `npx eslint test/core/github/whoami.test.ts`: 103 errors, all from the missing method (74 `no-unsafe-call`, 25 `no-unsafe-argument`, 4 `no-unsafe-assignment`).
- `npx prettier --check`: clean. The file is ASCII only: `é`, ` `, `\u0001` and `\u007f` are escape text.

The tester also ran the tests against a throwaway build of the spec, in a copy of the repo outside the worktree (nothing from it is committed). All 97 passed, the full suite passed (6786), `npm run typecheck` was clean, and `npx eslint` and `npx prettier --check` on the file were clean. Each of these one-change breaks failed at least one test: a rate limit falls back; `GITHUB_ACTOR` not trimmed; a failed lookup cached; no cache; `login` read through `in` (the prototype); any non-blank login taken and trimmed; the 403 error's tries fixed at 1; `GITHUB_ACTOR` read through the prototype; another error wrapped instead of passed on as it is.

## Notes for the builder

- Read the `login` option as an own key. `createClient` keeps a plain-object copy of the options, so `this.options.login` also finds a `login` on `Object.prototype`. Item 5's prototype test sets `Object.prototype.login` for one call and expects a misfit; with `this.options.login` the call gives the polluted value and sends nothing. Use `Object.hasOwn(this.options, 'login')` (as D-058 and D-064 read answers). The `updateIssue` and `updateComment` guards read `this.options.login` the same way today; that is out of scope here.
- `process.env` falls back to `Object.prototype` for a missing key (checked on Node: `Object.prototype.X = 'p'` makes `process.env.X` give `'p'`). So spec item 3's "own key only" needs `Object.hasOwn(process.env, 'GITHUB_ACTOR')`; a test checks it.
- Spec item 4 says "the same error object `request` threw". The tests cannot see `request`'s object, so they check its exact message, status, method, path and tries; for a token function that rejects, they check the very object (`toBe`).

## Approved test files

| File | git hash-object |
| --- | --- |
| `test/core/github/whoami.test.ts` | `a0c3939be7ccad752dbcd543f5f58973a39e069a` |

## Changed in review round 1

The security reviewer showed that a short 403 rate limit that ran out of its retries reached the `GITHUB_ACTOR` fallback. The fallback now takes only GitHub's 403 `Resource not accessible by integration`. One approved test changed: `falls back on a 403 with no body` is now `does not fall back on a 403 with no body`, since a 403 with no body is not that answer. The round 2 code reviewer checks this change. New file `test/core/github/whoami-403.test.ts` (8 tests) covers the rate limit that ran out, a secondary rate limit, other 403 messages, the integration 403, and the guards' own-key read of `login`. Before the fix, 7 of its 8 tests failed.

| File | git hash-object |
| --- | --- |
| `test/core/github/whoami.test.ts` | `d539b29245a740e02888118bf5f4fe3bcf0db07e` |
| `test/core/github/whoami-403.test.ts` | `a982c7098696dfb62a98d1632bc484d223a63012` |
