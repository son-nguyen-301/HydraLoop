# Investigation: HL-317 Scene builder for tests

Issue #66. Story 3.5 (#64), epic E3 (#44), Sprint 2. Labels `P1`, `size:small`, `area:github`. Needs #65 (HL-316), closed. Its blocked-by list holds only #65, closed.

## What exists today

- `test/support/fake-github.ts` (HL-316, D-068, D-069, D-082): `FakeGitHub`, the in-memory `GitHubClient`. Its seed calls set state and log nothing in `writes`: `seedIssue`, `seedPullRequest`, `seedComment`, `seedLabel`, `seedBlockedBy`, `seedMilestone`, `seedCi`. `advance(ms)` moves the clock. Issues and PRs share one number sequence from 1. Milestones count from 1 on their own. Comment ids count from 2000001. A seeded comment's time defaults to the clock as ISO UTC with no milliseconds.
- `seedBlockedBy(n, blocker)` throws on an unknown number or a self link. `seedComment` throws on an unknown number.
- `src/core/markers/index.ts`: `writeMarker(kind, fields)` gives one marker as text. `claim` needs `run` and `at`. `parked` needs `run`, `at` and `approver` (a login). `at` must be a strict ISO UTC time (`isMarkerTime`). `parseMarkers` reads them back.
- `src/core/ids.ts` (D-075, D-076): `taskTitle(id, title)` gives `<id> - <title>`. `parseTaskId(title, prefix)` reads the ID at the start of a title.
- `test/`: no scene builder. Tests that need state call the seed calls one by one (`test/support/fake-github.test.ts`, `test/core/next-id.test.ts`).

## What the issue asks

1. `test/support/scene.ts`: a builder so a test can write `scene().issue("HR-031 - Add links", { labels: ["task", "P1"] }).pr(...).comment(...).build()`.
2. `build()` gives a `FakeGitHub` and a map of names to numbers.
3. Short helpers for task issues, a claim comment and a parked PR.
4. Acceptance: `test/support/scene.test.ts` builds a scene with 3 issues, a PR and a claim and checks the fake state.

The story (#64) adds: "a builder can set up a repo with issues, labels, PRs and comments in a few lines", and "the fake records every write call, so a test can check this step wrote nothing". So a built scene must have an empty `writes` log.

## Depth

small (the `size:small` label). One area (`test/support/`), no new command, no `src/` change, no file format, no decision change.

## Choices

- The builder seeds as each call runs, through the seed calls, so nothing goes in `writes`.
- Names: an issue is named by the task ID at the start of its title (`HR-031`), else by its whole title. A PR by its head branch. A milestone by its title. A comment only when the test gives a name. A `name` option wins. A name used twice throws.
- A later call refers to an earlier item by name or by number.
- The claim and parked comments carry real markers from `writeMarker`, so marker tests can read them back. Their times are strict ISO UTC (memory `github/comment-time-rule.md`).

## Open questions

None. The builder is test support only. A draft decision records its shape, as D-068 does for the fake.
