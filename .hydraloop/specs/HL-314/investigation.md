# Investigation: HL-314 Milestone calls for sprint mode

Issue #62. Story #59 (3.4 Issue dependencies and milestones), epic #44. Needs #52 (closed). No open blocked-by link.

## What exists today

- `src/core/github/types.ts` has `Milestone` (`number`, `title`, `state`, `due_on`, `open_issues`, `closed_issues`) from HL-305 (D-057). Its doc comments leave the order of sprints to this task.
- `src/core/github/client.ts`: `GitHubClient` has the issue, label, PR, comment, blocked-by and CI calls. The header says "The milestone calls of story 3.4 come later". No milestone call exists.
- `src/core/github/rest-client.ts`: `RestGitHubClient`. The blocked-by calls live in `dependencies.ts` and the CI call in `ci.ts`; each takes a context with the repo and the request options (D-066). `toIssue` already reads an issue's milestone number.
- `src/core/github/request.ts`: `request` and `paginate`; `RequestOptions.now` is the clock (default `Date.now`).
- `src/core/config/kinds.ts`: the `timeZone` kind (HL-205). It rejects offsets on purpose (memory `config/intl-varies.md`); `isTimeZone` is not exported. `src/core/config/global-schema.ts` has the optional `timezone` key. No core code reads it yet.
- `test/support/fake-github.ts`: `FakeGitHub implements GitHubClient` (D-068). It has a clock (`now`, `advance`) and a write log. No milestones.
- `docs/architecture.md`: the client line lists the calls so far.
- On GitHub today, `due_on` is midnight UTC of the due date (Sprint 2: `2026-12-25T00:00:00Z`).

## What the issue asks

`listMilestones({ state })`, `currentMilestone()` and `closeMilestone(n)` in `src/core/github/milestones.ts`. The current sprint is the open milestone with the nearest due date that is today or later. "Today" uses the config time zone. Acceptance: a test that the nearest open due date wins and a past one is skipped.

## The rule question

A note on #62 from the HL-305 review says the issue picks by nearest due date, while `.hydraloop/LOOP.md` section 4 picks the open milestone `Sprint <N>` with the lowest N. Today they give the same answer: Sprints 2 to 14 are open and their due dates rise with N, and Sprint 2 is due 2026-12-25. They differ only when an open sprint is past its due date. The issue rule then skips it; LOOP.md keeps it.

This task builds what the issue asks, since its acceptance check names the past-due skip, and the hand-run LOOP.md rule is not a numbered decision. It records the rule as a draft decision and opens a backlog issue with `**Ask Son:**` so Son settles the past-due case in LOOP.md or in the queue task. It is not a blocker: no call site uses `currentMilestone` yet.

## Depth

small. The `size:small` label wins. One area (`src/core/github/`), three calls on an interface that exists, no decision change.

## Open questions

- Time zone: the client has no config. `currentMilestone` takes an optional `timeZone` (the global `timezone` value) and uses UTC when none is given.
- A milestone with no due date is never current.
