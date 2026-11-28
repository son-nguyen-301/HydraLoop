# Investigation: HL-101

Task HL-101 (issue #3), story 1.1 (#2), epic E01 (#1), Sprint 1. Run 20261128-1640-639a.

## What exists today

- The repo has no npm package at the root. There is no root `package.json`, `tsconfig.json`, `.gitignore`, `.nvmrc`, `src/` or `test/`.
- `planning/` is its own npm package (`planning/package.json`, name `hydraloop-planning`, with its own `package-lock.json`). Its check is `cd planning && npm ci && npm run check`. A root package does not change it: npm resolves `planning/` from its own `package.json`.
- `.github/workflows/planning-sync.yml` runs only on pushes to `planning/**` and on dispatch. `.github/workflows/hydraloop-sweep.yml` runs `node .github/hydraloop/sweep.mjs` with no install. Neither reads a root package.
- `hydraloop.yaml` setup runs `npm ci` at the root only when `package-lock.json` exists. After this task it will exist, so `npm ci` must work on a clean clone.
- Node in this session is v22.23.5, npm 10.9.9.

## What the issue asks

An npm package `hydraloop`: type module, license MIT, engines node >=20. Dev dependencies `typescript` and `@types/node`. `tsconfig.json` with strict, module NodeNext, target ES2022, outDir dist, rootDir src. One empty `index.ts` in each of `src/core`, `src/cli`, `src/mcp`, `src/adapters`. Scripts build, typecheck and clean. `.gitignore` for node_modules, dist and coverage. `.nvmrc` with 20. `package-lock.json` and `test/.gitkeep` committed.

Acceptance: `npm ci && npm run build` exits 0 and writes `dist/core/index.js`; `npm run typecheck` exits 0.

## Depth

small. The issue has the `size:small` label. It is one area (repo tooling), with no command, module or file format.

## Findings

- The newest `typescript` is 7.0.2. `typescript-eslint` 8.74.0 (needed by HL-103) has the peer range `typescript >=4.8.4 <6.1.0`. So this task pins `typescript` to `~6.0.3`, the newest line that HL-103 can lint with. This is a new choice, so it goes in `decisions.md` as a draft.
- TypeScript 6 no longer loads every `@types` package by default, so `tsconfig.json` sets `"types": ["node"]`.
- `npm init` adds a `test` script that always fails. Leave it out: `npm test` is "not added yet" until HL-102 adds Vitest.
- The `index.ts` files only hold `export {};`. That is no behaviour, so there is nothing to unit test, and Vitest does not exist until HL-102. Hard rule 4 lets a tooling task prove itself with command proofs.

## Open questions

None that block. `private: true` is not set: the issue does not ask for it, and publishing is a never-rule for runs anyway.
