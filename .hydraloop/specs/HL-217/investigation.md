# Investigation: HL-217 Parse and format task IDs

Issue #41. Story 2.5 (#40), epic E2 (#19), Sprint 2. Labels `size:small`, `P1`, `area:config`. Needs #21 (HL-201, closed).

## What exists today

- No code reads or writes a task ID. `grep -rn "parseTaskId\|formatTaskId\|taskTitle" src test` finds nothing.
- `src/core/config/schema.ts` line 125: `id` is 2 to 5 capital letters (`/^[A-Z]{2,5}$/`). Line 136: `found_id_start` is a positive integer. This repo sets `id: HL` and `found_id_start: 2001`, so IDs run from `HL-101` to `HL-2013` today.
- `src/core/github/types.ts` line 26: the `Issue.title` comment says the title starts with the task ID (LOOP.md section 0).
- `src/core/run-id.ts`: a small pure module in the core with its own fixed `TypeError` messages and a `pad` helper. The style to follow.
- `src/core/index.ts`: the core barrel. Each module is exported from it.
- `docs/architecture.md` lines 39 to 55: the list of core modules today, and the "Planned" line that names "task IDs (E2)".
- LOOP.md section 0: a task title is `HL-101 - Title`; a task PR title is `HL-<hl>: <title>`. Both forms are in use on GitHub today.

## What the issue asks

`src/core/ids.ts` with `parseTaskId(title, prefix)`, `formatTaskId(prefix, n)` and `taskTitle(id, title)`. Numbers are padded to 3 digits and grow past 999 with no padding change. The prefix comes from config `id`. Proof: `test/core/ids.test.ts` checks the three title forms and padding.

Step 2 of the issue reads `[object Object]`. The source, `planning/epics/E02-config.yaml` line 486, says: accept `HR-031 - Title`, `HR-031: Title` and `[HR-031] Title` when parsing; always write the first form. The step holds `: ` outside quotes, so YAML reads it as a map, and the issue sync prints the object. 24 issues show the same text. That is a planning bug, for triage.

## Users later

- HL-218 adds `branchFor`, `specDir` and `prTitle` to the same file.
- HL-219 parses every issue and PR title and gives `formatTaskId(prefix, max + 1)`.
- HL-401 parses the task ID from each queue row's title.

## Depth

small. The `size:small` label sets it. One new pure module in the core, no command, no file format, no decision change. One draft decision records the ID format.

## Choices made here

- An ID is canonical: its number is exactly what `formatTaskId` writes. So `HR-31`, `HR-0031` and `HR-000` are not IDs. One ID has one spelling, so HL-219 and the queue never count one task twice.
- The prefix match is exact and case-sensitive, as the config rule is capitals only.
- Wrong arguments throw a `TypeError` with a fixed message that never echoes the value, as `newRunId` (D-040) and `checkCommand` (D-049) do.
- The parser reads the title by hand from the start, with no regex that can backtrack, so a long title stays linear (memory `cli/fold-lines-linear.md`).

## Open questions

None that block.
