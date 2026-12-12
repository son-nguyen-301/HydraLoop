# Tests: HL-311

Two files, 197 tests: `test/core/github/ci.test.ts` (163, items 1 to 6) and `test/support/fake-github-ci.test.ts` (34, item 7). Items 8 and 9 are command proofs.

Every client test builds the real client with `createClient({ repo: 'o/r' }, options)`: a fake `fetch` with a fresh `Response` per answer, a fake `sleep`, a fixed `now` and the made-up token `test-token-1`. The global `fetch` is a spy and `getToken` is wrapped in a spy through `vi.mock`; `afterEach` checks neither was called. Answers are shaped like GitHub's real ones (investigation.md) and keep extra real keys (`id`, `head_sha`, `app`, `check_suite`, `sha`, `repository`, `creator` and more).

Short names: `SHA` is `0123456789abcdef0123456789abcdef01234567`. `CR` is `/repos/o/r/commits/<SHA>/check-runs`, `ST` is `/repos/o/r/commits/<SHA>/status`. `crPage(p)` is `CR?filter=latest&per_page=100&page=p`, `stPage(p)` is `ST?per_page=100&page=p`. `PROBE` is `probe7`, a marker no error may hold.

## test/core/github/ci.test.ts

### Item 1: `getCiState gives the four states from real-shaped answers` (11)

| Test | Input | Expected |
| --- | --- | --- |
| gives none for no check runs and a status answer of state pending with no statuses | `{total_count:0, check_runs:[]}`, `{state:'pending', statuses:[], total_count:0, ...}` | `{none, []}` frozen; URLs `crPage(1)`, `stPage(1)` |
| gives success for two completed green runs, as on the head of PR #470 | `check (node 20)`, `check (node 22)`, completed/success | `{success, []}` |
| gives success for green statuses only, though the top-level state says failure | no runs; status `ci/build` success, top-level `state: failure` | `{success, []}` (top-level state not read) |
| gives pending while a run is in progress and the rest pass | one run in_progress, rest green | `{pending, []}` |
| gives pending for a pending status and green runs | status `pending` | `{pending, []}` |
| gives failure with the failed run names, then the failed status contexts | runs failure, success, cancelled, queued; statuses error, success, failure | `{failure, ['check (node 20)', 'lint', 'ci/build', 'ci/deploy']}` |
| reads a run with no conclusion key as null: a completed one fails | completed run, `conclusion` key deleted | `{failure, [name]}` |
| reads a run with no conclusion key as null: an in-progress one is pending | in_progress run, no `conclusion` key | `{pending, []}` |
| ignores extra keys, even ones that look like a state | page-level `conclusion`/`status`, item-level `state`/`conclusion`, `check_runs` on the status page | `{success, []}` |
| sends GETs with the token and gives a new result each call | two calls | 4 GETs, each `Authorization: Bearer test-token-1`; equal results |
| names the repo of client.repo as it is in the path | repo `Test-Org/repo.x` | URLs under `/repos/Test-Org/repo.x/commits/<SHA>/...` |

Every result check (`expectState`) asserts: equal to the want, keys `failed` and `state` only, result frozen, `failed` an array and frozen.

### Item 2: `ciStateOf follows every rule` (38)

| Test | Input | Expected |
| --- | --- | --- |
| gives none for no runs and no statuses, frozen | `[]`, `[]` | `{none, []}` frozen |
| passes a completed run with conclusion %s | `success`, `neutral`, `skipped` (3) | `{success, []}` |
| fails a completed run with conclusion %s | `failure`, `cancelled`, `timed_out`, `action_required`, `stale`, `startup_failure`, null, `weird`, `Success`, `''` (10) | `{failure, ['a']}` |
| holds a run with status %j pending, even with conclusion success or failure | `queued`, `in_progress`, `waiting`, `requested`, `pending`, `''`, `Completed`, `done` (8), each with conclusion success, failure and null | `{pending, []}` |
| passes a status of state success | `success` | `{success, []}` |
| holds a status of state pending pending | `pending` | `{pending, []}` |
| fails a status of state %j | `failure`, `error`, `''`, `weird`, `SUCCESS`, `Pending` (6) | `{failure, ['s']}` |
| gives success when every run and status passes | success, neutral, status success | `{success, []}` |
| gives failure over pending, naming only the failed items | pending run + timed_out run; queued run + error status | `{failure, ['b']}`, `{failure, ['s']}` |
| gives pending over success | green run, success and pending statuses | `{pending, []}` |
| names failed runs in order, then failed statuses in order | runs z, ok, a; statuses y, fine, b | `['z', 'a', 'y', 'b']` |
| names each text once, in its first place, across runs and statuses | runs a, b, a; statuses c, b, c, a | `['a', 'b', 'c']` |
| keeps names as given: no trim, no case change | `' Lint '`, `lint`, `CI`, `ci` | all four, as given |
| gives [] for failed unless the state is failure | pending, success, none | `failed` is `[]` |
| does not change or keep its inputs | push to the input after the call | input unchanged by the call, result unchanged by the push |

### Item 3: `URLs, their order, and the page edges` (24)

Four tests on both lists, then the same 10 tests run once for `'check runs'` and once for `'commit statuses'` (the status runs start with an empty check runs page).

| Test | Input | Expected |
| --- | --- | --- |
| reads every check run page, then every status page, each from page 1 | runs 100+50 (total 150), statuses 100+20 (total 120) | URLs `crPage(1)`, `crPage(2)`, `stPage(1)`, `stPage(2)`, all GET |
| sends the query in the order filter, per_page, page | empty lists | exact full URLs with `?filter=latest&per_page=100&page=1` and `?per_page=100&page=1` |
| follows no Link header | page 1 with `Link: rel="next"` | no page 2 |
| sends no status call after the check runs cap error | 10 full run pages, total 2000 | cap error; no `/status` URL |
| stops after page 1 of 100 items with total_count 100 | 100 items, total 100 | 1 page |
| reads page 2 after 100 items with total_count 101, and counts its items | 100 + 1 failed `late` | 2 pages; `{failure, ['late']}` |
| stops after a short page, even when total_count is larger | 3 items, total 500 | 1 page |
| stops after a full page when total_count is less than the items read | 100 items, total 7 | 1 page |
| stops after page 2 when 200 items reach total_count 200 | 100 + 100, total 200 | 2 pages |
| stops after a page of 0 items with total_count 0 | empty, total 0 | 1 page; `none` |
| gives 1000 items from 10 full pages with total_count 1000, and no error | 10 x 100, total 1000 | 10 pages; `success` |
| counts items on the last of 10 pages | 9 x 100 + 1 failed `last`, total 901 | 10 pages; `{failure, ['last']}` |
| rejects 10 full pages with total_count 1001 with the cap error, sending no page 11 | 10 x 100, total 1001 | `GitHubApiError` `GitHub sent more than 1000 check runs for GET <CR>.` (or `... commit statuses for GET <ST>.`), status 200, GET, path with no query, tries 0, no cause; exactly 10 pages of that list |
| gives the cap error the status of page 10 | page 10 answered 203, total 5000 | cap error with status 203 |

### Item 4: `a bad sha rejects with the TypeError, with no token read and no fetch` (16)

| Test | Input | Expected |
| --- | --- | --- |
| rejects %s (14) | upper case, one upper-case letter, 39 chars, 41 chars, a non-hex `g`, the probe padded to 40, 40 hex + `\n`, a space before, `''`, `12345`, `undefined`, `null`, `new String(SHA)`, `[SHA]` | no sync throw; a promise that rejects with `TypeError` (not `HydraError`) `getCiState: sha must be 40 lower-case hex digits`; no probe; the custom token fn, fetch and sleep not called |
| rejects a bad sha on a client with no token option, with no getToken read | client with no `token` option, `'A' x 40` | same TypeError; `getToken` spy and fetch not called |
| takes 40 lower-case hex digits, all 0 to 9 and a to f | `abcdef0123456789...` | `none`; URL holds that sha |

### Item 5: `misfit answers` (68)

The check runs misfits send no status call. Each misfit asserts: `GitHubApiError`, `GITHUB_ERROR`, exit 21, the fixed message, the page's status, GET, the path with no query, tries 0, no cause, and no `probe7` in the message.

| Test | Input | Expected |
| --- | --- | --- |
| rejects a check runs page that is %s, and sends no status call (18) | `null`, an array, text, a number, `true`; `total_count` missing, `'1'`, the probe, -1, 1.5, 2**53, `1e400`, null; `check_runs` missing, null, `{}`, the probe; `statuses` in place of `check_runs` | `GitHub sent check runs HydraLoop cannot read for GET <CR>.`, status 200; only `crPage(1)` sent |
| rejects a check run item that is %s (14) | null, an array, text, a number; `name` missing, a number, null; `status` missing, null, an object; `conclusion` a number, false, `{}`, an array | the check runs misfit |
| rejects a status page that is %s (17) | `null`, an array, text, a number, `false`; `total_count` missing, `'0'`, the probe, -1, 0.5, 2**53, null; `statuses` missing, null, `{}`, the probe; `check_runs` in place of `statuses` | `GitHub sent a commit status HydraLoop cannot read for GET <ST>.`, status 200 |
| rejects a status item that is %s (11) | null, an array, text, a number; `context` missing, a number, null; `state` missing, null, a number, an object | the status misfit |
| rejects an empty 2xx body on check runs with that status | 204, no body | check runs misfit, status 204 |
| rejects an empty 2xx body on statuses with that status | 204, no body | status misfit, status 204 |
| gives a misfit on page 2 the status of page 2 and the path with no query | page 2 answered 203 with a bad item | check runs misfit, status 203, path `CR` |
| gives a status misfit on page 2 the status of page 2 | page 2 answered 206 with a bad item | status misfit, status 206, path `ST` |
| reads total_count and check_runs as own keys only | `Object.prototype.total_count = 0`, page with no `total_count` | check runs misfit |
| reads conclusion as an own key only: an inherited success is no conclusion | `Object.prototype.conclusion = 'success'`, completed run with no `conclusion` | `{failure, ['a']}` |
| reads a status item context and state as own keys only | `Object.prototype.state = 'success'`, status item with no `state` | status misfit |
| takes a conclusion of null or missing, and any text for status and conclusion | null, missing, `odd`/`odd`; status state `odd` | `{failure, ['a', 'b', 'd']}` |

### Item 6: `errors from request pass through as they are` (6)

| Test | Input | Expected |
| --- | --- | --- |
| rejects a 422 on the check runs as request threw it, and sends no status call | 422 `No commit found for SHA: <SHA>` | `GitHub answered 422 to GET <crPage(1)>: No commit found for SHA: <SHA>.`, status 422, path `crPage(1)` (with query, as `request` sets it), tries 1; only 1 URL sent |
| rejects a 404 on the check runs as request threw it | 404 `Not Found` | `GitHub answered 404 to GET <crPage(1)>: Not Found.`, tries 1; 1 fetch |
| rejects a 404 on the status as request threw it, after the check runs | empty runs, then 404 | the 404 error on `stPage(1)` |
| rejects a 422 on check runs page 2 as request threw it, and sends nothing more | full page 1 (total 101), 422 | the 422 error on `crPage(2)`; no status call |
| rejects a 5xx after request ran out of retries, as request threw it | 5 x 502 | `GitHub answered 502 to GET <crPage(1)>.`, tries 5, waits 2000, 4000, 8000, 16000 |
| reads on after request retried a 502 (GET is retried) | 502, then a green page | `success`; `crPage(1)` twice, then `stPage(1)`; wait 2000 |

## test/support/fake-github-ci.test.ts

### Item 7: `FakeGitHub is still a GitHubClient, with getCiState (npm run typecheck)` (3)

| Test | Check |
| --- | --- |
| assigns to a GitHubClient | `const client: GitHubClient = new FakeGitHub()`; `expectTypeOf<FakeGitHub>().toExtend<GitHubClient>()` |
| types getCiState on GitHubClient as (sha: string) => Promise<CheckState> | `GitHubClient['getCiState']` equals that type; the fake's has param `[string]` and returns `Promise<CheckState>` |
| takes the seedCi lists as optional read-only arrays | first param `string`; `{ check_runs: readonly CiCheckRun[]; statuses: readonly CiCommitStatus[] }` and `{}` both fit the second |

### Item 7: `seedCi and getCiState on the fake` (31)

| Test | Input | Expected |
| --- | --- | --- |
| gives a frozen none for a sha with no seed | no seed | `{none, []}`, frozen, `failed` frozen |
| gives none for a seed with no lists, and for empty lists | `{}`; `{check_runs: [], statuses: []}` | `none` |
| gives success, pending and failure with the failed names, per sha | three seeded shas, one unseeded | `success`; `pending`; `{failure, ['check (node 20)', 'ci/build']}`; `none` |
| gives what ciStateOf gives for the seeded lists | mixed lists with a duplicate name | equal to `ciStateOf(...)`, which is `{failure, ['b', 'd', 'a', 'f']}` |
| replaces an earlier seed for the same sha, lists and all | failing seed, then `{statuses: [success]}`, then `{}` | `success` (old runs gone), then `none` |
| keeps a seed per sha: a seed of one sha does not change another | two shas | each its own state |
| keeps copies: changing the seeded arrays later does not change the result | push and replace in the input arrays after seeding | still `success`; the input is not frozen by the fake |
| gives the same result on each call | two reads | equal |
| logs nothing in writes for seedCi or getCiState | seeds and reads | `fake.writes` is `[]` |
| seedCi throws the sha TypeError at once for %s (11) | upper case, 39, 41, `g`, the probe padded, hex + `\n`, `''`, a number, undefined, null, a String object | sync `TypeError` (not `HydraError`) `getCiState: sha must be 40 lower-case hex digits`, no probe; nothing seeded; no writes |
| getCiState rejects with the sha TypeError for %s (11) | same list | no sync throw; a promise that rejects with the same TypeError; no writes |

## Fails first

Run in the worktree before any product code:

~~~
npx vitest run test/core/github/ci.test.ts test/support/fake-github-ci.test.ts
~~~

~~~
 FAIL  test/support/fake-github-ci.test.ts [ test/support/fake-github-ci.test.ts ]
Error: Cannot find module '../../src/core/github/ci.js' imported from .../test/support/fake-github-ci.test.ts
 FAIL  test/core/github/ci.test.ts [ test/core/github/ci.test.ts ]
Error: Cannot find module '/src/core/github/ci.js' imported from .../test/core/github/ci.test.ts

 Test Files  2 failed (2)
      Tests  no tests
~~~

Both files fail at import: `src/core/github/ci.ts` does not exist. `npx eslint` on the two files gives only `no-unsafe-*` errors from the missing module and members; `tsc -p tsconfig.test.json` gives only "Cannot find module" and missing `getCiState`/`seedCi` errors.

The tester also ran both files against a throwaway build of the spec in a scratch copy outside the worktree (not committed): 197 passed, and `tsc -p tsconfig.test.json` and `eslint` on the two files were clean.

## Spec notes

1. "The fake" says `seedCi` "keeps frozen copies" but not how deep. The tests check only that changing the input arrays after seeding (push, replace an item) does not change the result. They do not mutate a seeded item object in place.
2. Step 5 does not name an empty 2xx body (`request` gives `data: null`). The tests read it as a page that is not a plain object: the misfit with that answer's status (204).
3. "Each text once (the first place kept)" is read across both lists: a run and a status with the same text give one entry, at the run's place.
4. The type of `seedCi`'s second argument is checked loosely (both lists given, and `{}`, fit it), so either `readonly` or plain keys pass. Its return type is not pinned.
5. The own-keys tests set a key on `Object.prototype` for the length of one call and remove it after, since a JSON answer has only own keys.
6. A 422 from `request` holds GitHub's message, which can hold the sha. That is `request`'s error as it is (step 6), not a message this call builds, so the "no value echoed" rule does not apply to it.

## Approved test files

Approved by the test spec reviewer, round 1. Two nits left as they are: the Link test (601-613) passes a short page, and the own-key test (960) names check_runs but only inherits total_count.

- `test/core/github/ci.test.ts`: `215df82bee51b573c03c845c7988280d81baf7b7`
- `test/support/fake-github-ci.test.ts`: `23f76095970b73ddda212ff43c3099772b62ff60`
