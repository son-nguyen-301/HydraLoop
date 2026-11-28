# Investigation: HL-102

Task HL-102 (issue #4), story 1.1 (#2), epic E01 (#1), Sprint 1. Run 20261128-1653-68eb.

## What exists today

- `package.json`: ES module package, `engines.node` `>=20`. Scripts `build` (`tsc -p .`), `typecheck` (`tsc --noEmit`) and `clean`. Dev dependencies `typescript ~6.0.3` (D-004) and `@types/node ^20.19.43`. No `test` script.
- `tsconfig.json`: strict, `NodeNext`, `ES2022`, `rootDir: src`, `outDir: dist`, `include: ["src"]`. So `npm run typecheck` does not see `test/` or a root config file.
- `src/core/index.ts`: `export {};` with one comment. The other three entry files are the same.
- `test/.gitkeep`: an empty test folder.
- `.gitignore` already ignores `coverage/`.
- `.nvmrc` is `20`.
- No CI yet (HL-104 adds it).

## What the issue asks

1. Add `vitest` and `@vitest/coverage-v8` as dev dependencies.
2. Write `vitest.config.ts` that finds `test/**/*.test.ts`.
3. Add scripts `test` (`vitest run`) and `test:watch` (`vitest`).
4. Add `test/sample.test.ts` that imports from `src/core` and passes.

Acceptance: `npm test` exits 0 and prints 1 passed; `npx vitest run --coverage` writes `coverage/index.html`.

Note from the HL-101 run on issue #4: make the typecheck cover the tests too, without putting `test/` in `dist/`.

## Findings

- The latest Vitest is 5.1.2. Its `engines.node` is `^22.12.0 || ^24.0.0 || >=26.0.0` and it wants `@types/node ^22`. That breaks hard rule 6 (Node 20 or newer) and `engines.node >=20`.
- Vitest 4.1.12 (dist-tag `V4`) has `engines.node` `^20.0.0 || ^22.0.0 || >=24.0.0` and accepts `@types/node ^20`. `@vitest/coverage-v8` 4.1.12 needs `vitest` 4.1.12. Vite (a Vitest dependency) supports Node `^20.19.0`.
- Pick: pin both to `~4.1.12`. This is a new choice, so it goes in `decisions.md` as a draft.
- Typecheck: add `tsconfig.test.json` that extends `tsconfig.json`, sets `rootDir: "."` and `noEmit`, and includes `src`, `test` and `vitest.config.ts`. Change `typecheck` to `tsc -p tsconfig.test.json`. `build` keeps `tsc -p .`, so `dist/` gets only `src/`.

## Depth

small. The issue has the `size:small` label. One area (test tooling), no new module in `src/`, no change to a decision in force.

## Open questions

None. The Vitest pin is a new draft decision, not a change to one in force.
