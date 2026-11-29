# Spec: HL-103 Add ESLint and Prettier

## Goal

A tool checks code style, not the reviewer. `npm run lint` runs ESLint with the typescript-eslint type-checked rules on `src/` and `test/`, and Prettier holds the format: single quotes, no semicolons, width 100.

## In scope

- Dev dependencies, pinned with `~`: `eslint` 10.x, `@eslint/js` 10.x, `typescript-eslint` 8.x, `prettier` 3.x, `eslint-config-prettier` 10.x. The lockfile changes with npm 11.
- `eslint.config.js`: flat config. `@eslint/js` recommended, typescript-eslint `recommendedTypeChecked` typed through `tsconfig.test.json`, type-checked rules off for `.js`, `.mjs` and `.cjs` files, `eslint-config-prettier` last.
- `.prettierrc`: `singleQuote: true`, `semi: false`, `printWidth: 100`.
- `.prettierignore`: skips Son's files and owner paths, run records, Markdown, fixtures, and tool output.
- Scripts: `lint` = `eslint .`, `format` = `prettier --write .`.
- Reformat every file Prettier checks, and fix every lint error, without changing what the code does.

## Out of scope

- The CI workflow (HL-104).
- New lint rules beyond the recommended type-checked set.
- Formatting Markdown, `planning/`, `.hydraloop/`, `.github/`, `hydraloop.yaml` and `test/fixtures/`.

## Acceptance items

| # | Proof | Item |
| --- | --- | --- |
| 1 | command | `npm run lint` exits 0. (issue check 1) |
| 2 | command | `npx prettier --check .` exits 0. (issue check 2) |
| 3 | command | Lint really checks both trees with type info: a probe file with a floating promise in `src/` and one in `test/` each make `npm run lint` exit non-zero and name the file and `@typescript-eslint/no-floating-promises`. |
| 4 | command | Prettier really checks code with the issue's options: a probe `.ts` file with double quotes and semicolons in `src/` and one in `test/` make `npx prettier --check .` exit non-zero and name the file. `prettier` formats a sample line to single quotes, no semicolon, and breaks a line longer than 100. |
| 5 | command | The skipped paths stay skipped: Prettier reports `planning/`, `hydraloop.yaml`, `.hydraloop/LOOP.md`, `.hydraloop/ROUTINE.md`, `.github/hydraloop/sweep.mjs`, `test/fixtures/config/broken.yaml` and `CLAUDE.md` as ignored, and ESLint ignores `planning/`, `.github/` and `.hydraloop/`. `npm run format` on the clean tree changes no file. |
| 6 | command | `package.json`: `scripts.lint` is `eslint .`, `scripts.format` is `prettier --write .`; the five tools are dev dependencies pinned with `~` to the lines above; `typescript` stays `~6.0.3`. `.prettierrc` holds the three options. The lockfile resolves each tool, and `npm ci` works. |
| 7 | command | The other checks still pass: `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm ci && npm run check`. `npm test` runs the same number of test files and tests as on `origin/<BASE>`. |
| 8 | command | The PR diff touches no file under `planning/`, `.github/`, `.hydraloop/` (outside `.hydraloop/specs/HL-103/`), nor `hydraloop.yaml`. |
