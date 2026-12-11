# Plan: HL-213 Define the built-in never-rules as data and text

## Files

- `src/core/one-line.ts` (new): `oneLine(text: string): string`. Moves `LINE_BREAKS`, `isControl` and `blankControls` out of `src/core/log.ts`. Split on runs of line breaks, blank each control character but a tab, trim each part, drop empty parts, join with one space.
- `src/core/log.ts`: `formatLogLine` calls `oneLine(messageText(message))`. Same output.
- `src/core/never/builtin.ts` (new): the IDs, the type, the frozen rules, `neverRulesText`.
- `src/core/index.ts`: `export * from './never/builtin.js'`.
- `docs/architecture.md`: one bullet in "Today the core has"; the planned line says "the never-rules checker" stays planned.
- `test/core/never/builtin.test.ts` (new, by the tester).
- `.hydraloop/specs/HL-213/`: stage files, `decisions.md`, `evidence/`.

## Steps

1. Tester writes `tests.md` and `test/core/never/builtin.test.ts` from the spec. They fail (no module).
2. Add `src/core/one-line.ts` and switch `log.ts` to it. Run the logger tests.
3. Add `src/core/never/builtin.ts`: `Object.freeze` each rule and the list. `neverRulesText` reads `config.never` only when `config` is a non-null object and `never` is an array; it loops by index, skips non-strings, folds each with `oneLine`, and tracks seen texts in a `Set` seeded with the built-in texts.
4. Export from `src/core/index.ts`. Add the architecture bullet.
5. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, planning check.

## Tests to add

`test/core/never/builtin.test.ts`, covering spec items 1 to 9. Item 10 is the existing logger tests.

## Risks

- Moving the fold could change a log line. The logger tests (D-041) pin it.
- Real U+2028 and U+2029 in a file break the parse (memory `tooling/escape-line-separators.md`). Scan the new files for them.
