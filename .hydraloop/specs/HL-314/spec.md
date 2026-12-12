# Spec: HL-314 Milestone calls for sprint mode

## Goal

The client can list milestones, find the current sprint, and close a sprint's milestone. The current sprint is the open milestone with the nearest due date that is today or later, with "today" in the config time zone.

## In scope

- `src/core/github/milestones.ts` (new): `listMilestones`, `currentMilestone`, `closeMilestone`, each taking a `MilestoneContext` (`repo`, `options`), as `dependencies.ts` and `ci.ts` do; `toMilestone`; and `pickCurrentMilestone`, the rule alone, which the fake uses too.
- `GitHubClient` in `client.ts`: `listMilestones(query?: MilestoneQuery): Promise<Milestone[]>`, `currentMilestone(options?: CurrentMilestoneOptions): Promise<Milestone | null>`, `closeMilestone(number: number): Promise<Milestone>`, with doc comments. `MilestoneQuery { state?: IssueListState }` and `CurrentMilestoneOptions { timeZone?: string }` are exported from `client.ts`. The header comments of `client.ts`, `rest-client.ts` and `types.ts` stop saying the milestone calls come later; the `Milestone` doc comments name the rule.
- `RestGitHubClient` calls the three functions.
- `src/core/config/kinds.ts`: export `isTimeZone` (no change to its rule), so the call and the config check agree.
- `FakeGitHub`: `seedMilestone`, the three calls, and `closeMilestone` in `WriteCall` and the write log.
- `docs/architecture.md`: the client line names the milestone calls and the rule.

## Out of scope

- The queue, pick and land themselves (later tasks). Nothing calls `currentMilestone` yet.
- Reading the global config: the caller passes `timezone` in as `timeZone`.
- Creating or editing milestones. Changes to `request`, `paginate` or `Milestone`'s keys.
- LOOP.md section 4 (Son's file). The past-due difference goes to a backlog issue with Ask Son.

## The calls

### `listMilestones(query?)`

1. `query` is `undefined` or a plain object. `state` (own key) is `open`, `closed` or `all`; default `open`. Else `TypeError` `listMilestones: query.state must be open, closed or all`; a `query` that is not an object (or an array, or `null`) gives `TypeError` `listMilestones: query must be an object`. A read that throws gives the same message as a wrong value. Nothing is sent and the token is not read.
2. Reads every page of `GET /repos/<owner>/<name>/milestones` through `paginate`, with `state`. No `sort` or `direction`. Keeps GitHub's order.
3. Each item goes through `toMilestone` (status 200, `GET`, the path).

### `toMilestone`

Reads own keys only. A fit answer is an object with:

- `number`: a safe integer of 1 or more;
- `title`: a string;
- `state`: `open` or `closed`;
- `due_on`: `null`, missing (gives `null`), or a string `Date.parse` reads;
- `open_issues`, `closed_issues`: safe integers of 0 or more.

It gives a frozen `Milestone` with exactly those 6 keys. Anything else throws `GitHubApiError` `GitHub sent a milestone HydraLoop cannot read for <METHOD> <path>.` with the answer's status, method, path and `tries: 0`. The message never holds a value from the answer.

### `currentMilestone(options?)`

1. `options` is `undefined` or a plain object; else `TypeError` `currentMilestone: options must be an object`. `timeZone` (own key) is `undefined` or a string that `isTimeZone` accepts (a time zone name; an offset with `+`, `-` or U+2212 is rejected); else `TypeError` `currentMilestone: options.timeZone must be a time zone such as UTC or Europe/Berlin`. A read that throws gives that key's message. Nothing is sent and the token is not read. Default time zone: `UTC`.
2. Lists the open milestones (as `listMilestones({ state: 'open' })`).
3. Gives `pickCurrentMilestone(list, now(), timeZone)`, where `now` is the client's `now` option, else `Date.now`.
4. Any error from the list passes through as it is.

### `pickCurrentMilestone(milestones, nowMs, timeZone)`

Pure. Today is the date (`YYYY-MM-DD`) of `nowMs` in `timeZone`, built from `Intl.DateTimeFormat(...).formatToParts`. A milestone's due date is the UTC date (`YYYY-MM-DD`) of `Date.parse(due_on)`. It keeps the milestones whose `state` is `open`, whose `due_on` is not `null`, and whose due date is today or later. It gives the one with the earliest due date; on equal due dates, the lowest number. None left: `null`. A milestone due today is current.

### `closeMilestone(number)`

1. `number` must be a safe integer of 1 or more. Else `TypeError` `closeMilestone: number must be a whole number of 1 or more`, with nothing sent.
2. One `PATCH /repos/<owner>/<name>/milestones/<n>` with body `{ state: 'closed' }`, marked idempotent (a 5xx may be retried: the same PATCH twice gives the same state).
3. Gives the answer through `toMilestone` with the answer's status. A GitHub error passes through as it is.

## The fake

- `seedMilestone({ title, state?, due_on? })` gives a `Milestone`. Numbers count up from 1, apart from issue numbers. `state` default `open`, `due_on` default `null`. Logs nothing.
- `open_issues` and `closed_issues` are counted from the fake's issues and PRs whose `milestone` is that number, at the time of the call.
- `listMilestones` checks the query with the same messages and gives the milestones of that state in number order. A read: no write logged.
- `currentMilestone` checks the options with the same messages and gives `pickCurrentMilestone(open milestones, fake.now(), timeZone ?? 'UTC')`. A read.
- `closeMilestone(n)` checks `n` with the same message, logs `{ call: 'closeMilestone', args }`, and sets the state to `closed`. An unknown number rejects with the fake's 404 `GitHubApiError` for `PATCH /repos/<owner>/<name>/milestones/<n>`. Closing a closed milestone gives it again.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/github/milestones.test.ts`: the nearest open due date wins, a past one is skipped, one due today is current, no due date is skipped, a closed one is skipped, equal due dates give the lowest number, none left gives `null`. Today follows the time zone: the same instant gives a different today in `Pacific/Kiritimati` and in `Pacific/Pago_Pago`. Through `currentMilestone` with a fake `fetch` and `now`, and through `pickCurrentMilestone`. |
| 2 | test | Same file: `listMilestones` sends `state` (default `open`), reads every page, keeps order, and maps each answer; a misfit answer gives the milestone misfit error; bad query values give the fixed `TypeError` with nothing sent. `currentMilestone` rejects a bad `timeZone` (an offset, U+2212, an unknown name, a number) with the fixed `TypeError` and nothing sent. |
| 3 | test | Same file: `closeMilestone` sends one PATCH with `{ state: 'closed' }` and gives the mapped milestone, retries a 5xx, passes a 4xx through, and rejects a bad number with the fixed `TypeError` and nothing sent. |
| 4 | test | The fake: `seedMilestone`, the counts, the three calls with the same rule and messages, `closeMilestone` logged as a write and a 404 for an unknown number. In `test/support/fake-github.test.ts` or `test/core/github/milestones.test.ts`. |
| 5 | test | `GitHubClient` has the three calls with their types (type tests). |
| 6 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` all pass. |
| 7 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/github/`, `src/core/config/kinds.ts`, `test/core/github/`, `test/support/`, `docs/architecture.md`, `.hydraloop/specs/HL-314/` and `.hydraloop/memory/` (not `archive/`). |
