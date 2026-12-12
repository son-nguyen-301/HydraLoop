# Investigation: HL-219 Find the next free task ID from GitHub

Issue #43. Story 2.5 (#40), epic E2 (#19), Sprint 2. Labels `size:small`, `P1`, `area:config`. Needs #42 (HL-218, closed).

## What exists today

- `src/core/ids.ts` (HL-217, HL-218; D-075, D-076): `formatTaskId(prefix, n)` writes `HR-031` (3 digits, grows past 999) and throws a `TypeError` for a number that is not a safe integer of 1 or more. `parseTaskId(title, prefix)` reads the ID at the start of a title in three forms (`HR-031 - x`, `HR-031: x`, `[HR-031] x`) and gives `null` for anything else, `HR-31` and `HR-0031` included.
- `src/core/github/client.ts`: the `GitHubClient` interface (D-056). `listIssues({ state: 'all' })` gives every issue, open and closed, every page, with pull requests dropped (D-058). `listPullRequests({ state: 'all' })` gives every PR, every page (D-062). Both page through `paginate`, which stops after 1000 pages (memory `github/cap-followed-links.md`).
- `test/support/fake-github.ts`: `FakeGitHub` (HL-316, D-068). `seedIssue` and `seedPullRequest` take a title and a state; `listIssues` drops PRs and both list calls filter by `state` (default `open`).
- `src/core/config/schema.ts` line 125: `id` is 2 to 5 capitals. Line 136: `found_id_start` is an optional positive whole number. Nothing reads it yet.
- `src/core/index.ts`: the core barrel. `export * from './ids.js'` is there; `next-id.ts` needs its own line.
- `docs/architecture.md` line 48: the `ids.ts` line. Line 57: "Planned: the next free task ID (E2), ...".

## What the issue asks

`nextFreeId(gh, config)` in `src/core/next-id.ts`. It lists every issue and PR (open and closed) through the client interface, parses the IDs with the config `id`, and returns `formatTaskId(prefix, max + 1)`, or `<prefix>-001` when none exist. No locking: the run lock keeps two runs from numbering at once. Proof: `test/core/next-id.test.ts` with a fake holding HR-007 and HR-031 gets HR-032.

## Users later

- HL-516 (`hydraloop issue new`, E5) takes the next free ID from "the ID module".

## Depth

small. The `size:small` label sets it. One pure-ish function over the client interface in a new module, no command, no file format, no decision change. One draft decision records the rule.

## Choices made here

- Two list calls, in order: `listIssues({ state: 'all' })`, then `listPullRequests({ state: 'all' })`. The issue list drops PRs, so both are needed. No search API (the issue says "search-free"): search lags and caps at 1000 results.
- Only titles count, read with `parseTaskId(title, config.id)`. Other prefixes, malformed spellings (`HR-31`) and IDs not at the start do not count.
- `found_id_start` is not used. The issue asks for the highest number plus one. Whether `issue new` starts found issues at `found_id_start` is HL-516's call.
- The highest number at the largest safe integer leaves no next number: a `RangeError` with a fixed message, not a wrong ID.
- Wrong arguments reject with a `TypeError` and a fixed message, before any GitHub call (D-040, D-049, D-062 style).
- An error from a list call rejects `nextFreeId` with that same error. After a failed issue list, the PR list is not asked.

## Open questions

None that block.
