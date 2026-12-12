# HL-2011 investigation

Issue #428: skip markers in quoted lines and code fences. Found in PR #427 (HL-212).

## What exists today

- `src/core/markers/index.ts`: `parseMarkers(text, options)` runs the `FRAME` regex (lines 39-42) over the whole body with `matchAll` and reads each match through `readFrame`. It does not look at lines, so a marker in a blockquote line or a fenced code block counts like any other.
- `src/core/markers/query.ts`: `latestMarker` and `lastApprovedStage` (HL-212, D-039) call `parseMarkers(good.body)` (line 134) for each comment by a trusted author. So a trusted comment that quotes a stranger's marker counts that marker.
- `parseMarkers` has no other caller in `src/`. `src/core/markers/legacy.ts` only names it in a comment.
- Debug lines today: `marker skipped: unknown kind <kind>`, `marker skipped: unknown old kind <prefix>:<kind>`, `marker skipped: <kind> fields do not parse`, `marker skipped: <kind> has no valid run`, plus the `marker field dropped` and `marker key ignored` lines.
- D-019 sets the frame and the skip rules. D-038 adds the old prefixes. D-039 sets trust in the queries and names trust as the guard.
- `test/fixtures/markers/runner-comments.txt` (old runner text, CRLF) has no fence and no `>` line.
- `test/core/markers/index-quoting.test.ts` exists and is about value quoting. The issue names a new file, `test/core/markers/index-quoted.test.ts`.

## Trial run

A trial version of the skip (quote lines and fences found line by line, then each frame checked by where its `<!--` sits) passed all 93 test files, 7767 tests. No old test breaks. The trial was reverted.

## What the issue asks

1. `parseMarkers` skips a marker on a line that starts with `>` (after spaces), and one inside a fenced code block (``` or ~~~). Each skip gives a debug line. A marker after the fence closes still parses.
2. `lastApprovedStage` on a trusted comment that quotes a stranger's marker gives `none`.
3. lint, typecheck, test and build pass.

The issue offers a second fix: never echo raw untrusted text in a bot comment. No core code writes comments yet, so there is nothing to change. This task takes fix 1 only.

## Depth

`size:small` label: small. One module (`src/core/markers/index.ts`), no new command or file format. It adds a skip rule to D-019, as a draft decision; it changes no rule D-019 states.

`src/core/markers/` is a guard path, so review gets a second, security-only reviewer.

## Open questions

- How close to CommonMark should the fence rule be? Pick: close enough for the real cases (0 to 3 spaces before the fence, closer of the same character and at least the same length, an unclosed fence runs to the end), and skip on the strict side. The spec names the edges.
- Indented code blocks, inline code spans, lazy blockquote lines and fences inside list items are out of scope. A stranger's marker there still parses. Trust (D-039) stays the main guard.
