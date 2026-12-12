# Investigation: HL-313

Task HL-313 (issue #61), story 3.4 (#59), epic E3 (#44), Sprint 2. P1, `size:small`.

## What the issue asks

Read `issue_dependencies_summary.total_blocked_by` into the `Issue` type. Add `freshBlockers(n)`, which always calls the list, for use just before pick, since the count can lag. Add a doc comment that says when to use the count and when to call the list. Files: `src/core/github/rest-client.ts`, `src/core/github/dependencies.ts`. Proof: `test/core/github/dependencies.test.ts` checks the count is read and `freshBlockers` calls the list.

The story (#59) says: "The Issue type carries totalBlockedBy from the summary." and "the core can skip the list call when the count is 0. The count lagged a few seconds ... so before the core picks an issue it always calls the list for that one issue."

## What exists today (read this run)

- `src/core/github/types.ts`: `Issue` has 8 fields (`id`, `number`, `title`, `body`, `state`, `author`, `labels`, `milestone`). No count.
- `src/core/github/rest-client.ts`: `toIssue` maps every issue answer (list, get, create, update, close, and each blocked-by item through `DependencyContext.toIssue`). It reads own keys with `field` and throws the misfit error on a value that does not fit.
- `src/core/github/dependencies.ts`: `listBlockedBy`, `addBlockedBy`, `removeBlockedBy`, each taking a `DependencyContext` (D-066). `readBlockers` reads every page.
- `src/core/github/client.ts`: `GitHubClient` with `listBlockedBy`, `addBlockedBy`, `removeBlockedBy`.
- `test/support/fake-github.ts`: `FakeGitHub implements GitHubClient` (D-068). `blockedBySummary(n)` already gives `blocked_by` and `total_blocked_by` as GitHub does (D-069). Its `toIssue` builds the 8 fields. Items have `kind: 'issue' | 'pr'`.
- `.hydraloop/DECISIONS.md` D-057: field names follow REST in snake_case, and "the blocked-by count of story 3.4 ("totalBlockedBy") is the field `total_blocked_by` (planned, HL-313)". So the field is `total_blocked_by`, not `totalBlockedBy`.
- D-069 and memory `github/dependency-summary-counts.md`: `total_blocked_by` counts closed blockers too; only `blocked_by` drops when a blocker closes. A note on #61 says the same.

## GitHub facts checked this run (read only)

- `GET /issues/61` gave `issue_dependencies_summary: {"blocked_by":0,"blocking":2,"total_blocked_by":1,"total_blocking":2}`. #61 has one closed blocker (#60).
- `GET /issues?per_page=2`, `GET /issues/61/dependencies/blocked_by` and `GET /search/issues` items all carry the summary.
- `GET /issues?state=all&per_page=100`: 56 items have no summary, and every one of them is a pull request. `GET /issues/472` (a PR) has no summary. So an issue answer for a PR has no count.

## What this means

- `total_blocked_by` is safe to skip work with: 0 means no blocker, open or closed, was linked when GitHub counted. It cannot say "ready": a closed blocker still counts. And it lags a new link by seconds. So the doc comment says: 0 lets a caller skip the list; any other number, or the moment before pick, calls the list.
- `freshBlockers(n)` gives the open blockers from one list read (every page), never from the count. Pick needs "is anything open still blocking", so it gives only open ones; `listBlockedBy` already gives all.
- A PR answer has no summary, so the field is `number | null`.

## Old tests that change

Adding a field to `Issue` breaks 51 tests that compare whole `Issue` objects or key lists (tried this run): `test/core/github/issues.test.ts`, `test/core/github/dependencies.test.ts`, `test/support/fake-github.test.ts`, and the type tests in `test/core/github/client-types.test.ts` and `dependencies.test.ts`. Each needs the new key in its expected value. No old rule changes.

## Depth

`small`: the `size:small` label wins. One area (`src/core/github/`), one field and one call, no decision change (D-057 names the field).

## Open questions

None for Son. The issue word `totalBlockedBy` is settled by D-057 as `total_blocked_by`.
