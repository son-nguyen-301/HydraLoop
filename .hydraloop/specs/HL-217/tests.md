# Tests: HL-217

All tests are in `test/core/ids.test.ts`: 161 tests. They import `formatTaskId`, `parseTaskId` and `taskTitle` from `src/core/ids.ts`, and the core barrel from `src/core/index.ts`. The functions are pure, so no test touches a file, the network, GitHub, npm or a model.

Calls with wrong types go through the functions cast to `(first: unknown, second: unknown) => unknown`. Every special character in a test string is written as a `\u` escape in the source.

The fixed messages:

- prefix: `task ID prefix must be 2 to 5 capital letters`
- number: `task number must be a whole number from 1 to 9007199254740991`
- `parseTaskId` title: `task title must be a string`
- `taskTitle` id: `task ID must be a prefix, a dash and a number as formatTaskId writes it`
- `taskTitle` title: `task title must be one line of text`

## Which test proves which item

| Item | Test (describe: it) | Input | Expected |
| --- | --- | --- | --- |
| 1 | item 1: %j gives HR-031 (3 tests) | prefix `HR`; `HR-031 - Add links`, `HR-031: Add links`, `[HR-031] Add links` | `HR-031` |
| 2 | item 2: formatTaskId('HR', $n) (9 tests) | 1, 9, 31, 99, 100, 999, 1000, 2001, 12345 | `HR-001`, `HR-009`, `HR-031`, `HR-099`, `HR-100`, `HR-999`, `HR-1000`, `HR-2001`, `HR-12345` |
| 2 | item 2: formatTaskId('HL', 2001) | `HL`, 2001 | `HL-2001` |
| 2 | item 2: Number.MAX_SAFE_INTEGER | `HL`, 9007199254740991 | `HL-9007199254740991` |
| 2 | item 2: prefixes of 2 and 5 letters | `AB` 7; `ABCDE` 7; `ABCDE` 1000 | `AB-007`, `ABCDE-007`, `ABCDE-1000` |
| 3 | item 3: %j gives HR-031 (8 tests) | `HR-031 - Add links`, `HR-031: Add links`, `[HR-031] Add links`, `  HR-031 - x`, `HR-031  -  x`, `HR-031 -`, `HR-031:`, `[HR-031]` | `HR-031` |
| 3 | item 3: 'HR-1000: x' | `HR-1000: x` | `HR-1000` |
| 3 | item 3: %j gives null (18 tests) | `Add links`, `HR-031 Add links`, `HR-031-x`, `HR-031 -x`, `HR-031:x`, `[HR-031]x`, `[HR-031 - x`, `HR-031]`, `x HR-031 - y`, `hr-031 - x`, `HL-031 - x`, `HRX-031 - x`, `HR-31 - x`, `HR-0031 - x`, `HR-000 - x`, `HR- - x`, `HR-031 \u2014 x`, `''` | `null` |
| 3 | item 3: the em dash case holds U+2014 | the em dash title | character 7 is U+2014 |
| 3 | item 3: the largest safe number | `HR-9007199254740991 - x` | `HR-9007199254740991` |
| 3 | item 3: one past it | `HR-9007199254740992 - x` | `null` |
| 3 | item 3: a head followed by a tab, a line feed, U+00A0 (9 tests) | `HR-031 -`, `HR-031:`, `[HR-031]`, each then `\t`, `\n` or `\u00a0`, then `x` | `HR-031` |
| 3 | item 3: white space the words settle (3 tests) | `\t\n\u00a0\ufeff\u3000HR-031 - x`; `HR-031\t- x`; `HR-031:\u3000x` | `HR-031` |
| 3 | item 3: not white space (4 tests) | `\u0085HR-031 - x`; `HR-031:\u0085x`; `[HR-031]\u200bx`; `[ HR-031] x` | `null` |
| 3 | item 3: a longer prefix | `HR-031 - x` with `HRX`; `HRX-031 - x` with `HRX` | `null`; `HRX-031` |
| 3 | item 3: prefixes of 2 and 5 letters parse | `AB-007: x` with `AB`; `[ABCDE-1000] x` with `ABCDE` | `AB-007`; `ABCDE-1000` |
| 4 | item 4: the spec example | `taskTitle('HR-031', '  Add links ')` | `HR-031 - Add links` |
| 4 | item 4: taskTitle (4 tests) | (`HR-031`, `Add links`); (`HL-2001`, `\tFix it\n`); (`ABCDE-001`, `x`); (`HR-031`, `a\u00a0b`) | `HR-031 - Add links`; `HL-2001 - Fix it`; `ABCDE-001 - x`; `HR-031 - a\u00a0b` |
| 4 | item 4: the round trip (15 tests) | prefixes `HR`, `HL`, `ABCDE` by numbers 1, 31, 999, 1000, 2001; titles `Add links`, `  Add links `, `- x`, `: y`, `[z]`, `HR-001 - inner` | `taskTitle` gives `<id> - <title trimmed>`, and `parseTaskId` of it with the prefix gives `formatTaskId(prefix, n)` |
| 5 | item 5: formatTaskId with prefix $name (11 tests) | `hr`, `H`, `ABCDEF`, `H1`, `HR `, `''`, `undefined`, `null`, `1`, `new String('HR')`, an object whose `toString` gives `HR`; number 31 | prefix message |
| 5 | item 5: parseTaskId with prefix $name (11 tests) | the same prefixes; title `HR-031 - x` | prefix message |
| 5 | item 5: the prefix is checked when the title has no head | (`Add links`, `hr`); (`''`, `H`) | prefix message |
| 5 | item 5: formatTaskId with number $name (9 tests) | `0`, `-1`, `1.5`, `NaN`, `Infinity`, `2 ** 53`, `'31'`, `31n`, `undefined`; prefix `HR` | number message |
| 5 | item 5: parseTaskId with title $name (4 tests) | `undefined`, `null`, `31`, `new String('HR-031 - x')`; prefix `HR` | `parseTaskId` title message |
| 5 | item 5: taskTitle with id $name (8 tests) | `HR-31`, `HR-0031`, `HR-000`, `hr-031`, `H-031`, `HR-031 `, `''`, `undefined`; title `Add links` | id message |
| 5 | item 5: taskTitle with id, the words settle (8 tests) | `ABCDEF-031`, `HR-9007199254740992`, `HR-031-x`, ` HR-031`, `HR031`, `HR-`, `null`, `new String('HR-031')` | id message |
| 5 | item 5: taskTitle with title $name (8 tests) | `''`, `'   '`, `a\nb`, `a\tb`, `a\u0085b`, `a\u2028b`, `a\u007fb`, `undefined`; id `HR-031` | `taskTitle` title message |
| 5 | item 5: taskTitle with title, the words settle (9 tests) | `a\u2029b`, `a\u0000b`, `a\u001fb`, `a\u009fb`, `a\rb`, `\u0085` alone, `null`, `31`, `new String('Add links')` | `taskTitle` title message |
| 5 | item 5: a long or secret-looking value | `SECRET-VALUE-zq81 ` 20 times as a prefix (both functions), as an id, and twice with a line feed between as a title | the fixed message; it does not hold the value |
| 5 | item 5: both arguments bad (3 tests) | `formatTaskId`: (`hr`, 0), (`undefined`, `undefined`), (`new String('HR')`, `'31'`); `parseTaskId`: (`undefined`, `hr`), (31, `undefined`), (`null`, `ABCDEF`); `taskTitle`: (`HR-31`, `''`), (`undefined`, `undefined`), (`''`, `a\nb`) | the first argument's message |
| 6 | item 6: 4 tests | 1,000,000 spaces then `HR-031 - x`; `HR-` then 1,000,000 `1`s; `[HR-031` then 1,000,000 spaces; `taskTitle('HR-031', 1,000,000 a's)` | `HR-031`, `null`, `null`, `HR-031 - ` and the letters; each under 1000 ms by `performance.now()` |
| 7 | item 7: the core barrel | `import * as core from src/core/index.ts` | `core.parseTaskId`, `core.formatTaskId`, `core.taskTitle` are functions and `toBe` the ones from `src/core/ids.ts` |

Every wrong-argument test checks three things: the error is a `TypeError`, its message is exactly the fixed text, and, when the bad value has text that is not part of the fixed text, the message does not hold it. The exact match already proves the message holds no value. The extra check names the leak if it ever happens.

Rows marked "the words settle" are not in the spec's lists. They follow from the spec's words (white space, task ID, the title rule), not from a new choice.

Items 8, 9 and 10 are command proofs. They have no test here.

## Failure before the build

`npx vitest run test/core/ids.test.ts`, run on 2026-12-12 before `src/core/ids.ts` exists:

~~~
 FAIL  test/core/ids.test.ts [ test/core/ids.test.ts ]
Error: Cannot find module '../../src/core/ids.js' imported from .../test/core/ids.test.ts
 ❯ test/core/ids.test.ts:8:1

 Test Files  1 failed (1)
      Tests  no tests
~~~

The suite fails at import. `tsc -p tsconfig.test.json` fails only on the missing module (`TS2307` for `../../src/core/ids.js`) and the three names the barrel does not export yet (`TS2339`). `npx eslint` fails only with `no-unsafe-*` errors on calls whose types come from the missing module.

Against a throwaway reference `src/core/ids.ts` written from the spec and the plan (deleted, never committed), all 161 tests passed, and lint and typecheck of the test file were clean.

## Approved test files

Approved in round 1 of the test spec review.

| File | git hash-object |
| --- | --- |
| `test/core/ids.test.ts` | `0227ce8ddf5ae65227bf525d1cce6d039d3f1742` |
