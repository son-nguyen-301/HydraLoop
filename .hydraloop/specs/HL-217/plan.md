# Plan: HL-217

## Files

- `src/core/ids.ts` (new): `formatTaskId`, `parseTaskId`, `taskTitle`, and private helpers `isPrefix`, `isNumber`, `digitsOf`, `readDigits`.
- `src/core/index.ts`: `export * from './ids.js'`, after `./run-id.js`.
- `docs/architecture.md`: a core list line for `src/core/ids.ts` after `run-id.ts`; the "Planned" line says "branch names, spec paths and the next free task ID (E2)".
- `test/core/ids.test.ts` (new, by the tester): items 1 to 7.
- `.hydraloop/specs/HL-217/`: spec, plan, tests, decisions, evidence.

## Steps

1. The tester writes `tests.md` and `test/core/ids.test.ts` from the spec. They fail (no `ids.ts`).
2. Write `ids.ts`:
   - `isPrefix(x)`: `typeof x === 'string' && /^[A-Z]{2,5}$/.test(x)` (anchored, fixed length, no backtracking).
   - `digitsOf(n)`: `String(n).padStart(3, '0')`.
   - `readDigits(text, start)`: the index after the run of ASCII digits from `start`, by a char-code loop.
   - `parseTaskId`: check the args; `s = title.trimStart()`; a `[` at 0 sets the bracket form; check `s.startsWith(prefix + '-', at)`; read the digit run; it must be 1 or more digits, its `Number` a safe integer of 1 or more, and `digitsOf(value) === run`; then the tail: bracket form needs `]`; else `:`, or one or more white space then `-`; then the next character must be white space or the end. White space is tested by `c.trim() === ''` on one character.
   - `isTaskId(id)`: a string; the prefix is the run of `A-Z` before the first `-` (2 to 5 letters); the rest is a digit run that is the digits of a number and runs to the end.
   - `taskTitle`: check `id`, then trim the title and check it is not empty and holds no control character (a char-code loop); return `${id} - ${t}`.
   - The four fixed messages as constants.
3. Add the barrel line.
4. Update `docs/architecture.md`.
5. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, planning check. Commit and push after each step.
6. Run the proofs and save the evidence.

## Tests to add

`test/core/ids.test.ts`: items 1 to 7. The test imports from `src/core/ids.ts` and from `src/core/index.ts`.

## Risks

- `trimStart` and a one-character `trim` must agree on white space; both use the same set, and item 3 tests tab, line feed and U+00A0.
- A digit run of a million characters: `Number()` on it is linear and gives `Infinity`, which is not a safe integer.
