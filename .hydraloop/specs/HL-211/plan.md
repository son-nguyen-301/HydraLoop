# Plan: HL-211

Run 20261130-0838-9708. Self-checked (small depth).

## Files

- New `src/core/markers/legacy.ts`: `LEGACY_PREFIXES` (frozen `['hk-loop', 'runner']`), `LEGACY_RUN` (`'legacy'`), `LEGACY_KINDS` (frozen list of frozen `[old, new]` pairs), `legacyKind(value: unknown): MarkerKind | null` (a lookup on an `Object.create(null)` table, guarded by `typeof value === 'string'`), `isLegacyPrefix(value: unknown): boolean`.
- `src/core/markers/index.ts`: `FRAME` takes the prefix as group 1. `parseMarkers` passes the prefix to `readFrame`. `readFrame` maps an old kind through `legacyKind`, uses `LEGACY_RUN` when an old marker has no valid `run`, and sets `legacy: true` last. Update the header comment and doc comments.
- `src/core/index.ts`: one `export * from './markers/legacy.js'` line.
- New `test/fixtures/markers/runner-comments.txt`: Son's three comments, as pasted, split by a line of `=====`.
- New `test/core/markers/legacy.test.ts` (tester): items 1 to 5.
- `.hydraloop/specs/HL-211/`: spec, plan, tests, decisions, evidence.

## Steps

1. Tester writes the fixture and the tests; they fail (no `legacy.ts`).
2. Add `legacy.ts`, then change the frame and `readFrame`.
3. Run format, lint, typecheck, test, build, planning check.
4. Prove each item and save the evidence.

## Tests to add

`test/core/markers/legacy.test.ts` as above. The old tests in `test/core/markers/` must keep passing. Only the two `runner:` lines of `index-frame.test.ts` that the spec names change, to `oldbot:`.

## Risks

- The frame change could change how `hydraloop:` frames parse. The existing frame tests guard it.
- A text `hk-loop:claim` from anyone counts as a claim. The same holds for `hydraloop:claim`; trust is the lock's job (E05).
