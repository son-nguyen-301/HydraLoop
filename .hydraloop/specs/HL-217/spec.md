# Spec: HL-217 Parse and format task IDs

## Goal

Every task has one short ID, such as `HR-031`, written the same way everywhere. This task adds the three pure functions that write an ID, read one from a title, and write a task title.

## In scope

`src/core/ids.ts` (new) exports three functions. The core barrel `src/core/index.ts` exports them too.

**Words.**
- *Prefix*: a string that matches `^[A-Z]{2,5}$`, the config `id` rule.
- *Number*: a safe integer of 1 or more (`Number.isSafeInteger(n) && n >= 1`).
- *Digits of n*: `String(n)` padded on the left with `0` to 3 characters. 1 gives `001`, 31 gives `031`, 999 gives `999`, 1000 gives `1000`, 2001 gives `2001`.
- *Task ID*: a prefix, `-`, then the digits of a number. A run of digits is the digits of a number only when it equals the digits of its own value: so `31`, `0031`, `01000` and `000` are not, and a run whose value is past `Number.MAX_SAFE_INTEGER` is not.
- *White space*: the characters `String.prototype.trim` removes.

**`formatTaskId(prefix, n)`** gives `<prefix>-<digits of n>`. `formatTaskId('HR', 31)` is `HR-031`; `formatTaskId('HL', 2001)` is `HL-2001`.

**`parseTaskId(title, prefix)`** gives the task ID at the start of `title`, or `null`. It skips any white space at the start, then reads one of these heads, where `<ID>` is `<prefix>-` and then a run of one or more ASCII digits that must be the digits of a number:
1. `<ID>`, one or more white space characters, `-`
2. `<ID>:`
3. `[<ID>]`

The head must be followed by a white space character or the end of the title. The prefix must match exactly, case included. The result is the ID text as found, which is `formatTaskId(prefix, value)`. Any other title gives `null`: no head, another prefix, a run of digits that is not the digits of a number, or a head followed by any other character.

Examples with prefix `HR`: `HR-031 - Add links`, `HR-031: Add links`, `[HR-031] Add links`, `  HR-031 - x`, `HR-031  -  x`, `HR-031 -`, `HR-031:` and `[HR-031]` give `HR-031`; `HR-1000: x` gives `HR-1000`. `Add links`, `HR-031 Add links`, `HR-031-x`, `HR-031 -x`, `HR-031:x`, `[HR-031]x`, `[HR-031 - x`, `HR-031]`, `x HR-031 - y`, `hr-031 - x`, `HL-031 - x`, `HRX-031 - x`, `HR-31 - x`, `HR-0031 - x`, `HR-000 - x`, `HR- - x`, `HR-031 — x` (an em dash) and `''` give `null`.

**`taskTitle(id, title)`** gives `<id> - <title, trimmed>`. `taskTitle('HR-031', '  Add links ')` is `HR-031 - Add links`. For any prefix `P`, task ID `id` with prefix `P` and good title `t`, `parseTaskId(taskTitle(id, t), P)` is `id`.

**Wrong arguments.** Each throws a `TypeError` with a fixed message that never holds the value. Checks run in argument order: the first bad argument gives its message.
- A prefix that is not a string matching the prefix rule: `task ID prefix must be 2 to 5 capital letters`.
- `n` that is not a number (`typeof n !== 'number'`) or not a number by the rule above: `task number must be a whole number from 1 to 9007199254740991`.
- `title` in `parseTaskId` that is not a string: `task title must be a string`.
- `id` in `taskTitle` that is not a string or not a task ID for some prefix: `task ID must be a prefix, a dash and a number as formatTaskId writes it`.
- `title` in `taskTitle` that is not a string, is empty after trimming, or holds a character from U+0000 to U+001F, U+007F to U+009F, U+2028 or U+2029 after trimming: `task title must be one line of text`.

**Time.** All three functions run in time linear in the input length. No regex that can backtrack reads the title.

**Docs.** `docs/architecture.md` lists `src/core/ids.ts` among today's core modules, and its "Planned" line names what is left of story 2.5 (branch names, spec paths and the next free ID) instead of "task IDs".

Draft decision in `decisions.md`.

## Out of scope

- `branchFor`, `specDir`, `prTitle` (HL-218), `nextFreeId` (HL-219), the queue (HL-401).
- Reading the prefix from the config: callers pass `config.id`.
- Any change to the config schema, the CLI, or an approved test file.
- The `[object Object]` step text in 24 issues: a planning bug, triaged.

## Acceptance items

| # | Proof | Item |
| --- | --- | --- |
| 1 | test | The issue's check, the three title forms: with prefix `HR`, `HR-031 - Add links`, `HR-031: Add links` and `[HR-031] Add links` each give `HR-031`. |
| 2 | test | The issue's check, padding: `formatTaskId('HR', n)` for 1, 9, 31, 99, 100, 999, 1000, 2001, 12345 gives `HR-001`, `HR-009`, `HR-031`, `HR-099`, `HR-100`, `HR-999`, `HR-1000`, `HR-2001`, `HR-12345`; `formatTaskId('HL', Number.MAX_SAFE_INTEGER)` gives `HL-9007199254740991`; prefixes of 2 and 5 letters work. |
| 3 | test | Every example in the `parseTaskId` paragraph gives the result listed there. `HR-9007199254740991 - x` gives that ID; `HR-9007199254740992 - x` gives `null`. A head followed by a tab, a line feed or U+00A0 counts as followed by white space. |
| 4 | test | `taskTitle` writes `<id> - <title>` with the title trimmed, and the round trip holds for prefixes `HR`, `HL`, `ABCDE` and numbers 1, 31, 999, 1000, 2001. |
| 5 | test | Every wrong argument in the list gives its exact `TypeError` message, and the message holds none of the bad value's text. Cases: prefixes `hr`, `H`, `ABCDEF`, `H1`, `HR `, `''`, `undefined`, `null`, `1`, a `String` object, an object; numbers `0`, `-1`, `1.5`, `NaN`, `Infinity`, `2 ** 53`, `'31'`, `31n`, `undefined`; a `parseTaskId` title of `undefined`, `null`, `31`, a `String` object; `taskTitle` ids `HR-31`, `HR-0031`, `HR-000`, `hr-031`, `H-031`, `HR-031 `, `''`, `undefined`; `taskTitle` titles `''`, `'   '`, `'a\nb'`, `'a\tb'`, `'a\u0085b'`, `'a\u2028b'`, `'a\u007fb'`, `undefined`. When both arguments are bad, the first one's message is given. |
| 6 | test | Long input stays fast: `parseTaskId` on a title of 1,000,000 spaces then `HR-031 - x`, on `HR-` then 1,000,000 digits, and on `[HR-031` then 1,000,000 spaces, and `taskTitle` on a title of 1,000,000 letters, each end in under 1 second with the right result. |
| 7 | test | `src/core/index.ts` exports `parseTaskId`, `formatTaskId` and `taskTitle`, the same functions as `src/core/ids.ts`. |
| 8 | command | `grep -n "src/core/ids.ts" docs/architecture.md` prints the core list line, and the "Planned" line no longer says "task IDs (E2)". |
| 9 | command | The checks pass: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `cd planning && npm ci && npm run check`. |
| 10 | command | The diff touches only `src/core/ids.ts` (new), `src/core/index.ts`, `docs/architecture.md`, new files under `test/` (status `A`), `.hydraloop/specs/HL-217/` and `.hydraloop/memory/` (not `archive/`). `package.json` and `package-lock.json` do not change. |
