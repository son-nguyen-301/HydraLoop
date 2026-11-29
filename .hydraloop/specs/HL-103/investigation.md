# Investigation: HL-103 Add ESLint and Prettier

## What exists today

- `package.json`: scripts `build`, `typecheck`, `test`, `test:watch`, `clean`. No lint tool, no formatter. Dev dependencies pinned with `~` (D-004, D-005).
- `tsconfig.json` covers `src/`. `tsconfig.test.json` covers `src/`, `test/` and `vitest.config.ts` with `noEmit` (D-006).
- Code style today: double quotes and semicolons (for example `vitest.config.ts`, `src/core/errors.ts`). The issue asks for single quotes and no semicolons, so every `.ts` file gets reformatted.
- Files that are not code style and must not be rewritten:
  - owner paths and Son's files: `planning/`, `hydraloop.yaml`, `.hydraloop/LOOP.md`, `.hydraloop/ROUTINE.md`, `.github/hydraloop/`, `.github/workflows/`;
  - run records: `.hydraloop/specs/`, `.hydraloop/memory/`, `.hydraloop/DECISIONS.md`;
  - `test/fixtures/config/broken.yaml` is broken YAML on purpose, and Prettier fails on it;
  - `.github/ISSUE_TEMPLATE/task.yml` does not parse in Prettier.
  - Markdown: Prettier would turn the `~~~` fences in `CLAUDE.md` into backticks.

## Trial run (not committed)

Run 20261129-1036-eb19 installed the tools and tried them:
- `eslint .` with `recommendedTypeChecked`, typed through `tsconfig.test.json`: 53 errors in 14 files. 46 are `no-unnecessary-type-assertion` (autofix), 3 `unbound-method` (`src/cli/run.ts:50`, `test/core/config/merge.test.ts:644`), 2 `require-await` (`test/core/config/load-repo.test.ts`), 1 `only-throw-error` (`test/core/markers/index-parser.test.ts:322`), 1 `no-unsafe-return` (`test/core/markers/kinds-types.test.ts:260`). Two of the src files are `src/core/config/issue-lines.ts` and `src/core/config/merge.ts`.
- Prettier with the issue's options would change about 57 files in `src/`, `test/` and the root config files.
- Versions: eslint 10.16.0 (Node `^20.19.0 || ^22.13.0 || >=24`), @eslint/js 10.0.1, typescript-eslint 8.74.0 (peer `typescript >=4.8.4 <6.1.0`, `eslint ^8.57 || ^9 || ^10`), prettier 3.10.1, eslint-config-prettier 10.1.9.

## What the issue asks

Add ESLint (flat config, typescript-eslint, recommended type-checked) and Prettier (single quotes, no semicolons, width 100) with `.prettierignore`, scripts `lint` (`eslint .`) and `format` (`prettier --write .`), and fix every lint error. Checks: `npm run lint` exits 0; `npx prettier --check .` exits 0.

## Depth

small: the issue has the `size:small` label. Tooling only, no new command or module, no decision change. The reformat touches many files, but it is mechanical and the existing tests cover what the code does.

## Open questions

- Markdown: format it or skip it? Pick: skip `*.md`. The docs are written by hand in Son's style, and Prettier rewrites fences and pads tables. A draft decision records this.
- `@eslint/js` is not in the issue's list. It holds ESLint's own recommended rules, which the typescript-eslint flat config setup uses. Pick: add it.
- The reformat touches `src/core/markers/` (a guard path), so review gets a second, security-only reviewer.
