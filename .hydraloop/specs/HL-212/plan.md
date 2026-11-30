# Plan: HL-212

Run 20261130-0905-3af3. Self-checked (depth small).

## Files

| File | Change |
| --- | --- |
| `src/core/markers/query.ts` | New. The types, `APPROVED_STAGES`, `latestMarker`, `lastApprovedStage`. |
| `src/core/markers/index.ts` | Rename the private `isTime` to the export `isMarkerTime`, same body; its callers use the new name. Top comment names `query.ts` for the latest marker. |
| `src/core/index.ts` | Add `export * from './markers/query.js'`. |
| `test/core/markers/query.test.ts` | New, by the tester. Items 1 to 6. |
| `.hydraloop/specs/HL-212/` | Stage files, `tests.md`, `evidence/`. |

## Steps

1. Tester writes `tests.md` and `test/core/markers/query.test.ts`; they fail on the code as it is (no `query.ts`).
2. Export `isMarkerTime` from `index.ts`.
3. Write `query.ts`:
   - `trustedSet(options)`: read `options.trustedAuthors` in a try; keep non-blank strings, lower-cased, in a `Set`. Bad options give an empty set.
   - `readComment(value)`: in a try, read `author`, `created_at` and `body` once each; check them; give `{ author, time: Date.parse(created_at), createdAt, body }` or null.
   - `scan(comments, kinds, trusted)`: walk the list in order; skip bad or untrusted comments; `parseMarkers(body)`; keep each marker whose kind is in `kinds`; replace the best when `time >= best.time` (so a later comment and a later marker in text win a tie). Give the best marker and its comment.
   - `found(marker, comment, createdAt)`: fill `at` when missing, keys `kind`, `run`, `at`, then the rest in order; freeze; `atFromComment`.
   - `latestMarker`: check `Array.isArray(comments)`, `isMarkerKind(kind)`, a non-empty trusted set; else null. Wrap in try; never throw.
   - `lastApprovedStage`: `scan` with the five kinds; the kind or `none`.
4. Add the barrel line.
5. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`.

## Tests to add

`test/core/markers/query.test.ts`, one `describe` per acceptance item 1 to 6. Inputs are comment objects built in the test with marker text from `writeMarker` and literal `hk-loop:` text. No GitHub call.

## Risks

- `Date.parse` of a strict UTC time is exact in milliseconds; `isMarkerTime` runs first, so no bad date reaches it.
- A huge body is `parseMarkers`'s cost, as today.
