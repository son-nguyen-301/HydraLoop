# Spec: HL-313 Read the blocked-by count from the issue summary

## Goal

Each `Issue` carries GitHub's blocked-by count, so the queue can skip the list call for an issue that never had a blocker. `freshBlockers(n)` reads the open blockers from the list, never from the count, for the moment just before pick.

## In scope

- `Issue.total_blocked_by: number | null` in `src/core/github/types.ts`, with a doc comment that says when to use the count and when to call the list. The issue says `totalBlockedBy`; D-057 already names the field `total_blocked_by`.
- `toIssue` in `src/core/github/rest-client.ts` reads it from `issue_dependencies_summary.total_blocked_by`. It covers every call that gives an `Issue` (list, get, create, update, close, and each blocked-by item).
- `freshBlockers(ctx, number)` in `src/core/github/dependencies.ts`; `GitHubClient.freshBlockers(number): Promise<Issue[]>` in `client.ts`; `RestGitHubClient.freshBlockers` calls it.
- `FakeGitHub`: the field on every `Issue` it gives, and `freshBlockers`.
- `docs/architecture.md`: the client line names the count and `freshBlockers`.
- The old tests that compare whole `Issue` objects or the `Issue` key list get the new key (investigation.md, "Old tests that change"). No old rule changes.

## Out of scope

- `blocked_by` (open count), `blocking` and `total_blocking`: not mapped. The queue uses `freshBlockers` for open blockers.
- The queue and pick themselves (later tasks).
- Changes to `paginate`, `request`, `listBlockedBy`, `addBlockedBy`, `removeBlockedBy`.
- `FakeGitHub.blockedBySummary`: not changed (D-069).

## The field

`toIssue` reads the own key `issue_dependencies_summary` of the answer:

- missing, `undefined` or `null`: `total_blocked_by` is `null`. GitHub sends no summary on a PR.
- an object (not an array) whose own key `total_blocked_by` is a safe integer of 0 or more: that number.
- anything else (not an object, an array, the key missing, a negative, a fraction, a string, `NaN`): the issue misfit error, as for any other field (`GitHubApiError`, `tries: 0`, the fixed text `GitHub sent an issue HydraLoop cannot read for <METHOD> <path>.`).

The other keys of the summary are not read. The `Issue` stays frozen and has exactly 9 keys.

Doc comment on the field, in substance: every blocker, open or closed, from GitHub's summary; `null` for a PR. It may lag a new link by seconds and does not drop when a blocker closes. So 0 lets a caller skip the list; it never says an issue is ready. Just before pick, call `freshBlockers`.

## The call: `freshBlockers(number)`

1. `number` must be a safe integer of 1 or more. Else it rejects with `TypeError` `freshBlockers: number must be a whole number of 1 or more`, with nothing sent and before the token is read.
2. It reads the full blocked-by list of issue `number` (every page, the same GET as `listBlockedBy`), every time. It never reads or trusts `total_blocked_by`, and never skips the call.
3. It gives the blockers whose `state` is `open`, in GitHub's order, as `Issue` objects. A blocker from another repo is kept as GitHub gives it. Closed blockers are left out. No open blocker: `[]`.
4. Any error from the read passes through as it is.

Doc comment on the client call, in substance: use it just before pick; it always calls the list because the count can lag.

## The fake

- Every `Issue` the fake gives has `total_blocked_by`: for an issue item, the number of its blocker links, open or closed (the same number as `blockedBySummary(n).total_blocked_by`); for a PR item, `null`.
- `freshBlockers(n)` checks `n` with the same `TypeError` text, finds the issue as `listBlockedBy` does (same not-found error), and gives the open blockers in link order. It is a read: it logs nothing in `writes`.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/github/dependencies.test.ts`: `total_blocked_by` is read from the summary (0, a number, and with closed blockers), is `null` with no summary or a null summary, and a summary that does not fit gives the misfit error. Through `getIssue`, `listIssues` and `listBlockedBy`. |
| 2 | test | `test/core/github/dependencies.test.ts`: `freshBlockers` sends the blocked-by GET every time, even when the issue's count is 0, reads every page, gives only open blockers in order (another repo's kept), gives `[]` when none is open, passes a GitHub error through, and rejects a bad number with the fixed `TypeError` and nothing sent. |
| 3 | test | The fake: every `Issue` has the field (count for an issue, `null` for a PR), and `freshBlockers` gives the open blockers and logs no write. In `test/support/fake-github.test.ts` or `test/core/github/dependencies.test.ts`. |
| 4 | test | `Issue` has exactly 9 keys and `GitHubClient` has `freshBlockers(number): Promise<Issue[]>` (type tests). |
| 5 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` all pass. |
| 6 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/github/`, `test/core/github/`, `test/support/`, `docs/architecture.md`, `.hydraloop/specs/HL-313/` and `.hydraloop/memory/` (not `archive/`). |
