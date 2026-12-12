# Tests: HL-317 Scene builder for tests

Which test proves which acceptance item of `spec.md`. One new file:

- `test/support/scene.test.ts` (34 tests): items 1 to 5, one `describe` each.

Items 6 and 7 are command proofs, not tests. They run in the prove phase: item 6 is `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check`; item 7 is `git diff --name-only origin/main...HEAD`.

No older test changes.

## How the tests work

- No test calls GitHub or the network. Logins (`writer-1`, `runner-bot`, `design-lead`), repos (`test-owner/test-repo`, `acme/widgets`) and runs (`run-1` to `run-9`) are made up. No token.
- Each test builds its own scene. The checks go through the fake's public calls (`getIssue`, `listIssues`, `getPullRequest`, `listComments`, `listBlockedBy`, `blockedBySummary`, `listMilestones`, `currentMilestone`, `whoAmI`, `repo`, `writes`) and `parseMarkers`. No test reads the builder's insides.
- The clock starts at `START`, `2026-12-11T10:00:00Z`. Every time is strict ISO UTC.
- Issues and PRs share one number sequence from 1. Milestones count from 1 on their own. Comment ids start at `2000001`. The tests use those numbers on the fake, and check the name map gives the same.
- `claimBody(run, at)` is `Claimed by a HydraLoop task runner run at <at>. ` and `writeMarker('claim', { run, at })`. `parkedBody(run, at, approver)` is `Ask <approver>: approve this design? ` and `writeMarker('parked', { run, at, approver })`.
- The name map is checked as `{ ...numbers }`, plus `Object.isFrozen` and a `null` prototype.
- Errors are checked by exact message with `toThrow(new Error(message))`.

## Item to test

| # | describe | Tests: inputs and expected results |
| --- | --- | --- |
| 1 | `1. a scene with 3 issues, a PR and a claim` (9) | The scene: `scene().issue('HR-031 - Add links', { labels: ['task', 'P1'] }).issue('HR-032 - Add docs', { labels: ['task'], body: 'The docs.', author: 'writer-1' }).issue('Plain bug report', { state: 'closed' }).pr('HR-031 - Add links', 'hl/31-add-links', { labels: ['P1'] }).claim('HR-031', { run: 'run-1' }).build()`. **gives the issues numbers 1 to 3 ...**: #1 `HR-031 - Add links`, labels `task, P1`, open, body `''`, author `test-owner`; #2 body `The docs.`, author `writer-1`; #3 closed, no labels; `listIssues({ state: 'all' })` is `[3, 2, 1]`. **gives the PR the next number, 4 ...**: `getPullRequest(4)` has the title, head `hl/31-add-links`, base `main`, labels `P1`, open, not merged, not draft. **puts the claim comment on the issue ...**: `listComments(1)` is one comment, id 2000001, body `claimBody('run-1', START)`, author `test-owner`, `created_at` `START`; #2 and #4 have none. **writes a claim marker that parseMarkers reads back**: `[{ kind: 'claim', run: 'run-1', at: START }]`. **gives the name map ...**: `{ HR-031: 1, HR-032: 2, 'Plain bug report': 3, 'hl/31-add-links': 4 }`, frozen, no prototype. **logs nothing in writes**: `writes` is `[]`. **takes the claim options at and author ...**: `at` `2026-12-10T08:30:00Z`, author `runner-bot` give that body, author and `created_at`, and the marker reads back. **takes the default at from the fake clock after advance ...**: start `2026-12-11T10:00:00.500Z`, `advance(60000)`: `created_at` and the body time are `2026-12-11T10:01:00Z`. **passes its options to the fake**: `scene({ repo: 'acme/widgets', login: 'acme-bot' })`: `repo` is `acme/widgets`, `whoAmI` is `acme-bot`, the issue and the claim author are `acme`. |
| 2 | `2. the task helper` (7) | **titles the issue ...**: `task('HR-040', 'Base work', { priority: 'P1', labels: ['area:github'] })`: title `HR-040 - Base work`, labels `task, P1, area:github`, body `''`, open, name map `{ HR-040: 1 }`, no writes. **labels a task with no priority task only**: labels `[task]`. **starts the body with the Needs line ...**: `needs: ['HR-040', 2]`, `body: 'Do the last part.'`: body `**Needs:** #1, #2\n\nDo the last part.`. **writes only the Needs line when no body is given**: body `**Needs:** #1`. **links each need as a blocker ...**: #1 closed, `needs: ['HR-041', 'HR-040']`, `blockedBy: ['Outside blocker']`: `listBlockedBy(4)` is `[2, 1, 3]`, `total_blocked_by` 3, no writes. **gives blockedBySummary counts ...**: needs a closed #1 and an open #2: `blockedBySummary(3)` `{ blocked_by: 1, total_blocked_by: 2 }`; `(1)` `{ 0, 0 }`. **takes the issue options state, author and a name**: closed, author `planner`, map `{ base: 1 }`. |
| 3 | `3. the parked helper` (3) | **makes an open PR and a comment whose parked marker reads back**: an issue #1, then `parked('HR-050 - Design the flow', 'hl/50-design-the-flow', { run: 'run-2', approver: 'design-lead' })`: PR #2 open, not merged, the title and head; one comment on #2, id 2000001, body `parkedBody('run-2', START, 'design-lead')`, author `test-owner`, `created_at` `START`; `parseMarkers` gives `[{ kind: 'parked', run: 'run-2', at: START, approver: 'design-lead' }]`; none on #1; map `{ HR-050: 1, 'hl/50-design-the-flow': 2 }`; no writes. **takes at, the PR options, and the PR author ...**: `at` `2026-12-10T09:15:00Z`, `author: 'runner-bot'`, `draft`, `labels: ['parked']`, `base: 'dev'`, `name: 'ask'`: PR draft, labels `parked`, base `dev`; comment author `runner-bot`, body and marker with that `at`; map `{ ask: 1 }`. **takes the default at from the fake clock**: after `advance(300000)` the body time is `2026-12-11T10:05:00Z`. |
| 4 | `4. refs and names` (11) | **takes a ref by name and by number**: `comment('HR-031', ...)`, `comment(2, ...)`, `blockedBy('HR-032', 1)`, `blockedBy(1, 'HR-032')` land on the right numbers; no writes. **names an issue by the task ID ...**: `HR-031 - ...`, `AB-007: ...`, `[ABCDE-012] ...`, `  XY-003 - ...` give the IDs; `hr-040 - ...` (lower case), `ABCDEF-001 - ...` (6 capitals), `HR-7 - ...` (not padded, `parseTaskId` gives null) and `No ID here` give the whole title. **names a task by its ID, a PR by its head and a milestone by its title**: `{ HR-031: 1, 'hl/31-add-links': 2, 'Sprint 2': 1 }`. **names a comment only when given a name, as its id**: unnamed, `name: 'note'`, a claim with `name: 'the-claim'`: map `{ HR-031: 1, note: 2000002, the-claim: 2000003 }`. **takes the comment options author and created_at**: two comments sort by `created_at`, with their authors. **lets the name option win ...**: `{ links: 1, links-pr: 2, current: 1 }`. **throws on a taken name and seeds nothing**: a second `HR-031` issue, a PR and a comment named `HR-031` each throw `scene: the name "HR-031" is taken`; the next issue still gets #2, the fake holds 2 issues and no comment. **throws on a name that is not in the map**: `scene: no name "HR-099"`, `"missing"`, `"nope"`, `"Sprint 9"` from `comment`, `blockedBy`, `claim` and an issue `milestone`. **passes the fake errors through as they are**: `comment(99, ...)` throws `seedComment: no issue or PR #99`; `blockedBy('HR-031', 'HR-031')` throws `seedBlockedBy: cannot link #1 to #1`; `advance(-1)` throws the `TypeError` `advance: ms must be a finite number of 0 or more`. **throws on any call after build, build too**: every call of the builder throws `scene: already built`. **gives a frozen name map with no prototype**: frozen, prototype `null`, no `toString`. |
| 5 | `5. milestones` (4) | The scene: `Sprint 1` (closed, due `2026-12-05T00:00:00Z`), `Sprint 2` (due `2026-12-20T00:00:00Z`), task `HR-060` in `'Sprint 2'`, closed issue `HR-061` in `'Sprint 2'`, closed issue `HR-062` in milestone `1`, issue `HR-063` with `milestone: null`. **puts an issue in a milestone given by name or by number**: map `Sprint 1: 1`, `Sprint 2: 2`; issues 1 and 2 in milestone 2, issue 3 in 1, issue 4 in none; `listIssues({ state: 'all', milestone: 2 })` is `[2, 1]`. **gives the milestone counts from its issues**: `listMilestones({ state: 'all' })` gives Sprint 1 `0` open, `1` closed, Sprint 2 `1` open, `1` closed, with titles, states and due dates. **lets currentMilestone find it at the fake clock**: `currentMilestone()` is #2 `Sprint 2`; no writes. **finds no current milestone once the clock passes its due date**: due `2026-12-12T00:00:00Z`, `advance` 3 days: `null`. |
| 6 | command | Not a test. `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`. |
| 7 | command | Not a test. `git diff --name-only origin/main...HEAD`. |

## Fails before the build

`npx vitest run test/support/scene.test.ts` on commit `09f6a22` plus this file fails, as it must: `test/support/scene.ts` does not exist.

~~~
 FAIL  test/support/scene.test.ts [ test/support/scene.test.ts ]
Error: Cannot find module './scene.js' imported from /home/user/HydraLoop.worktrees/hl-317-scene-builder/test/support/scene.test.ts
 Test Files  1 failed (1)
      Tests  no tests
~~~

`npx eslint test/support/scene.test.ts` gives 553 errors, all `no-unsafe-*` rules (call, member access, assignment, return, argument) on values from the missing `./scene.js`. No other lint error. Prettier leaves the file unchanged.

## Notes for the spec

1. `task` with `needs` and no `body`: the spec says the body "starts with the line" and adds the blank line only when a body is given. The tests read this as the body being exactly `**Needs:** #1`, with no trailing newline.
2. `parked`: the spec says the claim comment's `created_at` is `at`, but does not say so for the parked comment. The tests check the parked `created_at` only at the default `at`, where both are the clock. If the parked comment should also take `created_at` from `at`, the spec should say so.
3. A bad ref: the plan says refs are resolved before any seed, so a bad ref seeds nothing. The spec says "seeds nothing" only for a taken name. The tests do not check what an unknown ref leaves behind.
4. The default issue name follows `parseTaskId`, which needs the digits padded to 3 (`HR-7` is not an ID). The tests pin this: `HR-7 - not padded` is named by its whole title.

## Approved test files

The tester's notes 1 and 2 were folded into spec.md as clarifications that match the tests as written; the tests did not change.

| File | git hash-object |
| --- | --- |
| test/support/scene.test.ts | 6e2afc96ea2d1e25279453cab9d2db6b86e97746 |
