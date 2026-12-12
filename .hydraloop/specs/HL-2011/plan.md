# HL-2011 plan

## Files

- `src/core/markers/index.ts`: change. Add the line walk and the skip in `parseMarkers`. Update the file head comment and the `parseMarkers` doc comment.
- `test/core/markers/index-quoted.test.ts`: new (tester). Items 1 to 4 and 6.
- `test/core/markers/query-quoted.test.ts`: new (tester). Item 5.
- `.hydraloop/specs/HL-2011/`: investigation, rules pack, spec, plan, tests, decisions, evidence.
- `.hydraloop/DECISIONS.md`: one row at Land, from `decisions.md`.

## Steps

1. Add, near `FRAME`, three regexes: `LINE_END = /\r\n|\r|\n/g`, `QUOTE_LINE = /^[ \t]*>/` and `FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/`.
2. Add a private function `lineKinds(text)` that walks the lines once and gives, in order, each line's start offset and its kind: `fence`, `quote` or `plain`. It keeps the open fence's character and length. The closer test needs no regex built from text: check the first non-space characters by hand (at most 3 spaces, a run of the fence character at least the opener's length, then only spaces or tabs).
3. In `parseMarkers`, before the `matchAll` loop, get the line list. Keep an index into it. For each frame match, move the index forward while the next line starts at or before `match.index`. `matchAll` gives matches in text order, so the index only goes forward: linear in total. If that line is `fence` or `quote`, log the skip line and go on; else call `readFrame` as now.
4. Keep it inside the existing `try`, so `parseMarkers` still never throws.
5. Run `npm run format` and `npm run lint` before each commit (memory `tooling/format-and-lint-before-commit.md`). Scan for real U+2028 and U+2029 after writes (memory `tooling/escape-line-separators.md`).

## Tests to add

By the tester, from `spec.md`: `test/core/markers/index-quoted.test.ts` and `test/core/markers/query-quoted.test.ts`. Marker text comes from `writeMarker` or literal text; no GitHub call. The trial run in investigation broke no old test, so no old test changes.

## Risks

- A run's own comment with an unclosed fence before its marker loses that marker. The LOOP and the core write the marker after any fence, or at the end of a line of plain text. Called out in the decision.
- Out-of-scope Markdown (indented code, code spans, lazy quote lines, list items) still parses. Trust (D-039) stays the guard.
- Speed: a regex built from text, or a search per match, could go quadratic (memory `never/remember-a-failed-scan.md`). Item 6 tests it.
