# Investigation: HL-218 Build branch names, spec paths and PR titles

Issue #42. Story 2.5 (#40), epic E2 (#19), Sprint 2. Labels `size:small`, `P1`, `area:config`. Needs #41 (HL-217, closed).

## What exists today

- `src/core/ids.ts` (HL-217, D-075): `formatTaskId`, `parseTaskId` and `taskTitle`, with private helpers `isPrefix`, `isNumber`, `digitsOf`, `readDigits`, `isNumberDigits`, `isControl` and `isTaskId`. `parseTaskId` reads the three heads `HR-031 - `, `HR-031:` and `[HR-031]` by hand, with no backtracking regex. Wrong arguments throw a `TypeError` with a fixed message.
- `src/core/index.ts` already has `export * from './ids.js'`, so new exports reach the barrel with no change.
- `src/core/config/schema.ts` line 125: `id` is 2 to 5 capitals. Line 132: `branch` is optional, one lower-case word (`^[a-z]+$`), with no length cap.
- `src/cli/commands/push.ts` line 158: the branch prefix is `config.branch ?? config.id.toLowerCase()` (D-073). Branch names here must use the same prefix.
- `src/core/github/types.ts`: `Issue.title` starts with the task ID.
- `test/core/ids.test.ts` (HL-217, approved): items 1 to 7 of HL-217.
- `docs/architecture.md` line 49: the `ids.ts` line. Line 58: "Planned: branch names, spec paths and the next free task ID (E2)".
- D-025: the spec folder is `.hydraloop/specs/<ID>/`.

## What the issue asks

`branchFor(config, id, title)`, `specDir(id)` and `prTitle(issue)` in `src/core/ids.ts`. The slug is lower case, ASCII only, words joined by `-`, cut at a word boundary so the whole branch is at most 50 characters. Accents are stripped first (for example Vietnamese letters). Proof: `test/core/ids.test.ts` checks a long title, a title with accents and a title with symbols.

Story 2.5: the branch for `HR-031` "Add a link checker" is `hr/031-add-a-link-checker`. The spec folder is `.hydraloop/specs/HR-031/`. The PR title is the same as the issue title. Epic E5 (`planning/epics/E05-main-loop.yaml` line 358) says the same: the PR title is `<ID> - <issue title>`.

## Users later

- HL-219 (next free ID) does not use these.
- `hydraloop pr open` and claim (E5) build the branch, the spec folder and the PR title of a task.
- HL-405 finds a task's PR by branch name or by the ID in the PR title.

## Depth

small. The `size:small` label sets it. Three pure functions in an existing module, no command, no file format, no decision change. One draft decision records the branch name, spec folder and PR title forms.

## Choices made here

- The branch prefix is `branch` from the config, else `id` in lower case: the same rule `hydraloop push` uses (D-073), so push takes every branch `branchFor` makes.
- The number part of the branch is the ID's digits as written (`031`, `2001`), as the story shows.
- Accents: NFKD, then drop combining marks, then a small table for letters that do not split (`đ` to `d`, `ø` to `o`, `ß` to `ss` and a few more). Vietnamese `đ` needs the table: NFKD leaves it whole.
- Lower case folds only A to Z, after the slug is ASCII, so no Unicode case rule (Kelvin sign, dotted I) can slip in (memory `markers/ascii-login-fold.md`).
- When the title starts with the same task ID (any of the three heads), `branchFor` drops it, so a caller may pass the issue title as it is.
- When even the first word does not fit, it is cut to fit. A title with no ASCII letter or digit left gives a branch with no slug: `hr/031`.
- `specDir` gives the path with no trailing slash, relative to the repo root, so callers can join a file name.
- `prTitle` reads the ID with any prefix of 2 to 5 capitals (it takes no config) and writes `taskTitle(id, rest)`, so all three heads become the first form.
- LOOP.md section 0 still writes task PR titles as `HL-<hl>: <title>` by hand. `parseTaskId` reads both. Changing LOOP.md is Son's call; this task does not.

## Open questions

None that block.
