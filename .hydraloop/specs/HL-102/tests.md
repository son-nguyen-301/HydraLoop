# Tests: HL-102

Every acceptance item is a command proof. The proofs are one shell script: `proofs.sh`. The task's own test file, `test/sample.test.ts`, is the builder's. Items 1 and 4 run it.

Run it from any folder in the worktree:

~~~
bash .hydraloop/specs/HL-102/proofs.sh
~~~

It prints `item <n>: PASS` or `item <n>: FAIL - <reason>` for each item, then one `tree:` line. It saves each item's full output to `evidence/<n>-command.txt`. It exits 0 only when all seven items pass and the tree line passes. It checks behaviour (exit codes, files made, field values, test outcomes), not the exact text of files. The only network call is `npm ci` (audit, fund and update checks are off). `npx` runs only when `node_modules/.bin/vitest` exists, with `--no` and `--offline`, so it never looks up the registry. It unsets every token variable and sets `NO_COLOR=1` before it runs anything.

Items 4 and 5 change files for a moment. A trap on exit, `INT` and `TERM` puts `src/core/index.ts` back and removes the probe file, even when an item fails or the script is stopped. At the end the script compares `git status --porcelain --untracked-files=all` (without `evidence/`) with the state it found. Any change fails the `tree:` line.

| Item | Proof | What runs | Expected |
| --- | --- | --- | --- |
| 1 | command | `npm ci`, then `npm test`. | Both exit 0. The test output has the line `Tests  1 passed (1)` (any spacing). |
| 2 | command | `rm -rf coverage`, a check that `node_modules/.bin/vitest` exists, then `npx --no --offline vitest run --coverage`. | Exit 0. `coverage/index.html` exists and is not empty. |
| 3 | command | `node -e` reads `package.json` and `package-lock.json` with `JSON.parse`. | `scripts.test` is `vitest run` and `scripts.test:watch` is `vitest`. `devDependencies.vitest` and `devDependencies["@vitest/coverage-v8"]` are exactly `~4.1.12`, and neither is in `dependencies`. In the lock, `packages["node_modules/vitest"].version` and `packages["node_modules/@vitest/coverage-v8"].version` match `4.1.<n>`. Any mismatch is named in the FAIL reason. |
| 4 | command | A check that `test/sample.test.ts` exists. Back up `src/core/index.ts`, replace it with `export {}; throw new Error("HL-102 probe: src/core was loaded");`, run `npm test`. Restore the backup, `cmp` it with the backup, run `npm test` again. | With the broken file, `npm test` exits non-zero and its output holds the probe message, so the failure comes from loading `src/core`. After the restore, `cmp` finds no difference and `npm test` exits 0. |
| 5 | command | `npm run typecheck`. Then write `test/typecheck-probe.test.ts` with `const n: number = "not a number";`, run `npm run typecheck` again, and remove the file. | The first run exits 0. The second exits non-zero and names `typecheck-probe.test.ts`. The probe file is gone after. If it already exists, the item fails and leaves it alone. |
| 6 | command | `rm -rf dist`, `npm run build`, `find dist` for a folder named `test`, any `vitest.config.*` and any `*.test.*`, then `node dist/core/index.js`. | Build exits 0. `find` finds nothing. `dist/core/index.js` exists and runs with exit 0. |
| 7 | command | `(cd planning && npm ci && npm run check)`. | Both exit 0. |

Items run in order and share state: item 1 installs `node_modules/`, items 2 and 4 use it. Item 2 leaves `coverage/` and item 6 leaves `dist/`. Both are ignored by git.

## Before the build

Run on 2026-11-28 at commit `57856f9` (spec and plan only, no Vitest code). Node v22.23.5, npm 10.9.9. The script exited 1.

~~~
item 1: FAIL - npm test exited non-zero
item 2: FAIL - vitest is not installed
item 3: FAIL - scripts.test is undefined, want "vitest run"; scripts.test:watch is undefined, want "vitest"; devDependencies.vitest is undefined, want "~4.1.12"; devDependencies[@vitest/coverage-v8] is undefined, want "~4.1.12"; lock resolves vitest to undefined, want 4.1.x; lock resolves @vitest/coverage-v8 to undefined, want 4.1.x
item 4: FAIL - test/sample.test.ts not found
item 5: FAIL - npm run typecheck does not check test files (passed with a type error in test/typecheck-probe.test.ts)
item 6: PASS
item 7: PASS
tree: PASS (unchanged apart from evidence/)
~~~

Items 1 to 5 fail because Vitest is not there yet. Item 1: `npm ci` passes, but npm says `Missing script: "test"`. Item 5: `typecheck` is `tsc --noEmit` on `tsconfig.json`, which includes only `src/`, so the probe's type error is not seen. Item 6 passes because the build already emits only `src/`; the item guards that the new config files stay out of `dist/`. Item 7 passes because the planning package is not touched.

The script was also run in a throwaway clone with a build that follows the plan: Vitest 4.1.12, the `vitest.config.ts` and `tsconfig.test.json` from the plan, and a sample test that imports `../src/core/index.js` as a namespace. All seven items and the tree line passed and it exited 0. Then the mutations were tried:

- A sample test with two tests and no `src/core` import: item 1 failed (not `1 passed (1)`) and item 4 failed (`npm test passed with a broken src/core`).
- `test:watch` set to `vitest watch`, `vitest` pinned to `^4.1.12`, `typecheck` back to `tsc --noEmit`, and a build that also writes `dist/test/` and `dist/vitest.config.js`: items 3, 5 and 6 each named their faults.
- A `TERM` sent to the script in the middle of item 4, and again in the middle of item 5: it exited 130, `src/core/index.ts` was byte for byte the same, the probe file was gone and `git status` showed only `evidence/`.

The clone was deleted. It is not part of this PR.

## Note for the builder

In this sandbox (npm 10.9.9), `npm install -D vitest@~4.1.12 @vitest/coverage-v8@~4.1.12` crashes with `Cannot read properties of null (reading 'edgesOut')`. Vite 8 has optional peers (`@vitejs/devtools-vitest`) that pull `vitest@*`, which is 5.x. The clone used `--legacy-peer-deps` for that one install. A plain `npm ci` on the lock it wrote then worked, and item 1 passed.

## Approved test files

Small depth: the code reviewer checks the test spec in Review (LOOP.md section 8).

| File | git hash-object |
| --- | --- |
| `.hydraloop/specs/HL-102/proofs.sh` | `517dd793c254fd9e624dfc6469e412277d833544` |
