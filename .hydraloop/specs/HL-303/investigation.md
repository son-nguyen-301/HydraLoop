# Investigation: HL-303 Add pagination

Issue #48. Story #45 (3.1 REST client with token lookup, retries and pagination). Epic #44. Sprint 2. P0, `size:small`.

## What exists today

- `src/core/github/request.ts` (HL-302): `request(method, path, body?, options?)`, the one REST call to `https://api.github.com`. It takes a path that starts with one `/` and holds only visible ASCII, or a full URL with the `https://api.github.com/` prefix. It gives `{ status, data, headers }`, retries 5xx and network errors, waits out rate limits, and throws `GitHubApiError` (`GITHUB_ERROR`) with `status`, `method`, `path` and `tries` (D-052 to D-054). A wrong argument throws a `TypeError` with a fixed message, before the token is read.
- `RequestOptions`: `fetch`, `sleep`, `now`, `token`, `log`, `idempotent`. Tests pass fakes for all of them.
- `src/core/index.ts` already has `export * from './github/request.js'`, so a new export in `request.ts` reaches the core barrel with no change there.
- `docs/architecture.md` "Core" has one line for `request.ts`.
- `test/core/github/request.test.ts` shows the fake `fetch` pattern: one fresh `Response` per answer.
- No code follows a `Link` header today. Nothing calls `request` yet.

## What the issue asks

`paginate(path, params)` asks for `per_page=100` and follows the `next` link in the `Link` header until there is none. A `limit` option stops early. A small function parses the `Link` header and is tested on its own. File: `src/core/github/request.ts`. Proof: `test/core/github/paginate.test.ts` returns all items from 3 mocked pages and stops at the limit.

Story 3.1 accept item: "A list call with 3 pages returns all items."

## Later callers

- HL-306 `listIssues({ state, labels, milestone })` and HL-310 `listComments` (E03) list through it.
- HL-219 `nextFreeId` lists every issue and PR with `state=all` (E02).

All of them read a list endpoint whose body is a JSON array.

## Depth

Small. The issue has `size:small`. One file, one function and one helper, no new command or module, no config or marker format, no decision change. So no design stage; the spec and plan are self-checked, and a tester writes the tests (LOOP.md section 8).

## Open questions, settled here

- Params: a map of text, number or true/false values, added to the query. A query already in the path is kept. `per_page` is always 100: a caller's `per_page` is replaced.
- The next link comes from GitHub, so it is checked before it is followed: it must be a URL `request` takes (the `https://api.github.com/` prefix, visible ASCII). A link that fails, or one that points at a page already read, ends the call with `GitHubApiError`. Without the second check, a link loop would run for ever.
- A page whose body is not a JSON array ends the call with `GitHubApiError`. Lists wrapped in an object (search, check runs) are out of scope.
- The `Link` parser reads text from GitHub, so it runs in linear time and keys its result in a `Map` (memory `never/remember-a-failed-scan.md`, `markers/null-prototype-table.md`).
