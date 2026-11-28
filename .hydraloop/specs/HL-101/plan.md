# Plan: HL-101

Depth small: self-checked, no stage reviewer.

## Files

New: `package.json`, `package-lock.json`, `tsconfig.json`, `src/core/index.ts`, `src/cli/index.ts`, `src/mcp/index.ts`, `src/adapters/index.ts`, `test/.gitkeep`, `.gitignore`, `.nvmrc`.

## Steps

1. `npm init -y`, then set name, version `0.0.0`, type, license, engines, description, and the scripts. Drop the default failing `test` script.
2. `npm install --save-dev typescript@~6.0.3 @types/node@^20`, then set the ranges in `package.json` to `~6.0.3` and `^20.19.43` by hand (npm writes `^` by default).
3. Write `tsconfig.json` (strict, NodeNext, ES2022, outDir dist, rootDir src, types node, declaration and source maps, skipLibCheck, include src).
4. Add the four `index.ts` files with `export {};` and a one-line comment that says what the folder is for.
5. Add `.gitignore`, `.nvmrc`, `test/.gitkeep`.
6. Run the proofs from `spec.md`, save evidence, commit, push.

`clean` uses `node -e` with `fs.rmSync`, so it works on every OS with no extra package.

## Tests to add

None. The task has no behaviour in `src/` and Vitest comes in HL-102. Every acceptance item is a command proof.

## Risks

- TypeScript 6 changed defaults (for example `types`). Set them in `tsconfig.json` so the build does not depend on defaults.
- A root `npm ci` must not touch `planning/`. Item 7 checks it.
