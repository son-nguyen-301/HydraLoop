# Spec: HL-102

## Goal

Every later task can add tests the same way: a `*.test.ts` file under `test/`, run by `npm test`, with a coverage report on demand.

## In scope

- `vitest` and `@vitest/coverage-v8` as dev dependencies, pinned to `~4.1.12` (Node 20 support).
- `vitest.config.ts` that finds `test/**/*.test.ts` and sets up v8 coverage of `src/`.
- Scripts `test` (`vitest run`) and `test:watch` (`vitest`).
- `test/sample.test.ts` that imports from `src/core` and passes.
- `tsconfig.test.json` so `npm run typecheck` checks `src/`, `test/` and `vitest.config.ts`. The build still emits only `src/`.

## Out of scope

- ESLint and Prettier (HL-103), CI (HL-104), the fake GitHub for tests (a later task).
- A coverage threshold.
- Any product code in `src/`.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | command | After `npm ci`, `npm test` exits 0 and its output says 1 test passed (`Tests  1 passed (1)`). |
| 2 | command | After `rm -rf coverage`, `npx vitest run --coverage` exits 0 and writes `coverage/index.html`. |
| 3 | command | `package.json` has `scripts.test` = `vitest run`, `scripts.test:watch` = `vitest`, and dev dependencies `vitest` and `@vitest/coverage-v8`, both `~4.1.12`. `package-lock.json` resolves both to 4.1.x. |
| 4 | command | `test/sample.test.ts` imports from `src/core`. Proof: break `src/core/index.ts` (make it throw on import) in a scratch copy and `npm test` fails; restore it and it passes. |
| 5 | command | `npm run typecheck` exits 0, and it checks test files: a type error added to a scratch file `test/typecheck-probe.test.ts` makes it exit non-zero. The probe file is removed after. |
| 6 | command | `npm run build` exits 0 and `dist/` holds no `test/` folder and no `vitest.config.*` file. `node dist/core/index.js` still exits 0. |
| 7 | command | `cd planning && npm ci && npm run check` exits 0 (the planning check still passes). |
