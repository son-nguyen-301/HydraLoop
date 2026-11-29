# Tests: HL-209

Written by the tester before the code. Every test checks behaviour through the public exports of `src/core/markers/kinds.js` and `src/core/index.js`. No test reads a file, the env or the network, and no test calls GitHub, npm or a model. The expected kinds and fields are written out in the tests from the issue text (#31) and `design.md`. They are never read from the code.

## Files

| File | Tests | What it covers |
| --- | --- | --- |
| `test/core/markers/kinds.test.ts` | 267 | Items 1 to 7 and 9. Item 1 is the issue's proof. |
| `test/core/markers/kinds-types.test.ts` | 14 | Item 8. Its type checks run in `npm run typecheck` (D-006). vitest runs its runtime part. |

No existing test file or fixture is changed. No fixture is added.

## Test-side data

- `KINDS`: the 14 kinds of the issue, in the design's order: claim, investigated, design-approved, spec-approved, plan-approved, tests-approved, built, proved, review, fixed, needs-ask, parked, landed, verify-failed. Both files write it out.
- `RUN` is `{ name: "run", type: "run", required: true, requiredOnRead: true }`. `AT` is `{ name: "at", type: "time", required: true, requiredOnRead: false }`.
- `OWN_FIELDS`: the own fields of each kind, in order, as `{ name, type, required, requiredOnRead, values? }`. A field is compared without its `what` text, and with `values` only when the field has the key.
- `EXPECTED` (types file): keyed by kind, then by field, typed `{ [K in MarkerKind]: FieldRules<MarkerFieldValues[K]> }`, as design.md "The types" says.
- `WHO`, `FOR`, `STAGE` (types file): `as const satisfies readonly <type>[]`, so each value must fit the type, and an `expectTypeOf` check makes the const list every member of the type.

## Which test proves which item

| # | File | Describe block and tests | Input | Expected |
| --- | --- | --- | --- | --- |
| 1 | kinds | "item 1: MARKER_KINDS": "holds exactly the 14 kinds of the issue, in the design's order", "names each kind once", "has %s" (14), "has no other kind, not even stop or note from LOOP.md" | `MARKER_KINDS` | An array equal to `KINDS`, length 14, each kind once, no `stop`, no `note`, no kind outside `KINDS`. |
| 2 | kinds | "item 2: isMarkerKind": "%s is a kind" (14), "%s is not a kind" (29), "agrees with MARKER_KINDS for every kind" | Each of the 14 kinds. Then `stop`, `note`, `Claim`, `CLAIM`, ` claim`, `claim `, `claim\n`, `""`, `approved`, `runner:claim`, `hydraloop:claim`, `needs_ask`, `toString`, `__proto__`, `constructor`, `hasOwnProperty`, `length`, `"0"`, `0`, `1`, `null`, `undefined`, `true`, `{ kind: "claim" }`, `{}`, `["claim"]`, `[]`, `new String("claim")`, `Symbol("claim")`. | `true` for each kind. `false` for every other value. |
| 3 | kinds | "item 3: run and at on every kind": "COMMON_MARKER_FIELDS is exactly run then at", "%s starts with run (run) then at (time), both required on write" (14), "%s is COMMON_MARKER_FIELDS then its own fields" (14), "run is the only field that must be there on read" | `COMMON_MARKER_FIELDS`, `markerFields(kind)` for each kind, `MARKER_TABLE[kind].fields` | `COMMON_MARKER_FIELDS` is `[RUN, AT]`. Each `markerFields(kind)` starts with `RUN` then `AT`, and equals `COMMON_MARKER_FIELDS` then the row's fields. The only field with `requiredOnRead: true` is `run`, in every kind. |
| 4 | kinds | "item 4: the own fields of each kind": "%s has the fields of the issue" (14), one test each for review, fixed, needs-ask, parked and landed, "%s has an empty own-field list, not a missing one" (9), "only decisions, stage and for are optional on write" | `MARKER_TABLE[kind].fields` and `markerFields(kind)` | review: `round` (count, required), `stage` (choice, optional, `design`, `spec`, `plan`, `tests`). fixed: `round` (count, required). needs-ask: `who` (choice, required, `owner`, `approver`), `for` (choice, optional, `question`, `merge`). parked: `approver` (login, required). landed: `pr` (count, required), `decisions` (decisions, optional). The other nine kinds: an empty array, so `markerFields` gives only run and at. Across all kinds, the fields with `required: false` are exactly `landed.decisions`, `needs-ask.for`, `review.stage`. |
| 5 | kinds | "item 5: field rules": "%s: values is there and non-empty only on a choice field" (14), "%s: no field name repeats" (14), "%s: no own field is named run, at, kind or legacy" (14), "%s: every field has a name, a known type and a non-empty what" (14), "COMMON_MARKER_FIELDS follow the same rules" | Every field of every kind | A choice field has a `values` array with one or more distinct, trimmed, one-line strings. Any other field has no `values` key at all. Names are unique per kind, lower-case letters only, and no own field is `run`, `at`, `kind` or `legacy`. `type` is one of the six `MarkerFieldType` words. `required` and `requiredOnRead` are booleans. `what` is a string with text. A field has no key outside name, type, required, requiredOnRead, values, what. |
| 6 | kinds | "item 6: MARKER_TABLE rows": "has one row per kind, keyed by kind, in MARKER_KINDS order", "%s: the row's kind is its key" (14), "%s: the row has only kind, writer, readers and fields" (14), "%s: writer is one line of text" (14), "%s: readers holds one or more lines of text" (14), "has no row for stop, note or a prototype key" | `MARKER_TABLE` | `Object.keys(MARKER_TABLE)` equals `KINDS` and `MARKER_KINDS`. Each row is an own key, its `kind` is its key, and its keys are only `fields`, `kind`, `readers`, `writer`. `writer` is a non-empty string with no line break. `readers` is an array of one or more such strings. No own key `stop`, `note`, `toString`, `__proto__` or `constructor`. |
| 7 | kinds | "item 7: everything is frozen": "MARKER_KINDS, COMMON_MARKER_FIELDS and MARKER_TABLE are frozen", "%s: the row, its lists, its fields and their values are frozen" (14), "%s: markerFields gives the same frozen list on each call" (14), "a write throws TypeError and changes nothing" | `Object.isFrozen` on every level. Then 23 writes: push, index write and `length = 0` on `MARKER_KINDS`; push and field writes on `COMMON_MARKER_FIELDS`; add, replace and delete a `MARKER_TABLE` key; write `writer` and `fields` on a row; push and index write on `readers`; push on an empty `fields`; pop on review's fields; write `required` and `values` and delete `what` on a field; push and index write on `stage` values; push and splice on a `markerFields` result, and a write on one of its fields. | Frozen: `MARKER_KINDS`, `COMMON_MARKER_FIELDS` and each of its fields, `MARKER_TABLE`, every row, every `readers` list, every `fields` list, every field, every `values` list, and every `markerFields(kind)` result and its fields. `markerFields(kind)` is the same array (`toBe`) on each call. Each write throws `TypeError` (ES modules are strict). After them a JSON snapshot of all exports is the same as before, `MARKER_KINDS` still equals `KINDS`, `isMarkerKind("stop")` is false, review's fields and claim's `markerFields` are unchanged. |
| 8 | types | "item 8: the types": 14 tests, listed below | Type-level checks with `expectTypeOf` and `@ts-expect-error`. Runtime checks of `EXPECTED`, `WHO`, `FOR`, `STAGE` against `MARKER_TABLE`. | See below. |
| 9 | kinds | "item 9: core exports": "src/core/index.ts gives the same objects as kinds.ts", "the index exports work as the module ones do" | `import * as core from src/core/index.js` | `core.MARKER_KINDS`, `core.MARKER_TABLE`, `core.COMMON_MARKER_FIELDS`, `core.isMarkerKind` and `core.markerFields` are the same values (`toBe`) as in `kinds.js`. |
| 10 | command | (no test) | See "Item 10" | 14 row doc comments, each with "Written by" and "Read by". |
| 11 | command | (no test) | See "Item 11" | All checks pass. |

### Item 8 in detail

| Test | Checks |
| --- | --- |
| "MarkerKind is the 14 kinds, and keyof MarkerFieldValues is MarkerKind" | `MarkerKind` equals the union of `KINDS` and the 14 literals written out. `keyof MarkerFieldValues` and `(typeof MARKER_KINDS)[number]` equal `MarkerKind`. |
| "the exports have the design's types" | `MarkerFieldType` is the six words. `MARKER_TABLE` is `Readonly<Record<MarkerKind, MarkerKindInfo>>`. `markerFields` takes a `MarkerKind` and returns `readonly MarkerField[]`; `markerFields("stop")` does not compile. `isMarkerKind` takes `unknown` and guards `MarkerKind`. |
| "the own field values have the design's types" | `round` and `pr` are `number`, `stage` is the four stages, `who` is `owner` or `approver`, `for` is `question` or `merge`, `approver` is `string`, `decisions` is `readonly string[]`. `claim` and `verify-failed` have no keys. |
| "the choice consts list every member of their type" | `WHO`, `FOR` and `STAGE` each hold every member of their type. |
| "the choice consts match the values in MARKER_TABLE" | The `values` of `needs-ask.who`, `needs-ask.for` and `review.stage` in the table equal `WHO`, `FOR` and `STAGE`, in order. |
| "EXPECTED matches MARKER_TABLE: the same own fields and the same required split" | `EXPECTED` lists the kinds in `KINDS` order (the compiler makes it cover every kind, field and rule of `MarkerFieldValues`). For each kind, the table's own field names and their `required` split equal `EXPECTED[kind]`. |
| "Marker<K> needs every required field, and ParsedMarker<K> needs only kind and run" | Full markers compile. A `Marker<K>` with no `round`, `at`, `run`, `who`, `approver` or `pr` does not compile. The same objects with no `round`, `at`, `who`, `approver` or `pr` compile as `ParsedMarker<K>`. A `ParsedMarker` with no `run` does not compile. |
| "a field value of the wrong type does not compile" | `round: "1"`, `stage: "ui"`, `who: "son"` and `for: "land"` do not compile. |
| "Marker<\"claim\"> has no round, and a field of another kind does not compile" | `Marker<"claim">` and `ParsedMarker<"claim">` have no `round`; `Marker<"claim">` has no `legacy`. A claim with `round`, a fixed marker with `stage`, a parked marker with `who`, and `kind: "built"` as `Marker<"claim">` do not compile. |
| "ParsedMarker accepts legacy: true, and Marker does not" | `legacy: true` compiles on `ParsedMarker`; its type is `true \| undefined`. `legacy: false` on `ParsedMarker`, and `legacy: true` on `Marker`, do not compile. |
| "ParsedMarker makes every field but kind and run optional" | On `ParsedMarker`, `kind` and `run` are sure, `at`, `pr` and `round` may be `undefined`. On `Marker`, `pr` is `number` and `at` is `string`. |
| "Marker and ParsedMarker with no argument are unions keyed by kind" | `Marker["kind"]` is `MarkerKind`. `Extract<Marker, { kind: "review" }>` is `Marker<"review">`. `if (m.kind === "review") m.round` compiles and works at runtime. `m.round` on any `Marker`, or on a `Marker<"claim">`, does not compile. |
| "a marker is read only" | A write to `round` on `Marker` or to `run` on `ParsedMarker` does not compile. |
| "src/core/index.ts exports the types" | `MarkerKind`, `MarkerField`, `MarkerFieldType`, `MarkerKindInfo`, `MarkerFieldValues`, `Marker` and `ParsedMarker` from the index equal the ones from `kinds.js`. |

Each `@ts-expect-error` line must hold a type error, or `npm run typecheck` fails with TS2578. So a type that is too loose fails as surely as one that is too strict.

## Item 10

Build first, then count the doc comments that hold both "Written by" and "Read by" in `src/core/markers/kinds.ts`, read as text. Run from the repo root:

~~~
npm run build && node -e 'const s=require("node:fs").readFileSync("src/core/markers/kinds.ts","utf8");const b=s.match(/\/\*\*[\s\S]*?\*\//g)??[];const any=b.filter(c=>/Written by|Read by/.test(c)).length;const both=b.filter(c=>c.includes("Written by")&&c.includes("Read by")).length;console.log(`row doc comments: ${both} with both, ${any} with either`);process.exit(both===14&&any===14?0:1)'
~~~

Pass: it prints `row doc comments: 14 with both, 14 with either` and exits 0. So the 14 row comments each hold both words, and no other doc comment in the file uses them. Any other count exits 1. Save the output in `evidence/`.

## Item 11

Run from the repo root, after the code:

~~~
npm run typecheck
npm test
npm run build
cd planning && npm run check
~~~

Pass: each exits 0. `npm test` shows the two new files beside the 22 earlier ones (today: `Test Files 22 passed`, `Tests 968 passed`, not counting the new files). `npm run lint` is not added yet (HL-103). Save the output in `evidence/`.

## How the tests were checked

The tester ran both files against a stub written from design.md, in a copy of the repo outside the worktree (not committed). All 281 tests and `npm run typecheck` passed. Then each of these changes to the stub failed the typecheck or a test: a `round` on claim in `MarkerFieldValues`; `stage` required; a `ui` stage; `values` not frozen; `readers` not frozen; `markerFields` giving a new array on each call; `isMarkerKind` using `in` (so `toString` passed); `at` required on read; no `legacy` on `ParsedMarker`. The item 10 command gave 14 on the stub.

## Memory applied

- `markers/read-rule-and-every-epic.md`: the read rule is tested on its own. `requiredOnRead` is true only for `run` (item 3), and `ParsedMarker` takes a marker with only `kind` and `run` (item 8). `stage` on review and `for` on needs-ask are tested with their values (items 4 and 8).
- `config/source-map-empties.md`: a kind with no own fields has an empty array, not a missing one (item 4). An optional field may be left out on write (item 8).
- `config/string-kinds.md`: `isMarkerKind` is tested with an empty string, spaces at either end, a line break, other case and near names (item 2).

## Fails first

On the branch before the code (no `src/core/markers/kinds.ts`, no index line).

`npx vitest run test/core/markers`:

~~~
 FAIL  test/core/markers/kinds-types.test.ts [ test/core/markers/kinds-types.test.ts ]
Error: Cannot find module '../../../src/core/markers/kinds.js' imported from /home/user/HydraLoop.worktrees/hl-209-marker-kinds/test/core/markers/kinds-types.test.ts
 FAIL  test/core/markers/kinds.test.ts [ test/core/markers/kinds.test.ts ]
Error: Cannot find module '../../../src/core/markers/kinds.js' imported from /home/user/HydraLoop.worktrees/hl-209-marker-kinds/test/core/markers/kinds.test.ts

 Test Files  2 failed (2)
      Tests  no tests
~~~

`npm run typecheck` (54 errors, all in the two new files):

~~~
test/core/markers/kinds-types.test.ts(14,8): error TS2307: Cannot find module '../../../src/core/markers/kinds.js' or its corresponding type declarations.
test/core/markers/kinds-types.test.ts(121,5): error TS2578: Unused '@ts-expect-error' directive.
test/core/markers/kinds.test.ts(16,8): error TS2307: Cannot find module '../../../src/core/markers/kinds.js' or its corresponding type declarations.
test/core/markers/kinds.test.ts(497,17): error TS2339: Property 'MARKER_KINDS' does not exist on type 'typeof import(".../src/core/index", ...)'.
~~~

`npx vitest run` (all files): `Test Files  2 failed | 22 passed (24)`, `Tests  968 passed (968)`. The earlier tests still pass.

## Approved test files

Approved by run 20261129-0941-0357 (small depth: the code reviewer checks the test spec in section 13). The build must not change these files.

| File | git hash-object |
| --- | --- |
| `test/core/markers/kinds.test.ts` | `2bf5b7db2bd23d52f2db3be66043e5286b55de3b` |
| `test/core/markers/kinds-types.test.ts` | `bda037598606daa0b156442d8e171a6f7cbe8886` |

## Added in review round 1

`test/core/markers/kinds-guards.test.ts` is a new file, not an approved one. It covers two guards the round 1 reviewers asked for: `MARKER_TABLE` has no prototype, so `__proto__` and `toString` give undefined; and `markerFields` with a value that is not a kind throws `TypeError("not a marker kind")`, a fixed message, also for a BigInt, a symbol and a cyclic object. It failed on the code before the fix (prototype keys gave inherited values, BigInt and cyclic values threw their own errors, the message echoed the value). Evidence: `evidence/review-1-guards-test.txt`. The two approved files are unchanged.
