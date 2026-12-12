# Spec: HL-218 Build branch names, spec paths and PR titles

## Goal

An owner finds a task's branch, spec folder and PR from its ID (story 2.5). This task adds the three pure functions that build them, next to the ID functions of HL-217.

## In scope

`src/core/ids.ts` exports three more functions and one type. The core barrel already exports everything in `ids.ts`.

**Words** (as in HL-217, D-075). *Prefix*: matches `^[A-Z]{2,5}$`. *Task ID*: a prefix, `-`, and the digits of a number, as `formatTaskId` writes it. *Head*: one of the three starts `parseTaskId` reads (`<ID>`, white space, `-`; `<ID>:`; `[<ID>]`), after any white space, followed by white space or the end.

**`BranchConfig`**: `{ readonly id: string; readonly branch?: string | undefined }`. A `RepoConfig` from the config loader fits it.

**`branchFor(config, id, title)`** gives `<branch prefix>/<digits>` and, when the slug is not empty, `-<slug>`. The whole result is at most 50 characters.

- *Branch prefix*: `config.branch` when it is not `undefined`, else `config.id` in lower case. It is the rule `hydraloop push` uses (D-073).
- *Digits*: the number part of `id` as written: `031` for `HR-031`, `2001` for `HL-2001`.
- *Title text*: when `title` starts with a head whose ID is `id`, that head is dropped. Any other title is used whole.
- *Words*: the title text is put through NFKD, every combining mark (`\p{M}`) is dropped, and then each letter in this table is replaced: `Đ` D, `đ` d, `Ð` D, `ð` d, `Ø` O, `ø` o, `Ł` L, `ł` l, `ı` i, `ß` ss, `ẞ` SS, `Æ` AE, `æ` ae, `Œ` OE, `œ` oe, `Þ` TH, `þ` th. The words are then the runs of ASCII letters and digits, in order. Every other character separates words. Each word is lower-cased by folding only `A` to `Z`.
- *Room*: 50 minus the length of `<branch prefix>/<digits>-`.
- *Slug*: the first words joined by `-`, as many whole words as fit in the room. When there is at least one word, the room is 1 or more, and the first word alone is longer than the room, the slug is the first word's first `room` characters. With no word, or a room under 1, the slug is empty and the result is `<branch prefix>/<digits>`.

Examples, config `{ id: 'HR' }` and ID `HR-031` unless named:
- `Add a link checker` gives `hr/031-add-a-link-checker`.
- Config `{ id: 'HL' }`, `HL-218`, `Build branch names, spec paths and PR titles` gives `hl/218-build-branch-names-spec-paths-and-pr-titles` (50 characters). `HL-218 - Build branch names, spec paths and PR titles`, `HL-218: Build ...` and `[HL-218] Build ...` give the same.
- Config `{ id: 'HR', branch: 'task' }` and `Add a link checker` gives `task/031-add-a-link-checker`.
- `Make the queue skip tasks that wait on a parked pull request` gives `hr/031-make-the-queue-skip-tasks-that-wait-on-a`.
- `Thêm trình kiểm tra đường dẫn` gives `hr/031-them-trinh-kiem-tra-duong-dan`. `Định dạng ĐẦU RA` gives `hr/031-dinh-dang-dau-ra`.
- `Café naïve façade` gives `hr/031-cafe-naive-facade`. `Straße Ærø Łódź Œuvre Þing` gives `hr/031-strasse-aero-lodz-oeuvre-thing`.
- `` Fix: the `--json` flag (v2.0) & 100% "quotes"! `` gives `hr/031-fix-the-json-flag-v2-0-100-quotes`. `C++ / C# — ok?` gives `hr/031-c-c-ok`. `Add\nlinks\there` (a line feed and a tab) gives `hr/031-add-links-here`.
- `ﬁle Ｖ２` (a ligature and full-width letters) gives `hr/031-file-v2`. `İstanbul` gives `hr/031-istanbul`. The Kelvin sign `K` (U+212A) then `elvin` gives `hr/031-kelvin`.
- `HR-032 - Add` gives `hr/031-hr-032-add`. `HR-031 Add` (not a head) gives `hr/031-hr-031-add`.
- `!!!`, `添加链接` and `''` give `hr/031`.
- 60 `a` letters give `hr/031-` and 43 `a` letters (50 characters).
- Config `{ id: 'HL' }`, ID `HL-9007199254740991`, `x` gives `hl/9007199254740991-x`.
- Branch prefix of 44 `a` letters, `Add` gives the prefix, `/031-a` (50). Of 46 letters, `Add` gives the prefix and `/031` (50).

**`specDir(id)`** gives `.hydraloop/specs/<id>`: relative to the repo root, `/` between parts, no trailing slash (D-025). `specDir('HR-031')` is `.hydraloop/specs/HR-031`. Any task ID works, whatever its prefix.

**`prTitle(issue)`** gives the task title of an issue in the first form. `issue` is an object with a string `title`. The title must start with a head for some prefix: the leading run of 2 to 5 capitals before the `-` is taken as the prefix. The result is `taskTitle(<ID>, <the rest of the title after the head>)`. Examples: `HR-031 - Add links`, `HR-031: Add links`, `[HR-031] Add links` and `  HR-031  -   Add links  ` each give `HR-031 - Add links`. `HL-2001: Fix it` gives `HL-2001 - Fix it`. `ABCDE-001 - x` gives `ABCDE-001 - x`.

**Wrong arguments.** Each throws a `TypeError` with a fixed message that never holds the value. Checks run in this order; the first that fails gives its message.

`branchFor`:
1. `config` is not an object (or is `null`), or any step on it throws (a getter, a Proxy trap, a revoked Proxy): `config must be an object`.
2. `config.id` is not a prefix: `task ID prefix must be 2 to 5 capital letters`.
3. `config.branch` is not `undefined` and not a string matching `^[a-z]+$`: `config branch must be one lower-case word`.
4. `id` is not a task ID: `task ID must be a prefix, a dash and a number as formatTaskId writes it`.
5. The prefix of `id` is not `config.id`: `task ID prefix must be the config id`.
6. `title` is not a string: `task title must be a string`.
7. `<branch prefix>/<digits>` is longer than 50 characters: `branch prefix and task number must fit in 50 characters`.

`specDir`: `id` is not a task ID: `task ID must be a prefix, a dash and a number as formatTaskId writes it`.

`prTitle`:
1. `issue` is not an object (or is `null`), any step reading `title` throws, or `title` is not a string: `issue must be an object with a string title`.
2. The title does not start with a head for some prefix: `issue title must start with a task ID`.
3. The rest is not a good `taskTitle` title (empty after trimming, or a control character): `task title must be one line of text`.

**Time.** All three run in time linear in the input length.

**Docs.** `docs/architecture.md`: the `src/core/ids.ts` line names `branchFor`, `specDir` and `prTitle`, and the "Planned" line names only the next free task ID for E2.

Draft decision in `decisions.md`.

## Out of scope

- `nextFreeId` (HL-219), the queue and PR lookup (HL-401, HL-405), `pr open` and claim (E5).
- Using `branchFor` in `hydraloop push`, or sharing the prefix rule with it.
- LOOP.md section 0, which writes PR titles as `HL-<hl>: <title>` by hand. Son owns it.
- Any change to `formatTaskId`, `parseTaskId`, `taskTitle` behaviour or to the HL-217 tests.

## Acceptance items

| # | Proof | Item |
| --- | --- | --- |
| 1 | test | The issue's check, a long title: the 50-character `HL-218` example, the `Make the queue ...` example, the 60 `a` example, and the 44 and 46 letter branch prefix examples give the results listed. Every result is at most 50 characters. |
| 2 | test | The issue's check, accents: the Vietnamese, Latin and table examples, `ﬁle Ｖ２`, `İstanbul` and the Kelvin sign give the results listed. |
| 3 | test | The issue's check, symbols: the symbol, control character, `!!!`, `添加链接` and `''` examples give the results listed. |
| 4 | test | The prefix and head rules: the story example, `branch: 'task'`, `{ id: 'HL', branch: 'hl' }`, the three heads of the same ID dropped, `HR-032 - Add` and `HR-031 Add` kept, and the safe-integer ID give the results listed. |
| 5 | test | `specDir` gives `.hydraloop/specs/HR-031`, `.hydraloop/specs/HL-2001` and `.hydraloop/specs/ABCDE-001`. |
| 6 | test | `prTitle` gives the results listed for each example, and its result read by `parseTaskId` with that prefix gives the ID. |
| 7 | test | Every wrong argument gives its exact message, which holds none of the bad value's text. Cases: config `null`, `undefined`, `'HR'`, a getter that throws, a Proxy whose `get` throws, a revoked Proxy; `id` of `hr`, `H`, `ABCDEF`, a number; `branch` of `''`, `'Hl'`, `'h-l'`, `'h1'`, `null`, `1`; `id` of `HR-31`, `HR-0031`, `hr-031`, `''`, `undefined`, `31`; `id` `HL-031` with config `HR`; `title` of `undefined`, `null`, `31`, a `String` object; a branch prefix of 47 letters. `specDir` of `HR-31`, `HR-031 `, `''`, `undefined`, `null`. `prTitle` of `null`, `undefined`, `'HR-031 - x'`, `{}`, `{ title: 31 }`, a getter that throws, a Proxy whose `get` throws, a revoked Proxy; titles `Add links`, `HR-31 - x`, `hr-031 - x`, `ABCDEF-001 - x`, `HR-031 x`; titles `HR-031 -`, `[HR-031]`, `HR-031: a\nb`. Two bad arguments give the first one's message. |
| 8 | test | Long input stays fast: `branchFor` on a title of 1,000,000 letters, of 1,000,000 `é`, and of 1,000,000 spaces; `prTitle` on 1,000,000 spaces then `HR-031 - x`, on `HR-031 - ` then 1,000,000 letters, and on 1,000,000 capitals then `-001 - x`. Each ends in under 1 second with the right result. |
| 9 | test | `src/core/index.ts` exports `branchFor`, `specDir` and `prTitle`, the same functions as `src/core/ids.ts`. |
| 10 | command | `grep -n "branchFor" docs/architecture.md` prints the `ids.ts` line, and `grep -n "^Planned:" docs/architecture.md` no longer names branch names or spec paths. |
| 11 | command | The checks pass: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `cd planning && npm ci && npm run check`. |
| 12 | command | The diff touches only `src/core/ids.ts`, `test/core/ids.test.ts` (lines added only, none removed), `docs/architecture.md`, `.hydraloop/specs/HL-218/` and `.hydraloop/memory/` (not `archive/`). `package.json` and `package-lock.json` do not change. |
