# Plan: HL-209

Drafted by run 20261129-0633-9496 before the design was approved. Run 20261129-0941-0357 checked it against the approved design and spec.md (small depth: self-checked). The files exist or are new: `src/core/index.ts` exists; `src/core/markers/` and `test/core/markers/` are new.

## Files

| File | Change |
| --- | --- |
| `src/core/markers/kinds.ts` | New. Everything in `design.md`. |
| `src/core/index.ts` | Add `export * from "./markers/kinds.js";` after the env line. |
| `test/core/markers/kinds.test.ts` | New, by the tester. Items 1 to 7 and 9. |
| `test/core/markers/kinds-types.test.ts` | New, by the tester. Item 8 (type-level, checked by `npm run typecheck`, and run by vitest). |
| `.hydraloop/specs/HL-209/evidence/` | Proof output. |

## Steps

1. Tester writes `tests.md` and the test files. They fail first (the module does not exist).
2. Write `kinds.ts`: the kind list with `as const`, `isMarkerKind` with `includes` on a string check, the field helpers (one `field(...)` builder that freezes), `COMMON_MARKER_FIELDS`, the 14 rows with a doc comment each ("Written by ... Read by ..."), `MARKER_TABLE` built in `MARKER_KINDS` order and frozen, `markerFields` that returns a frozen joined list, made once per kind at load, then the types.
3. Add the barrel line.
4. Run the checks and the proofs. Save the evidence.

## Tests to add

See items 1 to 9 of `spec.md`. The test writes out the list of kinds and fields from the issue text.

## Risks

- `Record<never, never>` for kinds with no own fields: `Marker<"claim">` must still reject `round`. Excess property checks catch it in an object literal; the type test uses `@ts-expect-error` on a literal.
- `markerFields` must return the same frozen array on each call, so a caller cannot change it.
- Name clashes in the barrel: none of the new names exist in `src/core/` today (checked with grep).
