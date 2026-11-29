# Spec: HL-209

Drafted by run 20261129-0633-9496 before the design was approved. Run 20261129-0941-0357 checked it against the approved design (small depth: self-checked, LOOP.md section 8). Every name, field and rule matches design.md.

## Goal

One typed table of every marker kind the design names, the fields each kind carries, and the steps that write and read it. HL-210 to HL-212 build on it.

## In scope

- `src/core/markers/kinds.ts`, as `design.md` says: `MARKER_KINDS`, `MarkerKind`, `isMarkerKind`, `MarkerFieldType`, `MarkerField`, `COMMON_MARKER_FIELDS`, `MarkerKindInfo`, `MARKER_TABLE`, `markerFields`, `MarkerFieldValues`, `Marker`, `ParsedMarker`.
- A doc comment on each kind's row that says which step writes it and which steps read it.
- One `export * from "./markers/kinds.js"` line in `src/core/index.ts`.
- Acceptance tests in `test/core/markers/`.

## Out of scope

- Writing, parsing, quoting or checking marker text and values (HL-210).
- The old `runner:` markers and the `legacy` value (HL-211). This task only gives the type room for it.
- Finding the latest marker and filling `at` from the comment time (HL-212).
- The `stop` and `note` kinds of LOOP.md.
- Any CLI command, GitHub call or file read.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/markers/kinds.test.ts`: `MARKER_KINDS` holds exactly the 14 kinds named in the issue (claim, investigated, design-approved, spec-approved, plan-approved, tests-approved, built, proved, review, fixed, needs-ask, parked, landed, verify-failed), each once, in the design's fixed order, and no other. The expected list is written out in the test, not read from the code. |
| 2 | test | `isMarkerKind` gives true for each of the 14 kinds and false for `stop`, `note`, `Claim`, ` claim`, `claim `, `""`, `toString`, `__proto__`, `constructor`, a number, null, undefined, an object and an array. |
| 3 | test | Every kind's `markerFields(kind)` starts with `run` (type run) then `at` (type time), both `required: true`; `run` is the only field with `requiredOnRead: true`. `COMMON_MARKER_FIELDS` is exactly run then at. |
| 4 | test | The own fields of each kind match the issue: review has `round` (count) and `stage` (choice, values exactly `design`, `spec`, `plan`, `tests`, optional); fixed has `round` (count); needs-ask has `who` (choice, values exactly `owner`, `approver`) and `for` (choice, values exactly `question`, `merge`, optional); parked has `approver` (login); landed has `pr` (count) and `decisions` (decisions, optional). Only `decisions`, `stage` and `for` have `required: false`. The other nine kinds (claim, investigated, the four approved kinds, built, proved, verify-failed) have an empty own-field list. |
| 5 | test | Field rules: `values` is there and non-empty only on choice fields; no field name repeats in a kind; no own field is named run, at, kind or legacy; every field has a non-empty `what`. |
| 6 | test | Each `MARKER_TABLE` row: its key equals its `kind`; the row keys are `MARKER_KINDS` in the same order; `writer` is a non-empty one-line string; `readers` holds one or more non-empty one-line strings. |
| 7 | test | `MARKER_KINDS`, `COMMON_MARKER_FIELDS`, `MARKER_TABLE`, every row, every field list, every field and every `values` list are frozen; a write throws in strict mode and changes nothing. |
| 8 | test | Types (checked by `npm run typecheck`): `keyof MarkerFieldValues` is `MarkerKind`; a test-side table typed from the required and optional keys of `MarkerFieldValues[K]` (design "The types") matches `MARKER_TABLE` at runtime; a `Marker<K>` missing a required field does not compile, while the same object as `ParsedMarker<K>` does; `Marker<"claim">` has no `round`; `ParsedMarker` accepts `legacy: true`. |
| 9 | test | `src/core/index.ts` re-exports `MARKER_KINDS`, `MARKER_TABLE`, `COMMON_MARKER_FIELDS`, `isMarkerKind` and `markerFields` (the same objects). |
| 10 | command | `npm run build`, then a node script counts the doc comments on the rows of `MARKER_TABLE` in `src/core/markers/kinds.ts`: 14, each holding "Written by" and "Read by". |
| 11 | command | `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` pass. `npm run lint` is not added yet (HL-103). |
