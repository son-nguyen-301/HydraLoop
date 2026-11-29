# Tests: HL-103

Every acceptance item is a command proof. The proofs are one shell script: `proofs.sh`. There is no new `src/` behaviour, so there are no new unit tests. Item 7 runs the existing tests and checks their count did not change.

Run it from any folder in the worktree:

~~~
git fetch origin
bash .hydraloop/specs/HL-103/proofs.sh
~~~

The script does not fetch. It compares with the local `origin/main` ref, so fetch first. Set `BASE=<branch>` to use another base.

It prints `item <n>: PASS` or `item <n>: FAIL - <reason>` for each item, then one `tree:` line. It saves each item's full output to `evidence/<n>-command.txt`. It exits 0 only when all eight items pass and the tree line passes. It checks behaviour (exit codes, named files, rule ids, field values, counts), not the text of the config files.

Network: only `npm ci` (audit, fund and update checks are off), once in the worktree for item 1, again for item 6, in `planning/` for item 7, and in the base worktree for item 7. `npx` always runs with `--no --offline`, and only after a check that the tool is in `node_modules/.bin/`. The script unsets `GITHUB_TOKEN`, `GH_TOKEN`, `PLANNING_TOKEN`, `NPM_TOKEN` and `NODE_AUTH_TOKEN` and sets `NO_COLOR=1` before it runs anything.

Keep `--offline` after `--no`. With npm 10.9.9, `npx --no prettier --version` prints npm's own version: npm reads `prettier` as the value of `--no` and never runs Prettier. `npx --no --offline prettier` and `npx --no-install prettier` both run Prettier.

The script changes the tree for a moment, and a trap on `EXIT`, `INT` and `TERM` undoes it:

- Items 3 and 4 write probe files in `src/` and `test/`. If a probe path already exists, the item fails and the file is left alone.
- Item 5 runs `npm run format`. Before that the script tars every file git does not ignore (outside `evidence/`). If a hash or the git status changes, the item fails, names the files, and the tar puts them back.
- Item 7 adds a `git worktree` of `origin/main` in a temp folder, runs `npm ci` and `npm test` there, then removes it.

At the end the script compares `git status --porcelain --untracked-files=all` (without `evidence/`) with the state it found. Any change fails the `tree:` line.

| Item | Proof | What runs | Expected |
| --- | --- | --- | --- |
| 1 | command | `npm ci`, then `npm run lint`. | Both exit 0. |
| 2 | command | A check that `node_modules/.bin/prettier` exists, then `npx --no --offline prettier --check .`. | Exit 0. |
| 3 | command | Write `src/hl103-lint-probe.ts` and `test/hl103-lint-probe.ts`, each with a top-level call to a function that returns a promise (a floating promise). Run `npm run lint`. Remove both. | `npm run lint` exits non-zero. In ESLint's output, the block for each probe file holds `@typescript-eslint/no-floating-promises`. Only a type-checked config reports that rule, so this proves type info covers both trees. |
| 4 | command | Write `src/hl103-format-probe.ts` and `test/hl103-format-probe.ts` with `export const hl103Probe = "double quotes";`. Run `npx --no --offline prettier --check .`. Remove both. Then format a three-line sample through `prettier --stdin-filepath src/hl103-format-sample.ts`. | The check exits non-zero and names both probe files. The sample: `const greeting = "hello";` becomes `const greeting = 'hello'`; a line that is 90 wide once formatted stays on one line (so the width is not the default 80); a line that is 118 wide breaks. No output line is longer than 100, has a double quote or ends with `;`. |
| 5 | command | `npx --no --offline prettier --file-info <path>` for `hydraloop.yaml`, `.hydraloop/LOOP.md`, `.hydraloop/ROUTINE.md`, `.github/hydraloop/sweep.mjs`, `test/fixtures/config/broken.yaml`, `CLAUDE.md` and every tracked file under `planning/`, plus `src/core/index.ts` and `test/sample.test.ts` as controls. `new ESLint().isPathIgnored(path)` (node, from the worktree root) for `planning/scripts/project.mjs`, `planning/scripts/sync.mjs`, `planning/hl103-probe.ts`, `.github/hydraloop/sweep.mjs`, `.github/hl103-probe.ts`, `.hydraloop/hl103-probe.js`, `.hydraloop/specs/HL-103/hl103-probe.ts`, plus the same two controls. Then `npm run format`. | Prettier reports `"ignored": true` for each listed path and `false` for the controls. ESLint says ignored for each listed path and not ignored for the controls. The made-up `.js` and `.ts` paths stand for the whole folder: ESLint counts a file it has no config for as ignored, so only JS and TS paths prove an ignore. `npm run format` exits 0, and no file's hash and no line of `git status` changes. |
| 6 | command | `node` reads `package.json` and `package-lock.json` and asks the Prettier API which config file and options apply to `src/core/index.ts` and `test/sample.test.ts`. Then `npm ci` and `npm ls --depth=0` for the five tools and `typescript`. | `scripts.lint` is `eslint .`, `scripts.format` is `prettier --write .`, `typescript` is `~6.0.3`. `eslint`, `@eslint/js`, `typescript-eslint`, `prettier` and `eslint-config-prettier` are dev dependencies pinned `~<major>.<minor>.<patch>` with majors 10, 10, 8, 3 and 10, and none is in `dependencies`. The lock resolves each to a version inside its pin, and the lock's root lists the same pins. The config file is `.prettierrc`, with `singleQuote` true, `semi` false and `printWidth` 100. `npm ci` and `npm ls` exit 0. |
| 7 | command | `npm run typecheck`, `npm test`, `npm run build`, `(cd planning && npm ci && npm run check)`. Then `git worktree add --detach` of `origin/main` in a temp folder, `npm ci` and `npm test` there, and remove the worktree. | Every command exits 0. The totals in brackets on Vitest's `Test Files` and `Tests` lines are the same on HEAD and on `origin/main`. |
| 8 | command | `git diff --name-only origin/main...HEAD`. | No path under `planning/`, `.github/` or `.hydraloop/` (except `.hydraloop/specs/HL-103/`), and not `hydraloop.yaml`. |

Items run in order and share state. Item 1 installs `node_modules/`; items 2 to 6 use it. Item 7 leaves `dist/`, which git ignores.

## Before the build

Run on 2026-11-29 at commit `72f6abe` (spec and plan only, no ESLint or Prettier). Node v22.23.5, npm 10.9.9. The script exited 1.

~~~
item 1: FAIL - npm run lint exited non-zero
item 2: FAIL - prettier is not installed
item 3: FAIL - npm run lint does not report @typescript-eslint/no-floating-promises in src/hl103-lint-probe.ts; npm run lint does not report @typescript-eslint/no-floating-promises in test/hl103-lint-probe.ts
item 4: FAIL - prettier is not installed
item 5: FAIL - prettier is not installed; eslint is not installed; npm run format exited non-zero
item 6: FAIL - scripts.lint is undefined, want "eslint ."; scripts.format is undefined, want "prettier --write ."; eslint pin is undefined, want ~10.x.y; lock does not resolve eslint; @eslint/js pin is undefined, want ~10.x.y; lock does not resolve @eslint/js; typescript-eslint pin is undefined, want ~8.x.y; lock does not resolve typescript-eslint; prettier pin is undefined, want ~3.x.y; lock does not resolve prettier; eslint-config-prettier pin is undefined, want ~10.x.y; lock does not resolve eslint-config-prettier; .prettierrc not found
item 7: PASS
item 8: PASS
tree: PASS (unchanged apart from evidence/)
~~~

Items 1 to 6 fail because ESLint and Prettier are not there yet. `npm ci` removes the tools a trial run had left in `node_modules/`, so nothing passes on leftovers. npm says `Missing script: "lint"` and `Missing script: "format"`.

Item 7 passes: no code has changed yet, so HEAD and `origin/main` both run 35 test files and 2319 tests. The item guards that the reformat and the lint fixes keep every test. Item 8 passes: the branch so far adds only files under `.hydraloop/specs/HL-103/`. The item guards that the formatter and the lint fixes stay out of Son's paths.

The script was also run in a throwaway clone with a build that follows the plan: the five tools at the versions in the investigation (installed offline from the npm cache), the plan's `eslint.config.js`, `.prettierrc` and `.prettierignore`, `npm run format`, and `eslint --fix`. The four rules the trial run hit by hand were turned off in that clone's config, since the clone only had to prove the script. All eight items and the tree line passed and it exited 0. Then the mutations were tried:

- `recommended` in place of `recommendedTypeChecked`: item 3 failed (lint exited 0 with the probes).
- `scripts.format` set to `prettier --write src`: item 6 named it.
- One test file deleted: item 7 failed (34 files and 2230 tests against 35 and 2319).
- A line added to `planning/README.md`: item 8 named it.
- `printWidth` 80, `planning/` dropped from `.prettierignore`, `.hydraloop/` dropped from the ESLint ignores: items 4, 5 and 6 named each fault. `npm run format` rewrote 66 files, and the backup put them all back.
- A file already at `src/hl103-lint-probe.ts`: item 3 failed and the file was left as it was.
- A `TERM` sent while each probe existed, while `npm run format` was rewriting `planning/`, and while the base worktree was being added: the script exited 130, the probes were gone, the tree was as found, and the base worktree and its temp folder were gone.

The clone was deleted. It is not part of this PR.

## Approved test files

Small depth: the code reviewer checks the test spec in Review (LOOP.md section 8).

| File | git hash-object |
| --- | --- |
| `.hydraloop/specs/HL-103/proofs.sh` | `1c3b12d3842f9d7b67753b63d4b448d73100d574` |
