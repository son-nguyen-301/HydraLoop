# Spec: HL-303 Add pagination

Depth: small. Self-checked (LOOP.md section 8).

## Goal

The core reads a whole GitHub list in one call: every page, in order, or only the first `limit` items.

## In scope

`src/core/github/request.ts` adds these exports. `src/core/index.ts` already re-exports the module, so it does not change.

- `PAGE_SIZE`: `100`.
- `MAX_PAGES`: `1000` (added in review round 1), the most pages one call reads.
- `type QueryValue = string | number | boolean` and `type QueryParams = Readonly<Record<string, QueryValue>>`.
- `interface PaginateOptions`: `fetch`, `sleep`, `now`, `token` and `log`, the same types as in `RequestOptions`, plus `readonly limit?: number`.
- `parseLinkHeader(value)` and `paginate(path, params?, options?)`, below.

### parseLinkHeader(value: string | null): Map<string, string>

Reads a `Link` header and gives a new `Map` from each rel name to its URL.

- `null`, `''`, or any value that is not a string gives an empty `Map`. It never throws.
- The header is a list of entries split by commas. A comma inside `<...>` or inside a quoted string does not split.
- An entry is optional spaces or tabs, `<`, the URL (every character up to the first `>`, kept as it is), `>`, then any number of params: optional spaces or tabs, `;`, optional spaces or tabs, a name, and an optional `=` and value. A value is a token (up to the next space, tab, `;` or `,`) or a quoted string (`"..."`, where `\` keeps the next character). Spaces or tabs may sit around the `=`.
- Where a `;` or a `,` is due and another character stands, the entry's params end: the rest up to the next comma outside quotes is skipped, and the entry keeps a rel read before it. So `<a>; rel=next junk, <b>; rel=last` gives `next` → `a`, `last` → `b`, and `<a> junk; rel=next` gives nothing for `a`.
- Param names match with A-Z folded to a-z only. The first `rel` param of an entry counts; a later one in the same entry is skipped.
- A rel value holds one or more names split by spaces or tabs. Each name is folded A-Z to a-z only and maps to the entry's URL. The first entry for a name wins.
- An entry with no `rel`, an empty rel, or one that does not start with `<` (after spaces) is skipped up to the next comma outside quotes. When no `>` closes a URL, the rest of the header is skipped.
- Linear time: one pass, no look-ahead that rescans, no regex that can backtrack. A header of 1,000,000 characters made of any one of `<`, `>`, `,`, `;`, `"`, `\`, `<a>; rel=`, `<a>;rel="` or spaces parses in under 1 second. (At this size a parser that rescans from each `<` takes several seconds.)

Examples:

| Header | Map |
| --- | --- |
| `<https://api.github.com/repositories/1/issues?per_page=100&page=2>; rel="next", <https://api.github.com/repositories/1/issues?per_page=100&page=5>; rel="last"` | `next` → the `page=2` URL, `last` → the `page=5` URL |
| `<https://api.github.com/x?labels=a,b&page=2>; rel="next"` | `next` → `https://api.github.com/x?labels=a,b&page=2` |
| `<a>; title="x, y; rel=last"; rel="next"` | `next` → `a` |
| `<a>;rel=next` | `next` → `a` |
| `<a>; REL="Next"` | `next` → `a` |
| `<a>; rel="prev next"` | `prev` → `a`, `next` → `a` |
| `<a>; rel="next", <b>; rel="next"` | `next` → `a` |
| `<a>; rel="next"; rel="last"` | `next` → `a` |
| `<a>; rel="__proto__", <b>; rel="constructor"` | `__proto__` → `a`, `constructor` → `b` (plain keys) |
| `junk, <b>; rel="next"` | `next` → `b` |
| `<a>; rel="next", <b; rel="last"` | `next` → `a` |
| `<a>`, `<a>; rel=""`, `<a>; title="next"` | empty |
| `<a>; rel="\"next\""` | `"next"` → `a` |
| `<a>; rel=next junk, <b>; rel=last` | `next` → `a`, `last` → `b` |

### paginate<T = unknown>(path: string, params?: QueryParams, options?: PaginateOptions): Promise<T[]>

1. **Input checks.** In this order, each a `TypeError` with a fixed message that never echoes the value. No token is read and nothing is fetched.
   - `path`: the `request` path rule (D-052): a string that, after the `https://api.github.com` prefix is cut when it starts with `https://api.github.com/`, starts with one `/`, not `//`, and holds only visible ASCII (U+0021 to U+007E). Message: `paginate: path must start with one / (or https://api.github.com/) and hold only visible ASCII`.
   - `params`: `undefined`, or an object that is not `null` and not an array, whose own enumerable string keys (`Object.keys`) each hold a string, a finite number or a boolean. Message: `paginate: params must be a map of text, number or true/false values`.
   - `options.limit`: `undefined`, or a safe integer of 1 or more. Message: `paginate: limit must be a whole number of 1 or more`.
2. **The first URL.** `new URL('https://api.github.com' + <path after the prefix>)`, with the fragment dropped. Each param is set with `searchParams.set(key, String(value))`, in `Object.keys` order. Then `per_page` is set to `100`. The first URL is that URL's `href`. When the href's path after `https://api.github.com` starts with `//` (as `/.//x` gives once `URL` drops the `.`), `paginate` throws the path `TypeError` above, before the token is read. This check is part of the path check in step 1, so it runs before the params and limit checks. So a query in the path stays, a param with the same name replaces it, and a `per_page` from the path or the params becomes `100`.
3. **Each page** is `request('GET', <page URL>, undefined, <page options>)`. The page options hold only `fetch`, `sleep`, `now`, `token` and `log` from `options`, as given; any other key (such as `idempotent`) is not passed. So each page gets `request`'s retries and rate-limit waits, and the `token` option is called once per page. An error from `request` rejects `paginate` with that same error; the items read so far are dropped.
4. **The page body** (`data`) must be an array. Else `paginate` rejects with `GitHubApiError` `GitHub sent a page that is not a list for GET <page path>.`
5. **Items** are added in page order. With a `limit`, once the count reaches it, `paginate` gives the first `limit` items and asks for no more pages, whatever the `Link` header says.
6. **The next page** is `parseLinkHeader(headers.get('link')).get('next')`. None: `paginate` gives the items. Else the link must start with `https://api.github.com/`, hold only visible ASCII, and the part after `https://api.github.com` must not start with `//`, neither as it is nor in `new URL(link).href` (so `https://api.github.com/a/..//x` is refused; added in review round 1); else `GitHubApiError` `GitHub sent a next link HydraLoop cannot follow for GET <page path>.` Then, when the link equals (as a string) a URL already asked for in this call, `GitHubApiError` `GitHub sent a next link to a page already read for GET <page path>.` Then, when `MAX_PAGES` pages are already read, `GitHubApiError` `GitHub sent more than 1000 pages for GET <page path>.` (added in review round 1: without it, a chain of new next links never ends, and `limit` does not help when the pages are empty). Else the link is the next page URL, as it is.

`<page path>` is the page URL with the `https://api.github.com` prefix cut, query included. Each error `paginate` throws itself (steps 4 and 6) is a `GitHubApiError` with `status` the page's status, `method` `GET`, `path` the page path, `tries` 0 (no try of a call failed; `paginate` refused an answer), and no cause. It never holds the bad link, the body or the token.

`paginate` writes nothing to stdout or stderr. The only log lines are `request`'s retry lines, through `options.log`.

`docs/architecture.md` "Core": the line for `request.ts` also names `paginate`.

## Out of scope

- Lists wrapped in an object, such as search (`items`) or check runs (`check_runs`). A later task adds a key option when a caller needs one.
- A page size other than 100.
- Streaming pages, or giving the headers of each page.
- Any caller (HL-306, HL-310, HL-219) and any CLI command.
- A change to `request` or to its approved test file `test/core/github/request.test.ts`.

## Acceptance items

Pages below are `json(200, [...], { link })` answers of a fake `fetch`. `U` is `https://api.github.com/repos/o/r/issues`.

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/github/paginate.test.ts`: 3 pages. `paginate('/repos/o/r/issues', { state: 'open' })`, pages of 100, 100 and 37 items (`{ n: 1 }` to `{ n: 237 }`). Page 1's link has `rel="next"` `U?state=open&per_page=100&page=2` and a `last`; page 2's has next `...&page=3`, `prev`, `first`, `last`; page 3's has only `prev` and `first`. Gives the 237 items in order. 3 fetches, each a GET with `request`'s 4 headers, to `U?state=open&per_page=100`, then the two next links as given. No sleep. |
| 2 | test | Same file: the limit, on the 3 pages of item 1. `limit: 1` gives `[{ n: 1 }]` after 1 fetch. `limit: 100` gives 100 items after 1 fetch (page 1 has a next link). `limit: 101` gives 101 items after 2 fetches. `limit: 200` gives 200 after 2 fetches. `limit: 201` gives 201 after 3 fetches. `limit: 237` and `limit: 1000` give 237 after 3 fetches. One page of 5 with no `Link` and `limit: 10` gives 5 after 1 fetch. |
| 3 | test | Same file: the first URL. `/repos/o/r/issues` with no params: `U?per_page=100`. `{ state: 'open', labels: 'task,P0' }`: `U?state=open&labels=task%2CP0&per_page=100`. `/repos/o/r/issues?state=all&per_page=30` with `{ state: 'open' }`: `U?state=open&per_page=100`. `{ per_page: 5 }`: `U?per_page=100`. `{ page: 3, draft: true, q: 'a b' }`: `U?page=3&draft=true&q=a+b&per_page=100`. Full URL `https://api.github.com/repos/o/r/issues?state=closed`: `U?state=closed&per_page=100`. `/repos/o/r/issues#top`: `U?per_page=100`. `{}`: `U?per_page=100`. |
| 4 | test | Same file: `parseLinkHeader` on its own, every row of the examples table, `null`, `''`, `42` and `undefined` (empty `Map`, no throw), a new `Map` per call, and the linear-time inputs of the spec, each under 1 second. |
| 5 | test | Same file: next links. No `Link` header ends after 1 fetch. A `Link` with only `prev`, `first` and `last` ends. A next link with `rel="Next"` is followed. An empty page `[]` with a next link is followed. A next link to `https://example.com/x`, `http://api.github.com/x`, `https://api.github.com.example.com/x`, `https://api.github.com@example.com/x`, `https://api.github.com//x`, `/repos/o/r/issues?page=2`, `https://api.github.com/x y`, `https://api.github.com/é`: rejects with `GitHubApiError`, `GitHub sent a next link HydraLoop cannot follow for GET /repos/o/r/issues?per_page=100.`, status 200, method GET, that path, tries 0, no cause, and its message does not hold `example.com`; no second fetch. A next link equal to the first URL, and a page 2 whose next link is page 2 again: `GitHub sent a next link to a page already read for GET <path of the page that held it>.`, status 200, tries 0; no more fetches. |
| 6 | test | Same file: page errors. A first page of `{}`, `null` (a 200 with JSON `null`), an empty 200 body, `"x"` or `5`: `GitHubApiError`, `GitHub sent a page that is not a list for GET /repos/o/r/issues?per_page=100.`, status 200, method GET, tries 0, no cause, code `GITHUB_ERROR`, exit code 21. A 204 first page: the same with status 204. A page 2 of `{ message: 'x' }`: the same with page 2's path. A 404 on page 2: the rejection is `request`'s `GitHubApiError` (status 404, path of page 2, tries 1, `GitHub answered 404 to GET <page 2 path>: Not Found.`). A 502 then a 200 on page 2: all items, sleep `[2000]`, 3 fetches. A 429 `retry-after: 1` then a 200 on page 1: sleep `[1000]`. |
| 7 | test | Same file: input checks. Each a `TypeError` (not a `HydraError`) with the exact message of the spec, the message does not hold the marker `probe7`, and neither `token` nor `fetch` is called. Paths: `undefined`, `null`, `42`, `''`, `repos/probe7`, `//probe7`, `/probe7 x`, `/probe7\n`, `/éprobe7`, `https://example.com/probe7`, `https://api.github.com.example.com/probe7`, `http://api.github.com/probe7`, `https://api.github.com//probe7`, `/.//probe7`. Params: `null`, `[]`, `'probe7'`, `42`, `{ probe7: null }`, `{ probe7: undefined }`, `{ probe7: {} }`, `{ probe7: [] }`, `{ probe7: NaN }`, `{ probe7: Infinity }`, `{ probe7: 1n }`, `{ probe7: Symbol('probe7') }`, `{ probe7: () => 1 }`. Limits: `0`, `-1`, `1.5`, `NaN`, `Infinity`, `'5'`, `2 ** 53`, `null`. A bad path wins over bad params and a bad limit; bad params win over a bad limit. |
| 8 | test | Same file: the options. The `token` option is called once per page (3 for item 1). A `log` gets `request`'s retry line for a retried page (`GitHub GET /repos/o/r/issues?per_page=100: answered 502. Retry 1 of 4 in 2 s.`). `now` reaches `request` (a 403 on page 1 with `x-ratelimit-remaining: 0` and `x-ratelimit-reset` `NOW_S + 30`, `now` fixed at `NOW`, waits `[31000]`). `{ idempotent: false }` passed at run time is not passed on: a 502 page is still retried. With no options at all (global `fetch` stubbed, token env stubbed, fake timers), a one-page call works. No test writes to stdout, stderr or the console. |
| 9 | test | Same file: exports. `PAGE_SIZE` is 100. `core.paginate`, `core.parseLinkHeader` and `core.PAGE_SIZE` are the same values (`toBe`) as in `request.ts`. `core.PaginateOptions`, `core.QueryParams` and `core.QueryValue` are used as types (typecheck proves the export). |
| 10 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm ci && npm run check` all pass. |
| 11 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/github/request.ts`, `docs/architecture.md`, `test/core/github/paginate.test.ts`, `test/core/github/paginate-limits.test.ts`, files under `.hydraloop/specs/HL-303/` and files under `.hydraloop/memory/` (never `archive/`). `git diff origin/main...HEAD -- test/core/github/request.test.ts` is empty. `grep -rn -i graphql src/core/github/` finds nothing. |
| 12 | command | `grep -n 'paginate' docs/architecture.md` finds the `request.ts` line in the "Core" list. |
| 13 | test | `test/core/github/paginate-limits.test.ts` (added in review round 1, so the approved `paginate.test.ts` stays unchanged): `MAX_PAGES` is 1000 and `core.MAX_PAGES` is the same value. 1000 pages, the last with no next link, give 1000 items. Pages that always give a new next link: after 1000 fetches, `GitHubApiError` `GitHub sent more than 1000 pages for GET /repos/o/r/issues?per_page=100&page=1000.`, status 200, tries 0, no cause. `limit: 3` on such pages gives 3 items after 3 fetches. Next links `https://api.github.com/.//x`, `/a/..//x`, `/%2e//x` and `/repos/../..//x`: the cannot-follow error after 1 fetch. A next link `https://api.github.com/repos/o/r/./issues?per_page=100&page=2` is fetched as it is. |
