# Tests: HL-218

All new tests are at the end of `test/core/ids.test.ts`: 130 tests in 9 describe blocks, `HL-218 item 1` to `HL-218 item 9`. No HL-217 line changes. One import line is added: `branchFor`, `prTitle`, `specDir` and the type `BranchConfig` from `src/core/ids.ts`. Item 9 uses the core barrel `src/core/index.ts`, which the file already imports.

The functions are pure, so no test touches a file, the network, GitHub, npm or a model. Every letter outside ASCII and every control character is written as a `\u` escape in the source. A python scan found no real one after the last write.

Calls with wrong types go through the functions cast to loose types (`looseBranch`, `looseSpecDir`, `loosePrTitle`). They use the HL-217 helper `expectTypeError`: a `TypeError`, the exact message, and the message does not hold the bad value's text (skipped when that text is part of the fixed message, as in HL-217).

The fixed messages:

- config: `config must be an object`
- config id: `task ID prefix must be 2 to 5 capital letters`
- config branch: `config branch must be one lower-case word`
- id: `task ID must be a prefix, a dash and a number as formatTaskId writes it`
- id prefix: `task ID prefix must be the config id`
- branchFor title: `task title must be a string`
- length: `branch prefix and task number must fit in 50 characters`
- issue: `issue must be an object with a string title`
- head: `issue title must start with a task ID`
- rest: `task title must be one line of text`

Config `HR` is `{ id: 'HR' }`, ID `HR-031`, unless named. `HL_TITLE` is `Build branch names, spec paths and PR titles`.

## Which test proves which item

| Item | Test (describe: it) | Input | Expected |
| --- | --- | --- | --- |
| 1 | item 1: $name gives the listed branch (5 tests) | `HL`, `HL-218`, `HL_TITLE`; `Make the queue skip tasks that wait on a parked pull request`; 60 `a`; branch of 44 `a`, `Add`; branch of 46 `a`, `Add` | `hl/218-build-branch-names-spec-paths-and-pr-titles`; `hr/031-make-the-queue-skip-tasks-that-wait-on-a`; `hr/031-` and 43 `a`; the prefix and `/031-a`; the prefix and `/031` |
| 1 | item 1: $name gives at most 50 characters (5 tests) | the same 5 | length at most 50 |
| 1 | item 1: the lengths are the listed ones | the same 5 | 50, 47, 50, 50, 50 |
| 1 | item 1: a branch prefix of 45 letters (not listed; the words settle it) | branch of 45 `a`, `Add` | the prefix and `/031` (room 0, no slug) |
| 1 | item 1: a word that does not fit is left out whole (not listed) | 40 `a`, a space, `bcdef` | `hr/031-` and 40 `a` |
| 2 | item 2: $name gives $want (7 tests) | `Th\u00eam tr\u00ecnh ki\u1ec3m tra \u0111\u01b0\u1eddng d\u1eabn`; `\u0110\u1ecbnh d\u1ea1ng \u0110\u1ea6U RA`; `Caf\u00e9 na\u00efve fa\u00e7ade`; `Stra\u00dfe \u00c6r\u00f8 \u0141\u00f3d\u017a \u0152uvre \u00deing`; `\ufb01le \uff36\uff12`; `\u0130stanbul`; `\u212aelvin` | `hr/031-them-trinh-kiem-tra-duong-dan`; `hr/031-dinh-dang-dau-ra`; `hr/031-cafe-naive-facade`; `hr/031-strasse-aero-lodz-oeuvre-thing`; `hr/031-file-v2`; `hr/031-istanbul`; `hr/031-kelvin` |
| 2 | item 2: the cases hold the characters the spec names | the input strings | NFC, U+212A, U+0130 (a guard on the input; it passes before the build) |
| 2 | item 2: every letter of the table (not listed as an example) | all 17 table letters in pairs | `hr/031-dd-dd-oo-ll-i-ss-ss-aeae-oeoe-thth` |
| 2 | item 2: the Vietnamese title in NFD (not listed) | the first title in NFD | `hr/031-them-trinh-kiem-tra-duong-dan` |
| 3 | item 3: $name gives $want (6 tests) | ``Fix: the `--json` flag (v2.0) & 100% "quotes"!``; `C++ / C# \u2014 ok?`; `Add\nlinks\there`; `!!!`; `\u6dfb\u52a0\u94fe\u63a5`; `''` | `hr/031-fix-the-json-flag-v2-0-100-quotes`; `hr/031-c-c-ok`; `hr/031-add-links-here`; `hr/031` three times |
| 3 | item 3: $name gives $want (3 tests, not listed) | `Add\u2028links\u0085here\u00a0now`; `__proto__ toString constructor`; `  --Add--  ` | `hr/031-add-links-here-now`; `hr/031-proto-tostring-constructor`; `hr/031-add` |
| 4 | item 4: the story example | `Add a link checker` | `hr/031-add-a-link-checker` |
| 4 | item 4: branch 'task' | `{ id: 'HR', branch: 'task' }`, `Add a link checker` | `task/031-add-a-link-checker` |
| 4 | item 4: { id: 'HL', branch: 'hl' } | `HL-218`, `HL_TITLE` | `hl/218-build-branch-names-spec-paths-and-pr-titles` |
| 4 | item 4: the head of the same ID is dropped (3 tests) | `HL-218 - `, `HL-218: `, `[HL-218] `, each then `HL_TITLE` | the same 50-character branch |
| 4 | item 4: $title is kept whole (2 tests) | `HR-032 - Add`; `HR-031 Add` | `hr/031-hr-032-add`; `hr/031-hr-031-add` |
| 4 | item 4: the largest safe ID | `HL`, `HL-9007199254740991`, `x` | `hl/9007199254740991-x` |
| 4 | item 4: $name gives $want (4 tests, not listed) | `  HR-031 - Add`; `HR-031 -`; `HR-031:x`; `HR-031 - HR-031 - Add` | `hr/031-add`; `hr/031`; `hr/031-hr-031-x`; `hr/031-hr-031-add` |
| 4 | item 4: branch undefined (not listed) | `{ id: 'HR', branch: undefined }`, `Add` | `hr/031-add` |
| 4 | item 4: 5 letters and 4 digits (not listed) | `{ id: 'ABCDE' }`, `ABCDE-001`, `x`; `HR-1000`, `Add` | `abcde/001-x`; `hr/1000-add` |
| 4 | item 4: a config with more keys (not listed) | `{ id: 'HR', name: 'site', extra: 1 }`, `Add` | `hr/031-add` |
| 5 | item 5: specDir($id) (3 tests) | `HR-031`, `HL-2001`, `ABCDE-001` | `.hydraloop/specs/` and the ID |
| 5 | item 5: the largest safe ID (not listed) | `HL-9007199254740991` | `.hydraloop/specs/HL-9007199254740991` |
| 6 | item 6: $title gives $want (6 tests) | `HR-031 - Add links`, `HR-031: Add links`, `[HR-031] Add links`, `  HR-031  -   Add links  `, `HL-2001: Fix it`, `ABCDE-001 - x` | `HR-031 - Add links` four times; `HL-2001 - Fix it`; `ABCDE-001 - x` |
| 6 | item 6: parseTaskId of the result (6 tests) | the same 6, with prefix `HR`, `HL`, `ABCDE` | `HR-031`, `HL-2001`, `ABCDE-001` |
| 6 | item 6: $title gives $want (3 tests, not listed) | `[ABCDE-001] x`; `HR-031 - HR-032 - x`; `HR-1000:\tAdd links` | `ABCDE-001 - x`; `HR-031 - HR-032 - x`; `HR-1000 - Add links` |
| 6 | item 6: an issue with more keys (not listed) | `{ title: 'HR-031: Add links', number: 42, body: 'x' }` | `HR-031 - Add links` |
| 7 | item 7: branchFor with config $name (7 tests) | `null`, `undefined`, `'HR'`, a getter on `id` that throws, a getter on `branch` that throws (id `HR`), a Proxy whose `get` throws, a revoked Proxy | config message; never the thrown error's text |
| 7 | item 7: branchFor with config id $name (5 tests) | `hr`, `H`, `ABCDEF`, `31`, `undefined` | config id message |
| 7 | item 7: branchFor with config branch $name (6 tests) | `''`, `'Hl'`, `'h-l'`, `'h1'`, `null`, `1` | config branch message |
| 7 | item 7: branchFor with id $name (6 tests) | `HR-31`, `HR-0031`, `hr-031`, `''`, `undefined`, `31` | id message |
| 7 | item 7: id HL-031 and config HR | `HL-031` | id prefix message |
| 7 | item 7: branchFor with title $name (4 tests) | `undefined`, `null`, `31`, `new String('Add links')` | branchFor title message |
| 7 | item 7: a branch prefix of 47 letters | branch of 47 `a` | length message |
| 7 | item 7: specDir of $name (5 tests) | `HR-31`, `HR-031 `, `''`, `undefined`, `null` | id message |
| 7 | item 7: prTitle of $name (9 tests) | `null`, `undefined`, `'HR-031 - x'`, `{}`, `{ title: 31 }`, a getter on `title` that throws, a Proxy whose `get` throws, a revoked Proxy, `{ title: new String('HR-031 - x') }` (not listed) | issue message |
| 7 | item 7: the head message (5 tests) | titles `Add links`, `HR-31 - x`, `hr-031 - x`, `ABCDEF-001 - x`, `HR-031 x` | head message |
| 7 | item 7: the title message (3 tests) | titles `HR-031 -`, `[HR-031]`, `HR-031: a\nb` | rest message |
| 7 | item 7: the line feed case holds a line feed | the input string | character 9 is U+000A (a guard on the input; it passes before the build) |
| 7 | item 7: branchFor checks in the listed order | (`null`, `HR-31`, 31); (`{ id: 'hr', branch: 'Hl' }`, `HR-31`, 31); (`{ id: 'HR', branch: 'Hl' }`, `HR-31`, 31); (`HR`, `HR-31`, 31); (`HR`, `HL-031`, 31); (branch of 47 `a`, `HR-031`, 31) | config; config id; config branch; id; id prefix; branchFor title (before length) |
| 7 | item 7: prTitle checks the head before the rest | `{ title: 'Add\nlinks' }`; `{ title: 'HR-31 -' }` | head message |
| 8 | item 8 (6 tests) | `branchFor` on 1,000,000 `a`; on 1,000,000 `\u00e9`; on 1,000,000 spaces. `prTitle` on 1,000,000 spaces then `HR-031 - x`; on `HR-031 - ` then 1,000,000 `a`; on 1,000,000 `A` then `-001 - x` | `hr/031-` and 43 `a`; `hr/031-` and 43 `e`; `hr/031`; `HR-031 - x`; the title; the head message. Each call under 1 second by `performance.now()` |
| 9 | item 9: the core barrel | `core.branchFor`, `core.specDir`, `core.prTitle` | each is a function, the same one as in `src/core/ids.ts` |

## Fails first

Run on 2026-12-12, before the build: `npx vitest run test/core/ids.test.ts`.

```
 Test Files  1 failed (1)
      Tests  128 failed | 163 passed (291)
```

- All 161 HL-217 tests pass.
- 128 of the 130 HL-218 tests fail. The functions do not exist yet, so each fails with `... is not a function`, or with a message check such as `expected 'looseBranch is not a function' to be 'config must be an object'`.
- 2 HL-218 tests pass: they check only the test inputs (the Vietnamese, Kelvin and dotted I strings, and the line feed in `HR-031: a\nb`).
- Item 9 fails at `typeof core.branchFor`, so it cannot pass while both sides are `undefined`.

`npx eslint test/core/ids.test.ts` and `npm run typecheck` now fail only because the new exports are missing. With throwaway stubs for the four exports, both were clean; the stubs were removed and `src/core/ids.ts` is unchanged.

## Notes for the builder

1. Item 7 lists "`id` of `hr`, `H`, `ABCDEF`, a number" between the config cases and the branch cases. The tests read it as `config.id`, with the message for the config id. The task ID cases come later in the list.
2. Item 4 names `{ id: 'HL', branch: 'hl' }`, but the spec gives no result for it. The test expects the same branch as `{ id: 'HL' }`.
3. Check 1 of `branchFor` says any step on `config` that throws gives the config message. The tests include a getter on `branch` that throws, with a good `id`. It must give the config message, so read both `config.id` and `config.branch` in the one `try`, before checking `id` (as the plan says).
4. Only one head is dropped. `HR-031 - HR-031 - Add` gives `hr/031-hr-031-add`. `HR-031:x` is not a head and gives `hr/031-hr-031-x`.
5. Item 8 says "the right result" for 1,000,000 capitals then `-001 - x`. No prefix of 2 to 5 capitals is followed by `-` there, so the test expects the head message `TypeError`, in under 1 second.
6. Item 8 says "1,000,000 letters" without naming them. The tests use `a`.
7. "A `RepoConfig` fits it" has no test. It is a type fact, and no acceptance item names it.
8. The tests marked "not listed" are not spec examples. Each follows from the spec words. If you read a word another way, say so in the PR before you change a test.

## Approved test files

Small depth: the tester wrote them; the code reviewer checks them in review (LOOP.md section 8).

| File | git hash-object |
| --- | --- |
| `test/core/ids.test.ts` | `5845ae60fb2f388f616a9a6b1118042bb5528a93` |
