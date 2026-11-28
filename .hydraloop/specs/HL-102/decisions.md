# Draft decisions: HL-102

- Pin `vitest` and `@vitest/coverage-v8` to `~4.1.12` (4.1.x). Why: Vitest 5 needs Node 22.12 or newer and `@types/node` 22, and this package supports Node 20. Vitest 4.1 runs on Node 20, but its Vite 8 needs Node 20.19 or newer, so tests need Node 20.19 or newer. The built package keeps `engines.node` `>=20`: Vitest is a dev dependency only. Move to Vitest 5 when the package drops Node 20.
- `npm run typecheck` uses `tsconfig.test.json`, which covers `src/`, `test/` and `vitest.config.ts` with `noEmit`. `npm run build` keeps `tsconfig.json`, which covers only `src/`. Why: tests get type-checked, and `dist/` never holds test code.
