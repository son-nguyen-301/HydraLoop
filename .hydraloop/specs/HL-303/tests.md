# Tests: HL-303 Add pagination

Which test proves which acceptance item of `spec.md`. One new file, `test/core/github/paginate.test.ts`, 135 tests. It imports `paginate`, `parseLinkHeader`, `PAGE_SIZE` and the type `PaginateOptions` from `src/core/github/request.ts`, and the core from `src/core/index.ts`, so it fails until the build adds them.

How the file works:

- No test calls the network, runs the real `gh` or waits for real time. Every token is made up: `test-token-1`, `test-token-env-1`, `test-token-env-2`.
- `U` is `https://api.github.com/repos/o/r/issues` and `PATH` is `/repos/o/r/issues`, as in the spec.
- `fakeFetch(...answers)` is a `vi.fn<Fetch>` that gives the answers in order. An answer is a function that builds a fresh `new Response(...)` (a body reads only once). Past the last answer it rejects. Builders: `json(status, body, headers)`, `text(status, body, headers)`, `empty(status, headers)` (null body). Tests that must stop early give the fetch one answer more than they expect to use, so an extra page would be read and counted.
- `setup(...answers)` gives the fakes for one call: `fetch`, a `sleep` that records its waits and resolves at once, `now: () => NOW` with `NOW` = `1_800_000_000_000` (a whole second), a `token` option that gives `test-token-1`, and `log: { debug }`. `waits()`, `lines()` and `urls()` read what sleep, the log and fetch got.
- `link([url, rel], ...)` writes a `Link` header as GitHub does: `<url>; rel="rel"`, joined by `, `. `items(a, b)` gives `{ n: a }` to `{ n: b }`. `threePages()` gives the 3 pages of item 1.
- `failureOf(run)` gives what the call throws or rejects with, so a sync throw and a rejection both count.
- `expectApiError(err, { status, path, tries, message })`: a `GitHubApiError` and a `HydraError`, `code` `GITHUB_ERROR`, `exitCode` 21, `method` `GET`, these four fields equal, `cause` undefined.
- `expectTypeError(err, message)`: a `TypeError`, not a `HydraError`, with exactly this message, and the message does not hold the marker `probe7` (case ignored).
- `expectMap(value, entries)`: a `Map` of exactly these entries. Order is not checked.
- A shared `beforeEach` clears the token cache and spies on `process.stdout.write`, `process.stderr.write` and `console.log`, `info`, `warn`, `error`, `debug` (each stubbed to do nothing). The shared `afterEach` restores the spies, unstubs env and globals, goes back to real timers, clears the token cache, and then checks that the spies got zero calls in the test. So every test is also a no-output test (item 8).

## Item to test

| # | describe | Tests: inputs and expected results |
| --- | --- | --- |
| 1 | `item 1: 3 pages` | `paginate('/repos/o/r/issues', { state: 'open' })` on pages of 100, 100 and 37 items. Page 1: next `U?state=open&per_page=100&page=2`, last `...&page=3`. Page 2: next `...&page=3`, prev and first `...&page=1`, last `...&page=3`. Page 3: prev `...&page=2`, first `...&page=1`. Gives `{ n: 1 }` to `{ n: 237 }` in order. 3 fetches to `U?state=open&per_page=100`, then the page 2 and page 3 links as given, each method `GET` with exactly the 4 headers of `request` (`Bearer test-token-1`). No sleep. |
| 2 | `item 2: the limit` | On the 3 pages (one `it.each`): limit 1 gives `[{ n: 1 }]` after 1 fetch; 100 gives 100 after 1; 101 gives 101 after 2; 200 gives 200 after 2; 201 gives 201 after 3; 237 and 1000 give 237 after 3. The URLs are the first ones of `[page 1, page 2, page 3]`. One page of 5 with no `Link` and limit 10 gives 5 after 1 fetch. A page of 3 with a next link to `https://example.com/x` and limit 3 gives the 3 items after 1 fetch, with no error (step 5: "whatever the `Link` header says"). |
| 3 | `item 3: the first URL` | One page `[]` each; the one fetch URL. `/repos/o/r/issues`, no params: `U?per_page=100`. `{ state: 'open', labels: 'task,P0' }`: `U?state=open&labels=task%2CP0&per_page=100`. `/repos/o/r/issues?state=all&per_page=30` with `{ state: 'open' }`: `U?state=open&per_page=100`. `{ per_page: 5 }`: `U?per_page=100`. `{ page: 3, draft: true, q: 'a b' }`: `U?page=3&draft=true&q=a+b&per_page=100`. `https://api.github.com/repos/o/r/issues?state=closed`: `U?state=closed&per_page=100`. `/repos/o/r/issues#top`: `U?per_page=100`. `{}`: `U?per_page=100`. |
| 4 | `item 4: parseLinkHeader` | Every row of the spec's examples table: the two GitHub URLs give `next` and `last`; `labels=a,b` keeps the comma; `title="x, y; rel=last"` then `rel="next"` gives only `next`; `<a>;rel=next`; `REL="Next"`; `rel="prev next"` gives both; the first `next` entry wins; the first `rel` param wins; `__proto__` and `constructor` are plain keys (`get` gives `a` and `b`, `Object.prototype` untouched); `junk, <b>; rel="next"` gives `next` → `b`; `<b; rel="last"` with no `>` is dropped; `<a>`, `<a>; rel=""`, `<a>; title="next"` give an empty Map; `rel="\"next\""` gives `"next"` → `a`; `rel=next junk, <b>; rel=last` gives `next` and `last`. From the spec text: `<a> junk; rel=next` gives an empty Map. Also: `<a>; rel = next` (spaces around `=`); `\t<a>\t;\trel\t=\t"next"`; `rel="prev\tnext"` gives both; `<a>; rel=` gives an empty Map (an empty rel); `rel="NE\u212AT"` gives the key `ne\u212At` (only A-Z folded); `<a>; rel=next , <b>; rel=last` gives both. `null`, `''`, `42`, `undefined`: an empty Map, no throw. A new Map per call: two calls are not the same object, and changing one result changes no later result. Linear time: a header of 1,000,000 characters made of each of `<`, `>`, `,`, `;`, `"`, `\`, `<a>; rel=`, `<a>;rel="` and a space gives a Map in under 1000 ms (`performance.now()`). |
| 5 | `item 5: next links` | No `Link`: 1 fetch, page 1's items. Only prev, first and last: 1 fetch. `rel="Next"`: followed, 2 fetches to `U?per_page=100` and the link. An empty page `[]` with a next link: followed, gives page 2's item. A next link to `https://example.com/x`, `http://api.github.com/x`, `https://api.github.com.example.com/x`, `https://api.github.com@example.com/x`, `https://api.github.com//x`, `/repos/o/r/issues?page=2`, `https://api.github.com/x y`, `https://api.github.com/\u00e9`: `GitHubApiError` `GitHub sent a next link HydraLoop cannot follow for GET /repos/o/r/issues?per_page=100.`, status 200, path `/repos/o/r/issues?per_page=100`, tries 0, no cause; the message holds neither `example.com` nor the link; 1 fetch. A next link equal to `U?per_page=100`: `GitHub sent a next link to a page already read for GET /repos/o/r/issues?per_page=100.`, status 200, tries 0, 1 fetch. Page 2 whose next is page 2: the same line for `/repos/o/r/issues?per_page=100&page=2`, 2 fetches. Page 3 whose next is page 1: the same line for `...&page=3`, 3 fetches. |
| 6 | `item 6: page errors` | First page `{}`, JSON `null`, an empty 200 body, `"x"`, `5`: `GitHubApiError` `GitHub sent a page that is not a list for GET /repos/o/r/issues?per_page=100.`, status 200, method GET, tries 0, no cause, `GITHUB_ERROR`, exit 21, 1 fetch. A 204 first page: the same with status 204. Page 2 `{ message: 'x' }`: the same line for `/repos/o/r/issues?per_page=100&page=2`, status 200, 2 fetches. A 404 `Not Found` on page 2: status 404, page 2 path, tries 1, `GitHub answered 404 to GET /repos/o/r/issues?per_page=100&page=2: Not Found.`, exactly 2 fetches. A 502 then a 200 on page 2: all 4 items, waits `[2000]`, 3 fetches (page 1, page 2, page 2). A 429 `retry-after: 1` then a 200 on page 1: waits `[1000]`, 2 fetches. |
| 7 | `item 7: input checks` | Each case: a `TypeError` (not a `HydraError`) with the exact message of the spec, no `probe7` in it, and neither `token` nor `fetch` is called. Paths (path message): `undefined`, `null`, `42`, `''`, `repos/probe7`, `//probe7`, `/probe7 x`, `/probe7\n`, `/\u00e9probe7`, `https://example.com/probe7`, `https://api.github.com.example.com/probe7`, `http://api.github.com/probe7`, `https://api.github.com//probe7`, `/.//probe7`; also `/a/..//probe7`, `/%2e//probe7`, `/..//probe7` and `https://api.github.com/.//probe7`, whose `href` path starts with `//` once `URL` drops the dot segments (step 2). Params (params message): `null`, `[]`, `'probe7'`, `42`, and an object whose `probe7` holds `null`, `undefined`, `{}`, `[]`, `NaN`, `Infinity`, `1n`, `Symbol('probe7')` or `() => 1`. Limits (limit message): `0`, `-1`, `1.5`, `NaN`, `Infinity`, `'5'`, `2 ** 53`, `null`. Bad path, params and limit together: the path message, for `//probe7` with `{ probe7: null }` and limit 0, for `/.//probe7` with `{ probe7: null }` and limit 0, and for `/.//probe7` with no params and limit 0 (the `href` check is part of the path check). Bad params and limit: the params message. Taken: `/./repos/o/r/issues` (a dot segment that leaves one `/`) fetches `U?per_page=100`; limit `Number.MAX_SAFE_INTEGER`; params with an inherited `null` key, a non-enumerable `null` key and a symbol key holding `null`, plus own `state: 'open'` (URL `U?state=open&per_page=100`); params with no prototype. |
| 8 | `item 8: the options` | The `token` option is called 3 times on item 1's pages. A 502 then a 200 on page 1 logs exactly `GitHub GET /repos/o/r/issues?per_page=100: answered 502. Retry 1 of 4 in 2 s.` A 403 with `x-ratelimit-remaining: 0` and reset `NOW_S + 30` on page 1 waits `[31000]` (so `now` reaches `request`). Options with `idempotent: false` added: a 502 page is still retried (2 fetches, `[2000]`). No options at all: fake timers, `GITHUB_TOKEN` and `GH_TOKEN` stubbed, global `fetch` stubbed; `paginate('/repos/o/r/issues')` gives the page's items after 1 fetch to `U?per_page=100` with `Bearer test-token-env-1`. In every test of the file, the shared `afterEach` checks zero calls to stdout, stderr and the 5 console methods. |
| 9 | `item 9: exports` | `PAGE_SIZE` is 100. `paginate` and `parseLinkHeader` are functions; `core.paginate`, `core.parseLinkHeader`, `core.PAGE_SIZE` are the same values (`toBe`) as in `request.ts`. `core.QueryValue` (a string, a boolean, a number), `core.QueryParams` and `core.PaginateOptions` are used as types (typecheck proves the export), and `core.paginate<{ n: number }>` with them and `limit: 2` gives 2 items from `U?state=open&draft=true&page=2&per_page=100`. |
| 10 | command | Prove phase: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm ci && npm run check`. |
| 11 | command | Prove phase: `git diff --name-only origin/main...HEAD`, `git diff origin/main...HEAD -- test/core/github/request.test.ts` (empty), `grep -rn -i graphql src/core/github/`. |
| 12 | command | Prove phase: `grep -n 'paginate' docs/architecture.md`, the `request.ts` line in the "Core" list. |

## Fails first

On the branch before the code (no `paginate`, `parseLinkHeader`, `PAGE_SIZE` or the three types in `src/core/github/request.ts`).

`npx vitest run test/core/github/paginate.test.ts`: exit 1.

~~~
 FAIL  test/core/github/paginate.test.ts > item 1: 3 pages > gives the 237 items in order after 3 GETs with the 4 headers, to the first URL then the next links
TypeError: paginate is not a function

 Test Files  1 failed (1)
      Tests  135 failed (135)
~~~

Every test fails: `paginate is not a function`, `parseLinkHeader is not a function`, or an assertion on the error class, message, `PAGE_SIZE` or the export.

`npx vitest run` (all files): `Test Files  1 failed | 61 passed (62)`, `Tests  135 failed | 4155 passed (4290)`. The earlier tests still pass.

`npm run typecheck`: 14 errors, all in the new file and all from the missing exports: 4 TS2305 (`PAGE_SIZE`, `paginate`, `parseLinkHeader`, `PaginateOptions` not exported by `request.ts`), 5 TS2339 (`paginate`, `parseLinkHeader`, `PAGE_SIZE` missing on the core and the module), 5 TS2694 (`QueryValue`, `QueryParams`, `PaginateOptions` missing on the core).

`npx eslint test/core/github/paginate.test.ts`: 83 errors, all from the missing exports, so the types resolve to error or `any`: 47 `no-unsafe-call`, 19 `no-unsafe-assignment`, 9 `no-unsafe-return`, 5 `no-unsafe-member-access`, 3 `no-unnecessary-type-assertion` (a cast to `string | null` or `string` is not needed while the receiver's type is an error type; it is needed once the real types exist).

The tester also ran the tests against a throwaway build of the spec, in a copy of the repo outside the worktree (the worktree's `src/` was not touched). All 135 passed, the whole suite passed (`62 passed`, `4290 passed`), and `npx eslint` on the test file and the typecheck of the test file were clean. Of 15 one-change breaks of that build, each failed at least one test: no limit; `toLowerCase` as the fold; no `per_page`; every option passed on to `request`; the last entry for a rel wins; the last `rel` param wins; only the last URL remembered; the fragment kept; junk after a rel drops the rel; `tries: 1`; `Number.isInteger` for the limit; `getOwnPropertyNames` for the params; no `//` check on the first URL's `href` (5 path tests fail); on a `<` with no `>`, step one character and search again with `indexOf` (a quadratic rescan: 6.4 s on 1,000,000 `<`, where the linear build takes at most 50 ms on any of the 9 inputs); the `href` check run after the params and limit checks (the 2 `/.//probe7` order tests fail).

## Notes for the builder

1. The Map compare ignores order, but each key and value must match and the size must be equal.
2. The input-check tests accept a sync throw or a rejection.
3. Once `limit` items are read, return before the next link is read or checked: a test gives a bad next link on that page and expects the items.
4. Item 7 passes bad values through casts (`as string`, `as unknown as PaginateOptions`), so the TypeScript types of `paginate` can stay narrow.

## Spec notes

None open. Round 1 notes were settled by `a350b08` (the 1,000,000 character inputs, the item 8 reset, the limit reading). The order of the `href` check was settled by `bc3a377`: it is part of the path check.

## Approved test files

Approved by the test spec review, round 2. A change to this file needs the code reviewer's OK (LOOP.md section 10).

| File | git hash-object |
| --- | --- |
| `test/core/github/paginate.test.ts` | `5e16451ecfe021c10f8c9842012ed90337359de5` |

## Added in review round 1

Item 13 (`spec.md`) is in its own file, `test/core/github/paginate-limits.test.ts`, 9 tests, written by the builder from the round 1 findings: the page cap and the dot-segment check on next links. The approved `paginate.test.ts` is unchanged. Without the fix the file fails (no `MAX_PAGES`).
