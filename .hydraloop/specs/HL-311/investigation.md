# Investigation: HL-311

Task HL-311 (issue #58), story 3.3 (#55), epic E3 (#44), Sprint 2. P1, `size:small`.

## What the issue asks

`getCiState(sha)` reads the check runs and the combined commit status of one commit and gives `pending`, `success`, `failure` or `none` (no CI set up). Any failed or cancelled check means failure. It gives the names of the failed checks for the run summary. File: `src/core/github/ci.ts`. Proof: `test/core/github/ci.test.ts` checks the four states from recorded answers.

The story asks: "getCiState returns pending, success or failure for the head commit." Land (LOOP.md section 15 step 3) waits until every check is complete and green, polling, and goes back to Build on red.

## What exists today (read this run)

- `src/core/github/types.ts`: `CiStatus` (`pending | success | failure | none`) and `CheckState` (`{ state, failed }`, "failed empty unless state is failure"). D-057. Typed in `test/core/github/client-types.test.ts` and exported from the core barrel.
- `src/core/github/client.ts`: `GitHubClient`, 21 calls plus `whoAmI`. Its comments say "the CI call of story 3.3 ... comes later". No `getCiState`.
- `src/core/github/rest-client.ts`: `RestGitHubClient`. The blocked-by calls live in `dependencies.ts` as functions that take a context (`repo`, the request options, `toIssue`), so `dependencies.ts` never imports `rest-client.ts` (D-066). `ci.ts` can take the same shape.
- `src/core/github/request.ts`: `request` and `paginate`. `paginate` reads only pages that are JSON arrays; D-055 says "lists wrapped in an object (search, check runs) wait for a caller that needs them". Both CI answers are objects (`{ total_count, check_runs }`, `{ state, statuses, total_count, ... }`), so `ci.ts` needs its own page loop on top of `request`, with a page cap (memory `github/cap-followed-links.md`).
- `test/support/fake-github.ts`: `FakeGitHub implements GitHubClient` (D-068). Adding a call to the interface makes the type check fail until the fake has it too. The HL-316 investigation says "HL-311 and HL-314 add their calls to the fake when they add them to the interface".
- `docs/architecture.md`: the client line lists the calls; it needs the CI call.

## GitHub facts checked this run (read only)

- `GET /repos/son-nguyen-301/HydraLoop/commits/9c2cf57.../check-runs` (the head of PR #470) gave `total_count: 2` and two runs, `check (node 20)` and `check (node 22)`, each `status: completed`, `conclusion: success`. Each run has `name`, `status`, `conclusion` and many fields the core does not need.
- `GET .../commits/9c2cf57.../status` gave `state: "pending"`, `statuses: []`, `total_count: 0`. So the combined `state` is `pending` when the commit has no statuses at all: the top-level `state` cannot be trusted alone. The code must read the `statuses` list.
- The repo has CI on PRs (`.github/workflows/ci.yml`), as GitHub Actions check runs, and no commit statuses.

From GitHub's docs (REST, 2022-11-28): a check run `status` is `queued`, `in_progress`, `completed`, `waiting`, `requested` or `pending`; a `conclusion` is `success`, `failure`, `neutral`, `cancelled`, `skipped`, `timed_out`, `action_required`, `stale`, `startup_failure` or null. A commit status `state` is `error`, `failure`, `pending` or `success`. Both lists take `per_page` (max 100) and `page`. The check runs list takes `filter=latest` (the default), so a re-run shows only its newest run.

## Depth

`small`: the `size:small` label wins. One area (`src/core/github/`), one new call, no decision change (D-055 named this case; D-057 already has the type).

## Open questions, with picks

- Which conclusions pass? Pick: `success`, `neutral` and `skipped` pass; every other conclusion of a completed run fails (`failure`, `cancelled`, `timed_out`, `action_required`, `stale`, `startup_failure`, null, unknown text). Land must not merge on a state it does not know, so it fails closed.
- Failure or pending first? Pick: any failure gives `failure` even while other checks run. Land goes back to Build on red at once, and the summary names the failed checks.
- Fake: seed raw runs and statuses, and share one pure function `ciStateOf` with the real client, so the fake and the client cannot drift.
