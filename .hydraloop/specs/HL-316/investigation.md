# Investigation: HL-316 Write FakeGitHub

Issue #65. Story 3.5 (#64), epic E3 (#44), Sprint 2. Labels `P0`, `size:feature`, `area:github`. Needs #60 (HL-312) and #57 (HL-310), both closed. Its blocked-by list holds only those two, both closed.

## What exists today

- `src/core/github/client.ts` (D-056): the `GitHubClient` interface. 21 calls today: `listIssues`, `getIssue`, `createIssue`, `updateIssue`, `closeIssue`, `addLabels`, `removeLabel`, `listRepoLabels`, `ensureLabels`, `openPullRequest`, `getPullRequest`, `listPullRequests`, `markReady`, `mergePullRequest`, `listComments`, `createComment`, `updateComment`, `listBlockedBy`, `addBlockedBy`, `removeBlockedBy`, plus the `repo` field. Its comment says the real client and the fake (HL-316) both implement it. The CI call (HL-311) and the milestone calls (HL-314) come later.
- `src/core/github/types.ts` (D-057): `Issue`, `PullRequest`, `Comment`, `Label`, `MergeResult`, `Milestone`, `CheckState`. Frozen plain data. `Issue` has no blocked-by count yet; HL-313 (#61) adds `totalBlockedBy`.
- `src/core/github/rest-client.ts` (D-058 to D-065): the real client. The rules the fake must copy, because the core leans on them:
  - `listIssues` drops PRs, filters by state (default open), every label, and milestone, in GitHub's order (newest first, GitHub's default sort).
  - `getIssue` on a PR number gives the PR as an issue (GitHub's issues endpoint serves PRs too).
  - `updateIssue` and `updateComment` refuse a title, body or comment change without `force` when there is no `login`, or when the author is not the login with only A-Z folded (D-059, D-065). Error: `HydraError` code `USAGE` with a fixed message.
  - `removeLabel` takes a 404 as ok (D-060). `ensureLabels` compares names with only A-Z folded and never changes a label (D-060, D-061).
  - `markReady` rejects while the PR is a draft (D-063), with a fixed `GitHubApiError` message.
  - `mergePullRequest` turns a 405 and a 409 into `GitHub did not merge #<n>: <why>. <GitHub's error>` (D-063).
  - `listComments` sorts oldest first (D-064).
  - The blocked-by calls: a repeat add and a remove of a missing link are ok (D-066, D-067).
- `src/core/github/request.ts` (D-054): `GitHubApiError` (code `GITHUB_ERROR`, fields `status`, `method`, `path`, `tries`). A non-2xx answer gives `GitHub answered <status> to <METHOD> <path>: <message>.` with `tries` 1 when no retry ran.
- `src/core/github/labels.ts`: `HYDRALOOP_LABELS`.
- `test/`: no `test/support/` folder. Tests fake `fetch` (`test/core/github/*.test.ts`). `vitest.config.ts` runs every `test/**/*.test.ts`; `tsconfig.test.json` type-checks `test/`; ESLint lints `test/` with the type-checked rules.
- `CONTRIBUTING.md` line 177 says "A fake GitHub comes later (HL-316). Use it once it exists". This task makes it exist.

## GitHub facts checked this run (read only)

- `issue_dependencies_summary` of #65 (blockers #60 and #57, both closed): `blocked_by` 0, `total_blocked_by` 2. Of #63: `blocked_by` 3, `total_blocked_by` 3. So `total_blocked_by` counts every blocker, open or closed, and `blocked_by` counts only the open ones. Closing a blocker lowers `blocked_by`, not `total_blocked_by`.

## What the issue asks

1. An in-memory class in `test/support/fake-github.ts` that implements `GitHubClient`.
2. One number sequence for issues and PRs, like GitHub.
3. Closing a blocker updates the blocked-by count of the issues it blocks.
4. Merging a PR closes it and sets `merged` true.
5. A `writes` array that logs each write call with its arguments.
6. A clock tests can move, for stale lock and age tests.
7. Acceptance: `test/support/fake-github.test.ts` checks shared numbers, blocker counts and merge state.

The story (#64) adds: the fake keeps the same rules the real API does that matter to the core; a test can check "this step wrote nothing"; blocked-by counts only open blockers. HL-317 (#66) builds a scene builder on top, so the fake needs a way to set up state that is not a logged write.

## Depth

**feature** (the `size:feature` label). New behaviour in one place (`test/support/`), no `src/` code, no decision change. No design stage: no data or API in `src/` changes. Spec and plan get a fresh reviewer each.

## Open questions, with the picks

- **The count.** The issue says "totalBlockedBy"; the story says "counts only open blockers"; GitHub's `total_blocked_by` counts closed ones too (checked above). Pick: the fake keeps GitHub's summary as GitHub does, and gives both numbers through a fake-only read, `blockedBySummary(n)` → `{ blocked_by, total_blocked_by }`. Closing a blocker lowers `blocked_by`. HL-313 picks which field it maps; a note goes on #61 with the fact.
- **Set up, not writes.** Pick: `seed...` methods (issue, PR, comment, label, blocked-by link, branch) set state and log nothing. Only the 13 client write calls log.
- **What a write log entry is.** Pick: `{ call, args }`, one per call, logged when the call starts, so a refused or failed write still shows the step tried. Args are a frozen deep copy.
- **Argument checks.** The real client checks every argument with fixed `TypeError` messages (tested in `test/core/github/`). Pick: the fake checks only the numbers, with the real messages, and the closed sets it needs to work (close reason, merge method). Deep shape checks stay with the real client.
- **Errors.** Pick: the fake throws the real `GitHubApiError` and `HydraError` classes, with the same message forms as the real client, so a step handles them the same way.
- **Times.** Memory `github/comment-time-rule.md`: ISO UTC times like `2026-12-11T10:00:00Z`. The clock starts at a fixed time and moves only when a test moves it.
- **Milestones and CI.** Not in `GitHubClient` yet. The fake stores an issue's milestone number as given. HL-311 and HL-314 add their calls to the fake when they add them to the interface (the type check forces it).
