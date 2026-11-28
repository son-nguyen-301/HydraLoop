# Tests: HL-101

Every acceptance item is a command proof. There is no test runner yet (Vitest comes in HL-102), so the acceptance tests are one shell script: `proofs.sh`.

Run it from any folder in the worktree:

~~~
bash .hydraloop/specs/HL-101/proofs.sh
~~~

It prints `item <n>: PASS` or `item <n>: FAIL - <reason>` for each item, and saves each item's full output to `evidence/<n>-command.txt`. It exits 0 only when all eight pass. It checks behaviour (exit codes, files made, field values), not the exact text of files. The only network call is `npm ci` (audit, fund and update checks are off). It unsets every token variable before it runs anything.

| Item | Proof | What runs | Expected |
| --- | --- | --- | --- |
| 1 | command | `rm -rf node_modules dist`, then `npm ci`, then `npm run build`, then a check that `dist/core/index.js` is a file. | Both npm commands exit 0 and `dist/core/index.js` exists. |
| 2 | command | `npm run typecheck`. | Exit 0. |
| 3 | command | `node -e` reads `package.json` with `JSON.parse` and compares fields. | `name` is `hydraloop`, `type` is `module`, `license` is `MIT`, `engines.node` is `>=20`, `scripts.build` is `tsc -p .`, `scripts.typecheck` is `tsc --noEmit`, and `scripts.clean` is a non-empty string. Any mismatch is named in the FAIL reason. |
| 4 | command | If `dist/` is missing, `npm run build` first. Then `npm run clean`, then a check that `dist` no longer exists. | `dist/` exists before, clean exits 0, `dist` is gone after. |
| 5 | command | `git ls-files --error-unmatch` on each of the ten files. `git check-ignore -v` on `node_modules/x`, `dist/x`, `coverage/x`, `node_modules/x/y.js`, `dist/core/index.js`, `coverage/lcov.info`. `git ls-files -- node_modules dist coverage`. | All ten files tracked: `package.json`, `package-lock.json`, `tsconfig.json`, `src/core/index.ts`, `src/cli/index.ts`, `src/mcp/index.ts`, `src/adapters/index.ts`, `test/.gitkeep`, `.gitignore`, `.nvmrc`. All six paths ignored. Nothing under `node_modules`, `dist` or `coverage` tracked. |
| 6 | command | If `dist/core/index.js` is missing (item 4 removed it), `npm run build` first. Then `node dist/<d>/index.js` for `core`, `cli`, `mcp`, `adapters`. | Each file exists and each run exits 0. |
| 7 | command | `(cd planning && npm ci && npm run check)`. | Both exit 0. |
| 8 | command | `node -e` reads `tsconfig.json`, `package.json` and `.nvmrc`. It parses `tsconfig.json` with the project's own `node_modules/typescript` when it is installed. Otherwise it strips `//` and `/* */` comments and trailing commas (but not inside strings) and uses `JSON.parse`. | `compilerOptions.strict` is `true`. `module` and `moduleResolution` are `NodeNext` and `target` is `ES2022` (case does not matter, as in TypeScript). `outDir` is `dist` and `rootDir` is `src` (a leading `./` or trailing `/` is allowed). `types` includes `node`. `version` is `0.0.0`. `devDependencies.typescript` is exactly `~6.0.3`, and `@types/node` starts with `^20`. There is no `scripts.test`. `.nvmrc` is `20` after trimming. Any mismatch is named in the FAIL reason. |

Items run in order and share state: item 1 leaves `node_modules/` and `dist/`, item 4 removes `dist/`, item 6 builds it again.

## Before the build

Run on 2026-11-28 at commit `fe1924f`, before any package code existed. Node v22.23.5, npm 10.9.9. The script exited 1.

~~~
item 1: FAIL - npm ci failed
item 2: FAIL - npm run typecheck failed
item 3: FAIL - package.json not found
item 4: FAIL - no dist/ to remove (build did not make it)
item 5: FAIL - not tracked: package.json package-lock.json tsconfig.json src/core/index.ts src/cli/index.ts src/mcp/index.ts src/adapters/index.ts test/.gitkeep .gitignore .nvmrc; not ignored: node_modules/x dist/x coverage/x node_modules/x/y.js dist/core/index.js coverage/lcov.info
item 6: FAIL - dist output did not run: core(missing) cli(missing) mcp(missing) adapters(missing)
item 7: PASS
item 8: FAIL - tsconfig.json not found; package.json not found; .nvmrc not found
~~~

Items 1 to 6 and 8 fail because the package does not exist. Item 7 passes because the planning package is not touched. Item 1 failed with npm `EUSAGE`: no `package-lock.json`.

The script was also run in a throwaway clone with a scaffold that matches the spec. Its `tsconfig.json` had `//` and `/* */` comments, trailing commas and a `src/**/*` glob. All eight passed and it exited 0. Then the mutations were tried:

- With `license` set to `ISC`, `engines` removed and a `clean` that does nothing, items 3 and 4 failed with the right reasons.
- With `strict` false, `target` `ES2020`, `types` empty, `version` `1.0.0`, `typescript` `^6.0.3`, `@types/node` `^22.0.0`, a `test` script and `.nvmrc` `22`, item 8 named all eight faults.
- With no `node_modules`, the comment-strip parser read the same tsconfig correctly. A broken tsconfig made item 8 fail with "not readable".

The clones were deleted. They are not part of this PR.

## Approved test files

Small depth: the code reviewer checks the test spec in Review (LOOP.md section 8).

| File | git hash-object |
| --- | --- |
| `.hydraloop/specs/HL-101/proofs.sh` | `eabcc8873a2b1af7f3e659be23c0dbbc8398220b` |
