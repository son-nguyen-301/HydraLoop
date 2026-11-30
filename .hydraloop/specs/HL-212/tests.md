# Tests: HL-212

Run 20261130-0905-3af3. The tester wrote these before the build. All tests are in `test/core/markers/query.test.ts` (198 tests, vitest), one `describe` block per acceptance item 1 to 6. Items 7 and 8 are command proofs, not tests.

Every comment is built in the test as `{ author, created_at, body }`. Marker text comes from `writeMarker`, or is literal text for a marker with no `at` (`<!-- hydraloop:claim run=... -->`) and for old markers (`<!-- hk-loop:claim -->`, `<!-- runner:review round=2 -->`). No GitHub call.

## Names used below

| Name | Value |
| --- | --- |
| `TRUST` | `{ trustedAuthors: ['hydraloop[bot]', 'son-nguyen-301'] }` |
| `OWNER`, `BOT`, `STRANGER` | `son-nguyen-301`, `hydraloop[bot]`, `mallory` |
| `T0` < `T1` < `T1_MS` < `T2` < `T3` < `LATER` | `08:00:00Z`, `09:05:00Z`, `09:05:00.500Z`, `10:00:00Z` on 2026-11-30; `2026-12-01T00:00:00Z`; `2027-06-01T00:00:00Z` |
| `T1_ZERO` | `2026-11-30T09:05:00.000Z`, the same time as `T1` |
| `good`, `winner` (item 5) | `good`: owner, `T0`, a claim and `design-approved`. `winner`: owner, `LATER`, a claim and `tests-approved`; it wins when it is good |

## Which test proves which item

| Item | describe block (tests) | Input | Expected |
| --- | --- | --- | --- |
| 1 | `item 1: latest wins` (15) | Claims at `T0`, `T2`, `T3`, in all 6 list orders | The `T3` comment, every time |
| 1 | same | `T1` against `T1_MS`, both orders | `T1_MS` (as text `T1` sorts later) |
| 1 | same | `09:04:59.999Z` against `09:05:00Z`, both orders | `09:05:00Z` |
| 1 | same | Two claims at `T1` | The later in the list, both orders |
| 1 | same | `T1` against `T1_ZERO` | A tie: the later in the list, both orders |
| 1 | same | Three at `T2`, then one at `T0` | The third `T2` comment |
| 1 | same | One body: claim `RUN_A`, `built`, claim `RUN_B`, `proved` | Claim `RUN_B`, the last in text order, though its `at` is older |
| 1 | same | Comment `T3` with marker `at` 2026-11-01, comment `T1` with marker `at` 2026-12-31 | The `T3` comment: the marker `at` does not order |
| 1 | same | Claim at `T0`, newer `built` and `review` | `claim` gives the `T0` comment; `review` the review; `landed` null |
| 1 | same | `[]`, a body with no marker, `<!-- hydraloop:claim -->` (no run) | `null` |
| 1 | same | One claim with its own `at` | `toEqual({ marker, comment, atFromComment: false })`; `comment` is the given object (`toBe`); result and marker frozen |
| 1 | same | One claim with no `at` | `comment` is the given object; `atFromComment: true`; result and marker frozen |
| 1 | same | A comment with extra keys `id`, `user` | `comment` is the given object, keys readable with their type |
| 1 | same | After both calls | The given comment and list are not changed and not frozen |
| 1 | same | A frozen list of frozen comments, frozen options | Works; the newer comment |
| 2 | `item 2: only trusted authors count` (50) | Trusted at `T0`, `STRANGER` at `LATER`, both orders | The trusted one |
| 2 | same | Trusted and stranger at the same time, stranger later in the list | The trusted one |
| 2 | same | Only strangers | `null` |
| 2 | same | Bot at `T2`, owner at `T1`; each with the other trusted only | Bot; `null`; `null` |
| 2 | same | Author and trusted login in other case: `Son-Nguyen-301`, `SON-NGUYEN-301`, `HydraLoop[Bot]`, `HYDRALOOP[BOT]` | Found (5 cases) |
| 2 | same | `hydraloop[bot]` against `hydraloop` | `[bot]` works; neither trusts the other |
| 2 | same | Authors `son`, `son-nguyen-301-x`, `xson-nguyen-301` | `null`: whole login only |
| 2 | same | `trustedAuthors: []` | `null` and `none` |
| 2 | same | Only bad entries: blank strings; numbers, NaN, null, undefined; `{ toString }`, `[OWNER]`, `new String(OWNER)`; true, a symbol, a BigInt, a function | `null` and `none` (4 cases) |
| 2 | same | Bad entries next to `OWNER`, with a blank author | The owner comment; the blank author does not count |
| 2 | same | `trustedAuthors` missing, undefined, null, a string, a Set, an array-like object, a number | `null` and `none` (7 cases) |
| 2 | same | Authors `__proto__`, `toString`, `constructor`, `hasOwnProperty`, `valueOf`, `__defineGetter__` at `LATER` | Ignored: the older owner comment, or `null`; `none` (6 cases) |
| 2 | same | Trusted only `__proto__`, `toString`, `constructor`; authors owner, bot, `hasOwnProperty` | `null` and `none` |
| 2 | same | Trusted `toString`; authors `TOSTRING` and `constructor` | Only the `TOSTRING` comment |
| 2 | same | Author ` son-nguyen-301 `, ` son-nguyen-301`, `son-nguyen-301 `, `son-nguyen-301\n`, `\tson-nguyen-301`, with `TRUST` | `null` and `none`: logins are not trimmed (5 cases) |
| 2 | same | Trust list of one of those five, author `son-nguyen-301` | `null` and `none` (5 cases) |
| 2 | same | Trust list `[' son-nguyen-301 ']`; authors ` SON-NGUYEN-301 ` and `son-nguyen-301` | Only the spaced comment: a login with spaces matches only itself, without case |
| 2 | same | Trust list with a throwing getter entry after the trusted login, before it, and between two trusted logins | `null` and `none`, no throw: fail closed (3 cases) |
| 2 | same | Trust list that is an array proxy throwing on `length`, on every index, or on the index after the trusted login | `null` and `none`, no throw (3 cases) |
| 2 | same | The trust list after a call | Not changed |
| 3 | `item 3: at is filled from created_at, and old markers count` (13) | `<!-- hk-loop:claim -->` at `T1` | `{ kind: 'claim', run: 'legacy', at: T1, legacy: true }`, keys `kind, run, at, legacy`, `atFromComment: true`, frozen |
| 3 | same | `<!-- runner:claim -->` at `T2` | The same shape, `at: T2` |
| 3 | same | `<!-- hydraloop:claim run=RUN_A -->` at `T1` | `{ kind, run, at: T1 }`, keys `kind, run, at`, no `legacy` key, `atFromComment: true` |
| 3 | same | No `at`, comment at `T1_MS` and at `T1_ZERO` | `at` is that text as given |
| 3 | same | `review stage=spec round=2 run=...`; `landed decisions=D-001,D-002 pr=12 run=...` (no `at`) | Keys `kind, run, at, round, stage` and `kind, run, at, pr, decisions`; decisions frozen |
| 3 | same | `<!-- hk-loop:review round=2 run=RUN_A -->` | Keys `kind, run, at, round, legacy`; `atFromComment: true` |
| 3 | same | A review with its own `at` (`T0`) in a comment at `T3` | `at: T0`, `atFromComment: false`, equal to `parseMarkers`, same key order, frozen |
| 3 | same | `<!-- hk-loop:claim at=T0 -->` at `T3` | `at: T0`, `legacy: true`, `atFromComment: false` |
| 3 | same | `at=2026-02-30T00:00:00Z` (dropped by `parseMarkers`) | `at` from the comment, `atFromComment: true` |
| 3 | same | New claim at `T1`, old claim at `T2`; and the other way | The newer: the old one with `legacy: true`, `run: 'legacy'`; the new one with no `legacy` key |
| 3 | same | `hk-loop:fixed`, `runner:review`, `runner:fixed` | `review` and `fixed` come back with `legacy: true` and the comment time |
| 3 | same | An old claim from a stranger, newer | Ignored |
| 4 | `item 4: lastApprovedStage` (15) | Each of the five alone | That kind (5 cases) |
| 4 | same | `tests-approved` at `T1`, `design-approved` at `T2`, both orders | `design-approved`: newest, not furthest |
| 4 | same | `plan-approved` at `T1`, `investigated` at `T1_MS` | `investigated` |
| 4 | same | Two at the same time | The later in the list, both orders |
| 4 | same | Two approvals in one body | The last in text order, both orders |
| 4 | same | `spec-approved` with no `at`, newer | `spec-approved` |
| 4 | same | `spec-approved` at `T0`, then newer claim, built, proved, review (stage tests), fixed, needs-ask, parked, landed, verify-failed | `spec-approved` |
| 4 | same | Stranger's `tests-approved` at `LATER` | Ignored: `investigated`, or `none` alone |
| 4 | same | `<!-- hk-loop:investigated -->`, `<!-- runner:tests-approved -->` | `none`: not old kinds (D-038) |
| 4 | same | `[]`, plain text, only a claim, only a review with stage design | `none` |
| 4 | same | The first four stages, in all 24 orders | Always `plan-approved` (the newest) |
| 5 | `item 5: bad input never throws` (78) | `good` then `winner`, both good | `winner`: so each skip below is real |
| 5 | same | Comment that is undefined, null, a number, a string with a marker, a boolean, a symbol, a BigInt | Skipped; `good` counts; no throw (7 cases) |
| 5 | same | `author` missing, empty, blank, tab and line feed, a number, null, a String object, `{ toString }`, `[OWNER]`; trust list also holds blank entries | Skipped (9 cases) |
| 5 | same | `created_at` missing, empty, Feb 30, hour 24, second 60, a space for T, an offset, no zone, one digit of ms, no seconds, lower case t and z, leading space, trailing line feed, a number, a Date, a String object, null (all later than `good` if read) | Skipped (17 cases) |
| 5 | same | `body` missing, null, a number, an array of the text, a String object, `{ toString }` | Skipped (6 cases) |
| 5 | same | A getter that throws on `author`, `created_at`, `body` | Skipped (3 cases) |
| 5 | same | A proxy that throws on every trap | Skipped |
| 5 | same | Bad comments of several kinds and a stranger around `good` and a newer good bot comment | The bot comment; `plan-approved` |
| 5 | same | `comments` undefined, null, a number, a string, one comment, an array-like object, a Set, a Map, an array proxy that throws | `null` and `none`, no throw (9 cases) |
| 5 | same | `kind` undefined, null, empty, `Claim`, `stop`, `hk-loop:claim`, `__proto__`, `toString`, `constructor`, a number, `{ toString }`, `['claim']`, a String object, a symbol | `null`, no throw (14 cases) |
| 5 | same | `options` undefined, null, a number, a string, `[OWNER]`, `{}`, a throwing `trustedAuthors` getter, a proxy that throws | `null` and `none`, no throw (8 cases) |
| 5 | same | `trustedAuthors` whose only entry is a getter that throws | `null` and `none`, no throw |
| 5 | same | No arguments | `null` and `none` |
| 6 | `item 6: exports` (27) | `src/core/index.ts` against `query.ts` and `markers/index.ts` | `latestMarker`, `lastApprovedStage`, `APPROVED_STAGES`, `isMarkerTime` are the same values (`toBe`) |
| 6 | same | `APPROVED_STAGES` | The five in stage order; frozen; each a marker kind; push and write throw a TypeError |
| 6 | same | The core functions on a list | Same results as the module ones |
| 6 | same | `isMarkerTime` on `2026-11-30T04:12:00Z`, `...00.500Z`, `...00.000Z`, `2024-02-29T00:00:00Z`, `2026-12-31T23:59:59.999Z` | `true` (5 cases) |
| 6 | same | `isMarkerTime` on `2026-02-30T00:00:00Z`, `2026-11-30T24:00:00Z`, `2026-11-30 04:12:00Z`, `2025-02-29...`, second 60, `.5Z`, `+00:00`, no zone, lower case, `''`, leading space, trailing line feed | `false` (12 cases) |
| 6 | same | `isMarkerTime` on a number, null, undefined, a Date, `{ toString }` giving a time, a String object | `false`, no throw (6 cases) |
| 6 | same | Every good and bad time above in `writeMarker('claim', { run, at })` | Throws a TypeError exactly when `isMarkerTime` says false: the old rule |
| 7 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check` | All pass |
| 8 | command | `git diff --name-only origin/main...HEAD` | Only the paths spec item 8 names |

Test count: 198 (item 1: 15, item 2: 50, item 3: 13, item 4: 15, item 5: 78, item 6: 27).

## Run before the build

`npx vitest run test/core/markers/query.test.ts` fails now, as it should. The suite does not load:

~~~
FAIL  test/core/markers/query.test.ts [ test/core/markers/query.test.ts ]
Error: Cannot find module '../../../src/core/markers/query.js' imported from .../test/core/markers/query.test.ts
Test Files  1 failed (1)
     Tests  no tests
~~~

`npx prettier --write` left the file in house style. `npx eslint` reports only `no-unsafe-*` errors (275), all from the missing module, whose imports are error typed.

To check the tests themselves, the tester ran them in a scratch copy outside the worktree, with a short reference `query.ts`, the `isMarkerTime` export and the barrel line. There all 198 pass, and `tsc -p tsconfig.test.json`, `eslint` and `prettier --check` pass on the test file. Mutations of the reference were caught: times compared as text (3 tests fail), `>` for `>=` (6), no lower case (3), an unfrozen filled marker (2), no blank check (5), `at` after the own fields (8), no type check in `isMarkerTime` (2), logins trimmed (11), a throwing trust entry skipped instead of failing closed (4). Nothing of that copy is committed.

## Approved test files

Approved in test spec review round 2 (run 20261130-0905-3af3).

| File | git hash-object |
| --- | --- |
| `test/core/markers/query.test.ts` | `06183dd0b3e8ccb2ff2ddbf7b33b9a76b113cb2f` |

## Notes for the builder

- `isMarkerTime` needs a `typeof text === 'string'` check (spec item 8). With the old body, a String object of a good time passes: `TIME.test` turns it into text, and `text.length === 20` takes the short path. For every string the rule stays the same. Two tests check this: `isMarkerTime rejects a non-string: a String object`, and a comment whose `created_at` is a String object is skipped (else `at` would be filled with an object). The comment reader should also check `typeof created_at === 'string'` itself.
- Logins are compared without case and are not trimmed (spec item 2). ` son-nguyen-301 ` is a login, but not `son-nguyen-301`; `son-nguyen-301\n` is not either. This holds for authors and for trust list entries. Do not trim either side.
- A trust list that throws when read, at any entry, trusts nobody (spec item 2, fail closed). A throwing entry before, after or between trusted logins, and an array proxy that throws on `length` or on an index, give `null` and `none` and never throw. Read the whole list in one try and drop it all on a throw; do not skip only the bad entry.
- Any non-blank string is a login (design rule 1), so a trusted entry `toString` matches the author `TOSTRING`. One test checks this, to prove the trust is a real set lookup.
- `comments` that is an array proxy throwing on every read gives `null` and `none`: nothing could be read.
- The filled `at` is the `created_at` text as given: `09:05:00.000Z` stays as it is.
- The result holds exactly `marker`, `comment` and `atFromComment` (`toEqual` on the whole result).

## Added in code review round 1

`test/core/markers/query-ascii.test.ts` (6 tests) adds to the approved file and changes nothing in it. It checks that logins fold only A-Z (the Kelvin sign and a dotted capital I match nothing; ASCII case still does not matter) and that both lists are read by index, so an own `Symbol.iterator` changes nothing. 4 of the 6 fail on the code before the fix (commit 50b2efe); the 2 that pass there are guards.
