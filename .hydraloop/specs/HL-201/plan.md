# Plan: HL-201

## Files

- `package.json`, `package-lock.json`: add `zod ~4.6.7` and `yaml ~2.9.1` to `dependencies`. Use `npx -y npm@11 install` (memory `npm/lockfile-npm11.md`).
- `src/core/config/schema.ts` (new): the schemas, types and value lists from `design.md`.
- `src/core/index.ts`: add `export * from "./config/schema.js";`.
- `test/fixtures/config/homereel.yaml` (new, written by the tester): a Homereel-shaped file with every block from story 2.1. A comment at the top says it is rebuilt from the planning files because the design doc could not be read. HL-202 reuses it and edits it; it does not make a second one. The PR text says so.
- `test/core/config/schema.test.ts` (new, written by the tester): the acceptance tests.
- `.hydraloop/specs/HL-201/decisions.md`: the draft decisions.

## Steps

1. Tester writes the fixture and the tests (they fail: no `schema.ts`, no zod).
2. Add zod and yaml with npm 11. Check the lockfile diff adds only zod and yaml. Run a plain `npm ci`.
3. Write the value lists and the line, command, duration and model kinds.
4. Write the sub-schemas as loose objects (unknown keys kept), and `BLOCK_KEYS` from their shapes.
5. Write `repoConfigSchema` as a loose object. Blocks with defaults use `.prefault({})`. Export `REPO_CONFIG_KEYS` from its shape, and the two types.
6. Re-export from `src/core/index.ts`.
7. Run the checks and the proofs.

## Tests to add

`test/core/config/schema.test.ts`, one `describe` per acceptance item 1 to 9 (with 6b). The tester takes the cases from the spec table as written. Item 9 uses vitest's `expectTypeOf`, which `npm run typecheck` checks. Tests read the fixture and `hydraloop.yaml` from disk and parse them with `yaml`. No network.

## Risks

- zod 4 and TypeScript 6.0: zod 4 asks for TypeScript 5.5 or newer. `npm run typecheck` shows it.
- The real Homereel example may differ (see `design.md`, Risk). Live item 12 covers it.
- `.default()` on a block in zod 4 skips inner defaults. The plan uses `.prefault({})`; item 1 tests it.
