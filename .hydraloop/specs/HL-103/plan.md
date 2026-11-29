# Plan: HL-103 Add ESLint and Prettier

## Files

- `package.json`, `package-lock.json`: five dev dependencies, scripts `lint` and `format`.
- `eslint.config.js` (new): flat config, see spec.
- `.prettierrc` (new): JSON with the three options.
- `.prettierignore` (new): `planning/`, `.hydraloop/`, `.github/`, `hydraloop.yaml`, `*.md`, `test/fixtures/`, `package-lock.json`, `dist/`, `coverage/`. A comment says why for each group.
- Every `.ts`, `.js`, `.json` and `.yaml` file Prettier checks: reformatted (`src/`, `test/` except fixtures, `vitest.config.ts`, `tsconfig*.json`, `package.json`).
- Lint fixes: `src/cli/run.ts`, `src/core/config/issue-lines.ts`, `src/core/config/merge.ts`, and 11 test files (from the trial run).

## Steps

1. Install with `npx -y npm@11 install --save-dev ...` (memory `npm/lockfile-npm11.md`). Check the lock diff only adds. Check `npm ci`.
2. Add `eslint.config.js`, `.prettierrc`, `.prettierignore`, the scripts.
3. Commit the config. Then run `npm run format` and commit the reformat on its own, so the review can tell it from the fixes.
4. Run `npx eslint . --fix` (removes the needless type assertions). Fix the rest by hand: bind or wrap the unbound methods, drop `async` or add the await the rule wants, throw an `Error` subclass or keep the thrown value on purpose with a one-line disable that says why, type the unsafe return. Where a test throws a non-error on purpose, keep the test and disable the rule on that line with a reason.
5. Run every check. Run the tester's proofs.

## Tests to add

No new `src/` behaviour, so no new unit tests. The proofs are commands (spec items 1 to 8). The tester writes them as `proofs.sh` in the spec folder. The existing tests prove the reformat and the fixes keep what the code does (item 7 compares the counts).

## Risks

- `no-unnecessary-type-assertion` autofix in type tests could change what a type test checks. `npm run typecheck` and `npm test` catch a break; the reviewer reads those hunks.
- A test that reads a source file as text could break on the new quotes. `npm test` catches it.
- ESLint 10 needs Node `^20.19.0`. That is the same floor as Vitest (D-005), and it is dev only.
