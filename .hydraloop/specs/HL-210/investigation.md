# Investigation: HL-210

Run 20261129-0958-a566. Issue #32, story #30 (2.4), epic #19 (E2), Sprint 1.

## What exists today

- `src/core/markers/kinds.ts` (HL-209, D-018): `MARKER_KINDS` (14 kinds), `isMarkerKind`, `MarkerFieldType` (run, time, count, choice, login, decisions), `MarkerField` with `required` (write rule) and `requiredOnRead` (true only for `run`), `COMMON_MARKER_FIELDS` (run, at), `MARKER_TABLE` (null prototype), `markerFields`, `MarkerFieldValues`, `Marker<K>` (what the core writes) and `ParsedMarker<K>` (what a read gives: only `kind` and `run` are sure, `legacy?: true` for HL-211). The file says: "Writing and parsing the text is HL-210's."
- `.hydraloop/specs/HL-209/design.md`, "Write rule and read rule": a read marker with no `run` is not a marker and HL-210 drops it. Every other field is left out when missing. No fill-in happens in the parser.
- `src/core/index.ts`: the one barrel. It has `export * from "./markers/kinds.js"`.
- `src/core/config/kinds.ts:30`: the GitHub login rule, `^[A-Za-z0-9][A-Za-z0-9-]{0,38}$`, as a zod schema.
- `src/core/config/index.ts:18`: the house shape for a log hook, an option `log?: (line: string) => void`.
- No logger yet: HL-107 (Logger with a run ID) is open.
- `.hydraloop/LOOP.md` section 0: today's markers are `<!-- hydraloop:<name> run=<RUN> -->`, one line, and carry only `run=`. LOOP.md also writes `stop` (with `reason=`) and `note`, which are not core kinds (D-018).
- Epics that name marker text: E05 line 272 `<!-- hydraloop:claim run=<id> at=<time> -->`; E06 line 325 `<!-- hydraloop:review stage=<stage> round=<n> run=... -->` (fields in another order than the table); E07 `live item= pr=`; E08 `learned run= entry=<path>` and `memory-only`. The later kinds are skipped as unknown until their tasks add them.
- Story 2.4's example run ID is `20261130-ab12`, which is not the LOOP.md format `20261129-0958-a566`.

## What the issue asks

1. `src/core/markers/index.ts` with `writeMarker(kind, fields)` and `parseMarkers(text)`.
2. `writeMarker` returns `<!-- hydraloop:<kind> key=value ... -->` with values escaped. Values with spaces are quoted.
3. `parseMarkers` finds every marker in a comment body and returns typed objects.
4. One regex for the marker frame and a small key=value parser for the fields.
5. Unknown kinds are skipped with a debug log, not a failure.
6. Proof: `test/core/markers/index.test.ts` round-trips every kind and checks text around the marker.
7. Story 2.4 also asks: a comment with no marker, or a broken one, parses to nothing and never throws.

## Depth

small, from the `size:small` label. One area (`src/core/markers/`), no new command, no decision change. It sets the marker text format and a new API that HL-211, HL-212 and E4 to E8 build on, so this run writes a short design and has it reviewed (LOOP.md section 1, phase 7: "when data or an API changes"), as HL-209 did. Spec and plan are short and self-checked (section 8).

## Open questions

None that stop the task. Choices made in `design.md`:

- **Value checks.** HL-209 named each field type in words. This task gives each one an exact rule, the same for write and read, so a written marker always parses back.
- **Run ID rule.** Loose (1 to 64 letters, digits, `.`, `_`, `-`, starting with a letter or digit), so the LOOP.md format and the story's `20261130-ab12` both pass.
- **A bad field value on read.** The field is left out, the marker stays, as long as `run` is good. Dropping the whole marker would hide a claim from the lock check.
- **Quoting.** Every core field value is a plain token, so the writer quotes nothing today. The value encoder still quotes and escapes any other text, and the parser reads quoted values, for later kinds (`reason=`, `entry=<path>`) and for hand-written markers.
- **The debug log.** An option `debug?: (line: string) => void`, default off, until HL-107 adds the logger.
- **Markers inside code.** The parser reads the raw body, so a marker quoted in a code span still counts. Trust is HL-212's (only the bot and the owner count). Not handled here.
