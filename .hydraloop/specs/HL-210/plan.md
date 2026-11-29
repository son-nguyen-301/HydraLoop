# Plan: HL-210

Run 20261129-0958-a566. Small depth: self-checked against `design.md` and `spec.md`.

## Files

| File | Change |
| --- | --- |
| `src/core/markers/index.ts` | New. `writeMarker`, `parseMarkers`, `encodeMarkerValue`, `splitMarkerFields`, `MarkerInput`, `ParseMarkersOptions`. |
| `src/core/index.ts` | One new line, `export * from "./markers/index.js";`, after the kinds line. |
| `test/core/markers/index.test.ts` | New, by the tester: the round trip and the text (items 1, 2). |
| `test/core/markers/*.test.ts` | New, by the tester, as `tests.md` names them: values, writer errors, quoting, the field parser, the frame, skips, never-throws, types, exports (items 3 to 11). |
| `.hydraloop/specs/HL-210/` | Stage files and evidence. |

`src/core/markers/kinds.ts` and every existing test file stay as they are.

## Steps

1. Value rules: one internal map from `MarkerFieldType` to `{ write(value): string | null, read(text): value | null }`, with the regexes and checks of design "Values". `write` gives null for a bad value; `read` gives null for bad text.
2. `encodeMarkerValue`, then the internal decoder inside `splitMarkerFields` (left to right scanner, design "Quoting and escaping"). Keys go into a `Map`.
3. `writeMarker`: the six checks of design "The writer" in order, then join `run`, `at` and the own fields from `markerFields(kind)`.
4. `parseMarkers`: read `options.debug` once in a try; one global frame regex; per frame the five steps of design "The parser"; build each result in `markerFields` order and freeze it. The whole body sits in a try, so nothing escapes.
5. The barrel line.
6. Run every check in `hydraloop.yaml` and the approved tests.

## Tests to add

The tester writes them from `spec.md` (items 1 to 11). They must fail before the build (the module does not exist).

## Risks

- The frame regex: a tempered token with a 1024 cap must stay linear enough on a 65,536-character body full of `<!--`. A test with a large body of broken starts guards it (spec item 7).
- `Date` checks: only after the strict pattern, so no Node version parses a loose shape differently (memory `config/intl-varies.md`, in spirit).
- Type-level tests run through `npm run typecheck` (D-006), not `npm test`.
