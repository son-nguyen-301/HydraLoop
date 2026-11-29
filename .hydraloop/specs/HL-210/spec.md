# Spec: HL-210

Run 20261129-0958-a566. Small depth: self-checked against the approved design (LOOP.md section 8).

## Goal

Write a marker as text and parse every marker in a comment body back into typed objects, on the HL-209 table (D-018), as `design.md` says.

## In scope

- `src/core/markers/index.ts`: `writeMarker`, `parseMarkers`, `encodeMarkerValue`, `splitMarkerFields`, `MarkerInput`, `ParseMarkersOptions`.
- One `export * from "./markers/index.js"` line in `src/core/index.ts`.
- Acceptance tests in `test/core/markers/`.

## Out of scope

- The old `runner:` prefix and `legacy` (HL-211).
- Picking the latest marker, trusted authors, filling `at` from the comment time (HL-212).
- New kinds (`stop`, `note`, `live`, `learned` and the rest) and any change to `kinds.ts`.
- Skipping markers inside code spans or fences.
- Any CLI command, GitHub call, file read or clock read.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | Round trip (the issue's proof): for each of the 14 kinds, a marker with every field and one with only the required fields, `parseMarkers(writeMarker(k, f))` gives exactly `[{ kind: k, ...f }]` (the inputs leave out an optional field rather than set it to `undefined`; one more case sets it to `undefined` and checks the key is absent). The same holds with text before and after the marker, on the same line and on other lines, and with other HTML comments around it. |
| 2 | test | Text: `writeMarker` gives the exact one-line string of design "The text" (run, at, then own fields in table order, one space apart, optional fields left out when missing or `undefined`). |
| 3 | test | Value rules (design "Values"), on write and on read, for each type: good values pass; bad values throw on write and are dropped on read. At least: run (empty, 65 characters, a leading `-`, a space, the LOOP and story formats pass); time (no `Z`, an offset, `2026-02-30T00:00:00Z`, hour 24, second 60, milliseconds pass); count (0, -1, 1.5, `"3"` on write, `01` on read, above `MAX_SAFE_INTEGER`); choice (wrong case, an unknown value); login (40 characters, a leading `-`, `_`); decisions (an empty array, `D-1`, a repeat, an empty item on read). |
| 4 | test | `writeMarker` errors (design "The writer"): not a kind, fields not a plain object (null, an array, a string, a class instance; a frozen object and a null-prototype object are taken), an unknown field, a fields part of 1025 characters (`TypeError("<kind> marker is too long")`; 1024 is written and parses back), `legacy`, a `kind` key that does not match (and one that does, which works), a required field missing or `undefined`. Each is a `TypeError` with the exact fixed message, and no message holds the bad value. |
| 5 | test | Quoting: `encodeMarkerValue` gives a plain token as is and quotes everything else with the escapes of design "Quoting and escaping", the empty string as `""`; a non-string throws `TypeError("marker value must be text")`. For a list of hard strings (empty, spaces, `"`, `\`, `<!--`, `-->`, `--!>`, line breaks, tab, U+0000, U+007F, U+2028, emoji, non-Latin text), `splitMarkerFields("v=" + encodeMarkerValue(s)).get("v")` is `s`, and no encoded value holds `<` or `>`. A marker built with such a value in the fields part (through `encodeMarkerValue`, under a test-only key, after a valid `run`) still parses through `parseMarkers`, with the marker found. |
| 6 | test | `splitMarkerFields`: parses bare, empty and quoted values and any whitespace between items; gives null for each case of design "Quoting and escaping" (no `=`, bad key, unclosed quote, unknown escape, short `\u`, text after a closing quote, a `"` inside a bare value, a repeated key); spaces inside quotes are kept; `\u` takes upper and lower case hex. |
| 7 | test | `parseMarkers` frame rules: several markers in text order; fields in any order; a marker with no `-->` does not hide the next good one; a fields part over 1024 characters is not a marker; `HydraLoop:` and `runner:` are not matched; `<!--hydraloop:claim run=x-->` with no spaces parses. |
| 8 | test | `parseMarkers` skips and drops (design "The parser" steps 1 to 5), with the exact debug line for each: an unknown kind (`stop`, `note`), fields that do not parse, a missing or bad `run`, a bad other field (marker kept, field left out), an unknown key (`legacy`, `kind`, `constructor`, `reason`: ignored, never set); a `__proto__` key breaks the key rule, so the fields do not parse and the marker is skipped. With no `debug` option nothing is logged and nothing throws. |
| 9 | test | `parseMarkers` never throws: a non-string input, an empty body, a body of only broken markers, a `debug` hook that throws (the parse goes on and gives the good markers), `options` that is not an object, a `debug` that is not a function, a `debug` getter that throws. Own fields of each result come in `MARKER_TABLE` order whatever the text order. Each result marker and its `decisions` array are frozen. |
| 10 | test | Types (checked by `npm run typecheck`): `writeMarker("review", ...)` without `round` does not compile; `parseMarkers` returns `ParsedMarker[]`; `MarkerInput<"claim">` has no `round`. |
| 11 | test | `src/core/index.ts` re-exports `writeMarker`, `parseMarkers`, `encodeMarkerValue` and `splitMarkerFields` (the same functions). |
| 12 | command | `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` pass. `npm run lint` is not added yet (HL-103). |
