# Spec: HL-101

Depth small: self-checked, no stage reviewer (LOOP.md section 8).

## Goal

A root npm package `hydraloop` in TypeScript strict mode that builds to `dist/` as ES modules, so later tasks only add code.

## In scope

- `package.json`: name `hydraloop`, version `0.0.0`, type `module`, license `MIT`, engines `{ "node": ">=20" }`, scripts `build`, `typecheck`, `clean`. Dev dependencies `typescript ~6.0.3` and `@types/node ^20`.
- `package-lock.json`.
- `tsconfig.json`: strict, module and moduleResolution NodeNext, target ES2022, outDir `dist`, rootDir `src`, types `["node"]`, include `src`.
- `src/core/index.ts`, `src/cli/index.ts`, `src/mcp/index.ts`, `src/adapters/index.ts`, each `export {};`.
- `test/.gitkeep`, `.gitignore` (node_modules, dist, coverage), `.nvmrc` (20).

## Out of scope

- Vitest and a `test` script (HL-102). ESLint and Prettier and a `lint` script (HL-103). CI (HL-104). The `bin` entry (HL-105). README (HL-108).

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | command | On a clean checkout, `npm ci && npm run build` exits 0 and writes `dist/core/index.js`. |
| 2 | command | `npm run typecheck` exits 0. |
| 3 | command | `node -p` on `package.json` prints name `hydraloop`, type `module`, license `MIT`, engines node `>=20`, and the scripts `build` = `tsc -p .`, `typecheck` = `tsc --noEmit`, and `clean`. |
| 4 | command | `npm run clean` exits 0 and removes `dist/`. |
| 5 | command | `git ls-files` lists all ten files from the issue, and `git check-ignore` ignores `node_modules`, `dist` and `coverage`. |
| 6 | command | `node dist/core/index.js` (and the other three) exits 0, so the output is valid ES module code. |
| 7 | command | `cd planning && npm ci && npm run check` still exits 0. |
| 8 | command | `node` reads `tsconfig.json` and `package.json` and finds: `compilerOptions.strict` true, `module` and `moduleResolution` `NodeNext`, `target` `ES2022`, `outDir` `dist`, `rootDir` `src`, `types` includes `node`; version `0.0.0`; devDependencies `typescript` `~6.0.3` and `@types/node` starting `^20`; no `test` script; and `.nvmrc` holds `20`. |
