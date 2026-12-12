# Tests: HL-314

The acceptance tests live in `test/core/github/milestones.test.ts`: 220 tests in 8 describes. Items 1 to 3 drive the real client from `createClient` through a fake `fetch`, a fake `sleep`, a fixed `now` and the made-up token `test-token-1`. A short describe calls the three functions of `milestones.ts` with a `MilestoneContext`. Item 4 drives `FakeGitHub`. Item 5 is type checks (`npm run typecheck`) plus two runtime checks. No test calls GitHub, npm or a model. The global `fetch` is a spy and `getToken` is wrapped in a spy; both must stay uncalled.

Time zones: every zone test uses the instant `2026-12-14T10:30:00Z`. It is 2026-12-13 in `Pacific/Pago_Pago` (UTC-11), 2026-12-14 in UTC and 2026-12-15 in `Pacific/Kiritimati` (UTC+14). With milestones 1 to 4 due `2026-12-13`, `12-14`, `12-15` and `12-25` (all `T00:00:00Z`), Pago Pago gives 1, UTC gives 2 and Kiritimati gives 3.

Helpers in the file: `rest(n, fields)` builds a REST milestone with many keys the client drops; `due(n, due_on)` sets its due date; `milestone(n, fields)` is the `Milestone` the client should give; `ms(n, due_on, state)` builds a `Milestone` for `pickCurrentMilestone`. `BAD_ITEMS` (25 misfit answers), `BAD_QUERIES` (6), `BAD_STATES` (9), `BAD_OPTIONS` (5), `BAD_TIME_ZONES` (10) and `BAD_NUMBERS` (16) list the bad inputs.

## Acceptance items

| # | Test (describe > test) | Input | Expected |
| --- | --- | --- | --- |
| 1 | `item 1: pickCurrentMilestone, the rule alone` > `the nearest open due date wins, in any input order` | due 12-25, 12-20, 12-31; also reversed | the one due 12-20 |
| 1 | > `skips a milestone whose due date is past` | due 12-10 and 12-20, now 12-14 | 12-20 |
| 1 | > `skips a milestone due yesterday, even an hour before midnight` | due `2026-12-13T23:00:00Z` | skipped |
| 1 | > `a milestone due today is current, also when its due time is before now` | due `12-14T00:00Z` and `12-14T23:59:59Z`, now `12-14T10:30Z` | the one due today |
| 1 | > `skips a milestone with no due date` | `due_on` null and 12-20 | 12-20 |
| 1 | > `skips a closed milestone, even when it is the nearest` | closed 12-15, open 12-20 | 12-20 |
| 1 | > `equal due dates give the lowest number, by date and not by time` | #5 at `12-20T01:00Z`, #3 at `12-20T23:00Z`, #4 at noon | #3 |
| 1 | > `gives null when none is left` | `[]`; past, undated, closed, yesterday | `null` |
| 1 | > `today follows the time zone: one instant, three todays` | the zone list | Pago Pago 1, UTC 2, Kiritimati 3 |
| 1 | > `Kiritimati skips a milestone due today in UTC; Pago Pago keeps one due yesterday in UTC` | one due 12-14, one due 12-13 | as named |
| 1 | > `the due date is the UTC date of due_on, whatever offset due_on has` | `2026-12-15T02:00:00+05:00` and `2026-12-13T23:00:00-05:00` | both due 12-14 (UTC date) |
| 1 | > `today moves with now` | now `12-14T23:59:59Z`, `12-15T00:00Z`, `12-21` | 1, 2, `null` |
| 1 | > `does not change the list it is given` | a list | equal to a copy after the call |
| 1 | `item 1: currentMilestone through a fake fetch and now` > `sends one GET of the open milestones with only state=open and per_page=100` | the zone list | one `GET /repos/o/r/milestones`, params `state=open`, `per_page=100`, nothing else; Bearer token |
| 1 | > `the nearest open due date wins and a past one is skipped` | due 12-01, 12-31, 12-20, 12-28 | #3 (12-20), 6 keys, frozen |
| 1 | > `a milestone due today is current` | due 12-14 and 12-20 | #2 |
| 1 | > `skips no due date and a closed one in the answer` | null, closed 12-15, open 12-20 | #3 |
| 1 | > `equal due dates give the lowest number` | #9 and #6 on 12-20 | #6 |
| 1 | > `gives null when none is left, and for an empty list` | past and undated; `[]` | `null` twice |
| 1 | > `uses UTC with no options, with an empty object and with timeZone undefined` | the zone list | #2 three times |
| 1 | > `today follows the time zone: the same instant in Pago Pago, UTC and Kiritimati` | the zone list | 1, 2, 3 |
| 1 | > `today follows the client's now` | due 12-14; now `12-14T23:59:59Z`, then `12-15T00:00Z` | #2, then `null` |
| 1 | > `reads every page before it picks` | page 1 due 12-31, page 2 due 12-20 | #2; second GET is the Link next URL |
| 1 | > `gives the milestone mapped and frozen, with its counts` | counts 0 and 12 | the `Milestone` with them |
| 1 | > `passes a list error through as it is` | 404 | `GitHub answered 404 to GET /repos/o/r/milestones?state=open&per_page=100: Not Found.`, tries 1 |
| 1 | > `passes a misfit item through as the milestone misfit` | item with state the probe | the misfit error for `GET /repos/o/r/milestones` |
| 2 | `item 2: listMilestones` > `sends one GET with state=open by default and gives the mapped milestones` | no query | `state=open`, `per_page=100`, 2 params, Bearer token, `Milestone` with 6 keys in type order, frozen |
| 2 | > `sends state=open for an empty query` | `{}` | `state=open` |
| 2 | > `sends state=%s and no sort` (3) | `open`, `closed`, `all` | that state and `per_page`, nothing else (no `sort`, no `direction`) |
| 2 | > `reads every page through the Link next and keeps both pages` | two pages | `[5, 2, 9]`, second GET is the next URL |
| 2 | > `keeps GitHub's order: not sorted by number, due date or title` | 7, 2, 10, 1 | `[7, 2, 10, 1]` |
| 2 | > `maps each item to exactly the 6 keys, frozen, in a plain array` | empty title, closed, counts 0; `due_on` null; no `due_on` key | each mapped; missing `due_on` gives `null`; the array is not frozen |
| 2 | > `keeps due_on as GitHub sent it` | `2026-12-15T02:00:00+05:00` | the same text |
| 2 | > `takes the largest safe number and count` | `2**53 - 1` | kept |
| 2 | > `gives [] for an empty list` | `[]` | `[]` |
| 2 | > `names the repo of client.repo as it is in the path` | repo `Test-Org/repo.x` | `/repos/Test-Org/repo.x/milestones` |
| 2 | > `sends a GET again after a 502 (GET is retried)` | 502, then a list | one wait of 2000 ms |
| 2 | > `rejects a 404 with the request error as it is` | 404 | the request error, tries 1 |
| 2 | > `fails the whole call on a misfit item (%s)` (25) | `BAD_ITEMS`: not an object, null, an array; number missing, 0, 1.5, `'3'`, `2**53`; title missing, a number, null; state the probe, `OPEN`, missing; `due_on` the probe (Date.parse cannot read it), a number, an object; `open_issues` -1, 1.5, `'4'`, missing; `closed_issues` null, `2**53`, missing | `GitHubApiError` `GitHub sent a milestone HydraLoop cannot read for GET /repos/o/r/milestones.`, status 200, tries 0, no probe in the message |
| 2 | > `fails the whole call on a misfit item of page 2` | misfit on page 2 | the misfit error, no partial list |
| 2 | > `reads own keys only: a number only on the prototype is a misfit` | raw JSON `{"__proto__":{"number":3}, ...}` with no own number | the misfit error |
| 2 | > `refuses query %s before the token is read` (6) | null, `'open'`, 7, true, an array, the probe | `TypeError` `listMilestones: query must be an object`; no fetch, no token read |
| 2 | > `refuses query.state %s before the token is read` (9) | the probe, `OPEN`, `opened`, `''`, null, 1, a String object, an array, a getter that throws | `TypeError` `listMilestones: query.state must be open, closed or all`; nothing sent |
| 2 | `item 2: currentMilestone checks its options` > `refuses options %s before the token is read` (5) | null, `'UTC'`, 14, true, an array | `TypeError` `currentMilestone: options must be an object`; nothing sent |
| 2 | > `refuses timeZone %s before the token is read` (10) | `+14:00`, `-11:00`, U+2212 `11:00`, `+00:00`, `Mars/Olympus_Mons`, the probe, `''`, 14, null, a String object | `TypeError` `currentMilestone: options.timeZone must be a time zone such as UTC or Europe/Berlin`; nothing sent |
| 2 | > `refuses a timeZone getter that throws with the timeZone message` | getter throws | the timeZone `TypeError`; nothing sent |
| 2 | > `takes the name %s` (4) | `UTC`, `Europe/Berlin`, Kiritimati, Pago Pago | one GET, `null` for `[]` |
| 3 | `item 3: closeMilestone` > `sends one PATCH with exactly {"state":"closed"} and gives the mapped milestone` | 200 with a closed milestone | one `PATCH /repos/o/r/milestones/3`, no query, body `{"state":"closed"}`, Bearer token; the `Milestone`, 6 keys, frozen |
| 3 | > `gives the milestone as GitHub sent it, also when GitHub says it is still open` | 200 with state open | state open (no check of the answer's state) |
| 3 | > `sends the PATCH again after a 502 and gives the milestone of the retry` | 502, then 200 | two PATCHes with the same body, one wait of 2000 ms |
| 3 | > `sends the PATCH again after a 503 and a network error` | 503, network error, 200 | three tries, waits 2000 and 4000 |
| 3 | > `five 502s: waits 2, 4, 8, 16 s, then rejects with the 502 error` | five 502s | `GitHub answered 502 to PATCH /repos/o/r/milestones/3. The change may have gone through; check before you try again.`, tries 5 |
| 3 | > `passes a 404 through as it is, with no retry` | 404 | `GitHub answered 404 to PATCH /repos/o/r/milestones/3: Not Found.`, tries 1, one fetch |
| 3 | > `passes a 422 through as it is, with no retry` | 422 | the 422 request error, one fetch |
| 3 | > `gives the misfit for an answer that is %s` (25) | `BAD_ITEMS` | `GitHub sent a milestone HydraLoop cannot read for PATCH /repos/o/r/milestones/3.`, status 200, tries 0 |
| 3 | > `names the answer's status in the misfit` | 201 with title null | the misfit with status 201 |
| 3 | > `takes the largest safe number and writes it in plain digits` | `2**53 - 1` | `/milestones/9007199254740991` |
| 3 | > `names the repo of client.repo as it is in the path` | `Test-Org/repo.x` | `/repos/Test-Org/repo.x/milestones/3` |
| 3 | > `refuses number %s before the token is read` (16) | 0, -0, -1, 1.5, NaN, Infinity, `2**53`, `'3'`, 3n, true, null, undefined, a Number object, an array, an object, the probe | `TypeError` `closeMilestone: number must be a whole number of 1 or more`; nothing sent |
| 3 | > `refuses a call with no arguments` | none | the same `TypeError`; nothing sent |
| 1-3 | `items 1 to 3: the calls of milestones.ts take a context` (3) | `{ repo: { owner: 'o', name: 'r' }, options }` | `listMilestones(ctx, { state: 'all' })` sends `state=all`; `currentMilestone(ctx, { timeZone: Kiritimati })` gives #3; `closeMilestone(ctx, 3)` sends the PATCH |
| 4 | `item 4: the fake has the milestone calls` > `seedMilestone gives a Milestone, numbers from 1 apart from issues, and logs nothing` | two issues, then two milestones | milestone 1 with defaults open and `due_on` null, counts 0, 6 keys; milestone 2 closed with its due date; next issue is #3; `writes` empty |
| 4 | > `counts open and closed issues in each milestone at the time of the call` | issues in milestones 1 and 2; then closeIssue, updateIssue milestone, createIssue with milestone | `[1, 2, 1], [2, 1, 0]`, then `[1, 2, 2], [2, 1, 0]` |
| 4 | > `listMilestones gives the milestones of the state in number order, open by default` | closed 1, open 2 and 3 | none and `{}` and open: `[2, 3]`; closed `[1]`; all `[1, 2, 3]`; no write logged |
| 4 | > `listMilestones refuses query %s with the real message` (6), `... query.state %s ...` (9) | `BAD_QUERIES`, `BAD_STATES` | the real `TypeError`s |
| 4 | > `currentMilestone uses the same rule as the real client, on the fake clock` | the zone list, clock at the instant | Pago Pago 1, default and UTC 2, Kiritimati 3; equal to `pickCurrentMilestone(open list, fake.now(), zone)`; no write |
| 4 | > `currentMilestone skips closed, past and undated milestones and follows advance` | past, closed, undated, two due 12-20 | #4 (lowest of the equal dates); after `advance` 7 days, `null` |
| 4 | > `currentMilestone gives null with no milestones` | none | `null` |
| 4 | > `currentMilestone refuses options %s ...` (5), `... timeZone %s ...` (10) | `BAD_OPTIONS`, `BAD_TIME_ZONES` | the real `TypeError`s |
| 4 | > `closeMilestone closes it, gives it and logs one write` | open milestone with one closed issue | closed, counts 0 and 1; `writes` is `[{ call: 'closeMilestone', args: [1] }]`; it moves from the open to the closed list |
| 4 | > `closeMilestone on a closed milestone gives it again` | closed milestone, closed twice | closed both times, two writes |
| 4 | > `closeMilestone on an unknown number rejects with the 404 and logs the write` | 99 | `GitHub answered 404 to PATCH /repos/test-owner/test-repo/milestones/99: Not Found.`, tries 1; write logged; milestone 1 still open |
| 4 | > `closeMilestone does not take an issue number as a milestone number` | issues 1 and 2, milestone 1; close 2 | the 404 |
| 4 | > `closeMilestone refuses number %s with the real message` (16) | `BAD_NUMBERS` | the real `TypeError`; milestone 1 still open |
| 5 | `item 5: the types` > `GitHubClient has the 3 milestone calls of the spec` | type | `(query?: MilestoneQuery) => Promise<Milestone[]>`, `(options?: CurrentMilestoneOptions) => Promise<Milestone \| null>`, `(number: number) => Promise<Milestone>` |
| 5 | > `MilestoneQuery has state and CurrentMilestoneOptions has timeZone, both optional` | type | keys `state` (`IssueListState \| undefined`) and `timeZone` (`string \| undefined`); `{}` fits both |
| 5 | > `MilestoneContext has the repo and the request options` | type | keys `repo` (`RepoRef`) and `options` (takes a `RequestOptions`) |
| 5 | > `pickCurrentMilestone takes a Milestone list, ms and a zone, and gives Milestone \| null` | type | a `Milestone[]` fits the first parameter; then `number`, `string` |
| 5 | > `FakeGitHub is a GitHubClient with seedMilestone` | type and runtime | `FakeGitHub` extends `GitHubClient`; `seedMilestone` gives `Milestone` |
| 5 | > `the client from createClient has the 3 calls as functions` | runtime | three functions |
| 5 | > `takes typed calls with await` | typed assignments | compiles and runs |

Items 6 and 7 are command proofs for the builder.

## Old tests changed

All in `test/support/fake-github.test.ts`. Each change only adds the new call; no rule changed.

- `item 1` > `assigns to a GitHubClient and has every call`: the list of client calls gets `listMilestones`, `currentMilestone` and `closeMilestone`.
- `item 1` > `exports the types the spec names`: `WriteCall` gets `'closeMilestone'` (14 write calls).
- `item 5: the write log`: the `resolving` table gets a `closeMilestone` row. It seeds milestone 1 inside the row (seeds log nothing), so `world()` and the other rows stay as they were. `covers the 13 write calls` becomes `covers the 14 write calls`. The `rejecting` table gets `closeMilestone, a 404` (`closeMilestone(99)`, args `[99]`).

`test/core/github/client-types.test.ts` needed no change: it checks the type of each call it names, not the full key list of `GitHubClient`, so the new calls do not break it. No other test lists the client's method names in full.

## Choices where the spec was open

- The misfit path of a list item is the path without the query, `/repos/o/r/milestones`, as `listBlockedBy` does. The path of a list error from `request` keeps the query (`?state=open&per_page=100`), as `request` gives it.
- Wrong arguments reject: the call gives a promise that rejects with the `TypeError` and never throws on the spot, as the other client calls do.
- `pickCurrentMilestone` is checked by value (`toEqual`), not by identity.
- The fake's `seedMilestone` result is checked by value and key order, not for being frozen; the spec does not say.
- The fake is not asked whether a bad `closeMilestone` number is logged as a write: the spec does not fix the order of check and log.
- An object with an inherited `state` (made with `Object.create`) is not tested: the spec says "plain object" and "own key", and the two could be read either way.
- Counts in the fake are tested with issues only. The fake cannot seed a PR in a milestone.

## Failure before the code

The product code does not exist yet, so the new tests fail:

~~~
$ npx vitest run test/core/github/milestones.test.ts test/support/fake-github.test.ts
 FAIL  test/core/github/milestones.test.ts [ test/core/github/milestones.test.ts ]
Error: Cannot find module '/src/core/github/milestones.js' imported from .../test/core/github/milestones.test.ts
 FAIL  test/support/fake-github.test.ts > item 1: FakeGitHub is a GitHubClient (npm run typecheck) > assigns to a GitHubClient and has every call
AssertionError: expected 'undefined' to be 'function'
 FAIL  test/support/fake-github.test.ts > item 5: the write log > closeMilestone adds one entry with its arguments
"TypeError: f.seedMilestone is not a function"
 FAIL  test/support/fake-github.test.ts > item 5: the write log > logs the entry when the call then rejects: closeMilestone, a 404
"TypeError: f.closeMilestone is not a function"
 Test Files  2 failed (2)
      Tests  3 failed | 163 passed (166)
~~~

`npx eslint` on the two files gives only `no-unsafe-*` errors from the types that do not exist yet (`milestones.js`, the new client types, `seedMilestone`). `npx tsc -p tsconfig.test.json --noEmit` fails the same way. Both go once the code lands.

## One lint fix before approval

Once the code landed, ESLint found one cast in `loose()` that the new types made needless (`no-unnecessary-type-assertion`, memory `tooling/widening-breaks-test-casts.md`). `eslint --fix` removed it before the tests were approved. No check changed.

## Approved test files

| File | git hash-object |
| --- | --- |
| `test/core/github/milestones.test.ts` | `852610aeb54d4e7fe0865279a8b8e70a5a5e4fba` |
| `test/support/fake-github.test.ts` | `56647302e05d854b63d3c450deaf91f5f9906771` |

## Change after review round 1

The security reviewer found that a revoked Proxy as the query or the options gave V8's own error, not the fixed `TypeError`. Seven cases were added to `test/core/github/milestones.test.ts`: a revoked Proxy in `BAD_QUERIES` and `BAD_OPTIONS` (real client and fake each), a Proxy whose own-key check throws in `BAD_STATES` (real client and fake), and one test for such a Proxy as the options of `currentMilestone`. No old case changed. Before the fix 4 of the 227 tests failed (the revoked Proxy cases); after it all pass. The hash above is the new one.

After review round 2, one doc comment in `milestones.test.ts` moved back above `BAD_QUERIES`, where the revoked Proxy helpers had pushed it. No test changed. The hash above is the new one.
