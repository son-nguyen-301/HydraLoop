# Tests: HL-313

The acceptance tests live in `test/core/github/dependencies.test.ts`, in four new describes named `HL-313 item N: ...` at the end of the file. Items 1 and 2 drive the real client through a fake `fetch` and the made-up token `test-token-1`. Item 3 drives `FakeGitHub`. Item 4 is type checks (`npm run typecheck`) plus two runtime checks. No test calls GitHub, npm or a model.

Helpers added in that file: `summary(total, open)` builds a summary as GitHub sends it, `withSummary` and `noSummary` build REST issues, `text` gives a raw body, `fresh(client, ...args)` calls `freshBlockers` past the types, and `BAD_SUMMARIES` lists the summaries that do not fit.

## Acceptance items

| # | Test (describe > test) | Input | Expected |
| --- | --- | --- | --- |
| 1 | `HL-313 item 1` > `reads 0 through getIssue` | `GET /issues/7` with `total_blocked_by: 0` | `total_blocked_by` 0, 9 keys, frozen |
| 1 | > `reads a count as a number, not the open count blocked_by` | `total_blocked_by: 3`, `blocked_by: 1` | 3, type number |
| 1 | > `counts closed blockers: blocked_by 0 with total_blocked_by 2 gives 2` | `blocked_by: 0`, `total_blocked_by: 2` | 2 |
| 1 | > `reads the largest safe count` | `2**53 - 1` | that number |
| 1 | > `ignores the other keys of the summary` | other keys hold the probe | 4, no error |
| 1 | > `gives null when the answer has no summary key, as for a PR` | no `issue_dependencies_summary` key | `null` |
| 1 | > `gives null when the summary is null` | summary `null` | `null` |
| 1 | > `getIssue gives the misfit error for a summary that is %s` (14 cases) | a string, a number, true, an array, an empty array, an object without `total_blocked_by`, an empty object, `total_blocked_by` null, -1, 1.5, `'1'`, the probe, `2**53`, an object | `GitHubApiError`, `GITHUB_ERROR`, tries 0, `GitHub sent an issue HydraLoop cannot read for GET /repos/o/r/issues/7.`, no probe, one fetch |
| 1 | > `gives the misfit error when total_blocked_by sits only on the prototype` | raw JSON `{"__proto__":{"total_blocked_by":1}}` | the misfit error |
| 1 | > `reads the count of each listIssues item: 0, a number, closed counted, none` | five items: 0, 5, 1 with `blocked_by` 0, no key, null | `[0, 5, 1, null, null]` |
| 1 | > `listIssues gives the misfit error for an item whose summary is %s` (14 cases) | `BAD_SUMMARIES` on item 2 | the misfit error for `GET /repos/o/r/issues` |
| 1 | > `reads the count of each listBlockedBy item: 0, a number, closed counted, none` | five items, one closed | `[0, 2, 3, null, null]` |
| 1 | > `listBlockedBy gives the misfit error for an item whose summary is %s` (14 cases) | `BAD_SUMMARIES` on item 2 | the misfit error for `GET .../7/dependencies/blocked_by` |
| 2 | `HL-313 item 2` > `sends one GET of the blocked-by path with only per_page=100 and gives the open blockers` | one open blocker | one GET, `per_page=100` only, Bearer token, the Issue |
| 2 | > `sends the GET on every call: two calls, two GETs` | two calls | two GETs of the blocked-by path |
| 2 | > `sends the GET even when the issue count is 0, and finds a blocker the count missed` | `getIssue(7)` gives 0, then two `freshBlockers(7)` | both give the blocker; calls are `GET /7`, `GET blocked_by`, `GET blocked_by` |
| 2 | > `sends only the blocked-by GET: no read of the issue itself` | empty list | one GET of the blocked-by path |
| 2 | > `reads every page through the Link next` | two pages, one closed on page 1 | `[30, 18]`, second GET is the next URL |
| 2 | > `gives only the open blockers, in GitHub's order` | closed 9, open 40, closed 2, open 1, open 25 | `[40, 1, 25]`, ids `[10, 20, 30]` |
| 2 | > `does not read the count: an open blocker is given whatever the summaries say` | blockers with count 0 and no summary | both given |
| 2 | > `keeps a blocker from another repo as GitHub gives it` | closed local, open from `test-other/x` | the other repo's issue |
| 2 | > `gives [] when every blocker is closed` | two closed | `[]`, plain array |
| 2 | > `gives [] for an empty list, a new plain array each call` | two empty lists | `[]`, not the same array |
| 2 | > `passes a 404 through as the request error it is` | 404 | `GitHub answered 404 to GET ...?per_page=100: Not Found.`, tries 1 |
| 2 | > `passes a 403 through as the request error it is` | 403 | the 403 request error |
| 2 | > `passes a misfit item through, also a closed one` | closed item with id the probe | the misfit error |
| 2 | > `sends the GET again after a 502, as a read` | 502 then a list | one wait of 2000 ms, the blocker |
| 2 | > `refuses number %s before the token is read` (20 cases) | `'1'` and the 19 `BAD_NUMBERS` of HL-312 (0, -0, -1, 1.5, NaN, Infinity, `2**53`, `'7'`, 7n, null, undefined, Proxies, ...) | `TypeError` `freshBlockers: number must be a whole number of 1 or more`; no fetch, no token read, no Proxy trap |
| 2 | > `refuses a call with no arguments` | none | the same `TypeError`, nothing sent |
| 3 | `HL-313 item 3` > `an issue carries its link count, open or closed, as blockedBySummary has it` | issue 3 blocked by closed 1, open 2, PR 4 | each issue's count equals `blockedBySummary(n).total_blocked_by`; 3 gives 3 |
| 3 | > `a closed blocker still counts` | close 2 | `blocked_by` 0, `total_blocked_by` 3, `getIssue(3)` gives 3 |
| 3 | > `a PR item gives null, also as a blocker` | `getIssue(4)`, `listBlockedBy(3)` | `null` for the PR |
| 3 | > `every call that gives an Issue carries the field` | seedIssue, listIssues, createIssue, updateIssue, closeIssue, listBlockedBy | the count on each; 9 keys, frozen |
| 3 | > `the count follows addBlockedBy and removeBlockedBy` | add and remove a link | count moves with the links |
| 3 | > `freshBlockers gives the open blockers in link order, as Issues` | `freshBlockers(3)` | `[2, 4]`, equal to the open part of `listBlockedBy(3)` |
| 3 | > `freshBlockers drops a blocker once it closes, and gives [] when none is open` | close 2, close 3 | `[4]`, then `[]` |
| 3 | > `freshBlockers logs no write` | good call, missing issue, bad number | `writes` is `[]` |
| 3 | > `freshBlockers on a missing issue rejects as listBlockedBy does` | issue 99 | the same 404 error as `listBlockedBy(99)` |
| 3 | > `freshBlockers refuses number %s with the real TypeError` (6 cases) | 0, -1, 1.5, `'1'`, NaN, undefined | the fixed `TypeError`, no write |
| 4 | `HL-313 item 4` > `Issue has exactly 9 keys, total_blocked_by number \| null` | type | `keyof Issue` is the 9 names; field is `number \| null`; same through the core barrel |
| 4 | > `GitHubClient has freshBlockers(number): Promise<Issue[]>` | type | on `GitHubClient`, the core barrel and `FakeGitHub` |
| 4 | > `the client from createClient has freshBlockers as a function` | runtime | a function; the core barrel exports no `freshBlockers` |
| 4 | > `takes a typed call with await` | `const got: Issue[] = await client.freshBlockers(7)` | compiles; count 0 |

Items 5 and 6 are command proofs for the builder.

## Old tests changed

Only the expected value for the new key and the key lists changed. No other rule changed.

- `test/core/github/dependencies.test.ts`: `ISSUE_KEYS` has 9 keys; `issue()` sets `total_blocked_by: 0`, since `REST_ISSUE` has a summary with `total_blocked_by: 0`; the HL-312 type test of `Issue` has the new field. The header names the HL-313 describes.
- `test/core/github/issues.test.ts`: `ISSUE_KEYS` has 9 keys; `ISSUE` has `total_blocked_by: null`, since `REST_ISSUE` there has no summary.
- `test/core/github/client-types.test.ts`: the sample `issue` has `total_blocked_by: null`; the `Issue` type test has the new field.
- `test/support/fake-github.test.ts`: `ISSUE_KEYS` has 9 keys; `getIssue gives a PR as an issue` expects `total_blocked_by: null`.

## Fails first

Run on the branch before any product code (`npx vitest run`, after `npm run format`):

- 153 tests fail, 6944 pass, in 3 files.
- HL-313 describes: 104 fail. Item 1: 52, item 2: 35, item 3: 15, item 4: 2. The 2 item 4 tests that pass are type-only; they fail in `npm run typecheck`.
- Old tests that now expect the new key: 49 fail (`issues.test.ts` 41, `dependencies.test.ts` 6, `fake-github.test.ts` 2).
- `npm run typecheck`: 52 errors, all in tests, all from the missing `total_blocked_by` field and `freshBlockers` method. `npm run lint` has 17 errors from the same missing types.

Excerpt:

~~~
FAIL  HL-313 item 1: ... > reads 0 through getIssue
AssertionError: expected { id: 1007, number: 7, …(6) } to deeply equal { id: 1007, number: 7, …(7) }

FAIL  HL-313 item 1: ... > getIssue gives the misfit error for a summary that is a string
AssertionError: expected true to be false // Object.is equality

FAIL  HL-313 item 2: freshBlockers > refuses number 0 before the token is read
AssertionError: expected [Function] to not throw an error but 'TypeError: Cannot read properties of …' was thrown

FAIL  HL-313 item 3: ... > an issue carries its link count, open or closed, as blockedBySummary has it
AssertionError: expected undefined to be +0 // Object.is equality
~~~

## Approved test files

Small depth: no stage reviewer. The code reviewer checks the test spec in review (LOOP.md section 8).

- `test/core/github/dependencies.test.ts` `4799a333a426b2fd70afd5fea593e49084ce75d5`
- `test/core/github/issues.test.ts` `bf630029ae0347dd5586d57da5001043cb56b853`
- `test/core/github/client-types.test.ts` `b515159493160e0fb636ce706ca1760df99afe58`
- `test/support/fake-github.test.ts` `34ff032e5ad3c9161b53d166916445e51e880565`

## Changed during build

Three expected values were wrong in the approved tests. The code did not change for them. The code reviewer must OK this (LOOP.md section 10).

- `test/support/fake-github.test.ts`, "createIssue and createComment write as the login, or test-bot with none" and "seedIssue defaults": both compare a whole fake `Issue` and missed the new key. Each now expects `total_blocked_by: 0` (no links). Same kind of change as the other old tests.
- `test/core/github/dependencies.test.ts`, "HL-313 item 3 ... a closed blocker still counts": it expected `blockedBySummary(3)` to be `{ blocked_by: 0, total_blocked_by: 3 }` after issue 2 closes. Its own `world()` links open PR 4 as a blocker of 3, and D-069 counts an open blocker in `blocked_by`, so the right value is `blocked_by: 1`. The test's point (the closed blocker still counts in `total_blocked_by`, which stays 3) is kept.

The hashes above are the files after this change.
