# Tests: HL-108

The task adds no `src/` code, so there are no new unit tests (hard rule 4). Items 1 and 5 are run proofs. Items 2, 3, 4, 6 and 7 are command proofs. All seven are one shell script, `proofs.sh`, with one helper in this folder:

- `check-docs.mjs item<n> <args>` reads the docs and checks items 1 to 5. It uses Node built-ins only. It prints what it checks and runs, one `BAD:` line per fault, and exits 1 on any fault.

Run it from any folder in the worktree, after you commit the docs:

~~~
git fetch origin
bash .hydraloop/specs/HL-108/proofs.sh
~~~

It prints `item <n>: PASS`, `FAIL - <reason>` or `SKIP - <reason>` for each item, an `item 1 (reader):` line, then a `docs:` line and a `tree:` line. It saves each item's full output to `evidence/<n>-<proof>.txt` (`1-run.txt`, `2-command.txt`, `3-command.txt`, `4-command.txt`, `5-run.txt`, `6-command.txt`, `7-command.txt`). It exits 0 only when every item that ran passed, the reader report is there and passes (when item 1 runs), and both end lines pass. A reader SKIP makes it exit 1: item 1 is not proven without the reader. `ONLY="2 3 4"` runs those items and skips the rest. `BASE=<branch>` sets another base (default `main`).

The proofs read `README.md`, `CONTRIBUTING.md` and `package.json` as committed at HEAD. The `docs:` line fails when either doc has a change that is not in HEAD, since the proofs did not see it. The script puts HEAD in a bare repo in a temp folder, as its `main` branch, so every clone checks out exactly HEAD.

Items 1 and 5 clone HEAD into a temp folder and run `npm ci` there. That needs the npm registry. They never run in the worktree. Item 6 runs in the worktree and runs `npm ci` only where `node_modules/` is missing. The script never calls GitHub or a model. It unsets `GITHUB_TOKEN`, `GH_TOKEN`, `PLANNING_TOKEN`, `NPM_TOKEN` and `NODE_AUTH_TOKEN`. A trap removes the temp folder on `EXIT`, `INT` and `TERM`. At the end it compares `git status --porcelain --untracked-files=all` (without `evidence/`) with the state it found. `npm run build` leaves `dist/`, which git ignores.

## The conventions the docs must follow

These make the docs runnable. A person reads them as normal Markdown.

Both files:

- A fence starts at column 0: a line of three or more backticks (or tildes) and a tag. The block ends at the same fence line. A fence inside a list, indented, is a fault.
- A section is a level-2 heading (`## Title`) and runs to the next `#` or `##` heading. Headings match the titles below, any case.
- An `sh` block holds commands only, one per line, as a reader types them. No `$ ` or `> ` prompt, no `#` comment line, no `\` line continuation. Blank lines are skipped. `&&` is fine.
- A `text` block right after an `sh` block (prose between is fine, no other block) is the exact stdout of that `sh` block. That `sh` block then holds one command. The compare drops trailing spaces on each line and trailing blank lines.

README:

- `## Build and test` holds `sh` blocks only. Its first command is `git clone https://github.com/son-nguyen-301/HydraLoop.git` (the `.git` may be left off; a folder name after it is allowed). Its second is `cd HydraLoop` (or `cd <that folder>`). It runs `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`, each as a line or a `&&` part, with `npm ci` first.
- `## Quick start` holds `sh` and `text` blocks only, in pairs: each `sh` block holds one command and the next block is its `text` output. It shows `node dist/cli/main.js --help`, `node dist/cli/main.js --version` and `node dist/cli/main.js version --json`, written exactly so.
- The script runs Build and test, then Quick start, in order, in one bash, from an empty folder, so a `cd` carries on as it would for a reader. Only the `git clone` line changes: it clones HEAD from the temp repo into the same folder name.

CONTRIBUTING, `## Add a command`:

- It holds `ts`, `sh` and `text` blocks only. The script follows them in order.
- A `ts` block is the full content of one file. The nearest prose line before it ends with the repo path in backticks and a colon, for example ``Write the command in `src/cli/hello.ts`:``. The path is under `src/` or `test/`. A file that exists (such as `src/cli/commands.ts`) is shown in full as it is after the change; the script writes the block over it.
- An `sh` block runs in the repo root, all its lines in one bash. An `sh` block with a `text` block after it holds one command, and its stdout must match.
- The steps create at least one new file under `src/` and one new `test/**/*.test.ts` file.
- One `sh` step runs the new command as `node dist/cli/main.js <name>`. That is how the script knows the command's name. So a step before it builds (`npm run build`).

## The reader run (item 1)

The run starts a fresh agent with the Agent tool. It has read nothing in the repo. Its setup and brief:

- It works in an empty temp folder, never in the worktree.
- It follows README.md alone, step by step, as written. The one change: the `git clone` line clones the task branch, `git clone -b hl/108-readme-contributing https://github.com/son-nguyen-301/HydraLoop.git`, since main does not have this README yet. It reads README.md from that clone, not from GitHub or the worktree.
- It reads no other file in the repo and gets no other help. If a step is unclear or fails, it notes it and goes on where it can.
- Its report holds the commands it ran with their exit codes, then a line `commit: <git rev-parse HEAD of its clone>`, then `STEPS NOT FOLLOWED: none`, or that line followed by one line per step it could not follow and why.
- The run saves the report as `evidence/1-run-reader.txt`, pushes the branch first so the clone has the commit, and runs the reader again after any later README change.

## Items

| Item | Proof | What runs | Inputs | Expected |
| --- | --- | --- | --- | --- |
| 1 | run | `check-docs.mjs item1`: checks the conventions above, then runs README's Build and test and Quick start commands in one bash in an empty temp folder. Then the reader check below. | README.md at HEAD. The temp repo that holds HEAD. | Both sections exist once and follow the conventions. Every command exits 0. The run stops at the first that does not, and the rest show as not run. Each Quick start command's stdout matches the `text` block after it. The clone starts with nothing installed. |
| 1 (reader) | run | Not scripted. A fresh agent that has read nothing else in the repo makes its own fresh clone and follows README alone. Its report is saved by hand to `evidence/1-run-reader.txt`. | The report. | The report holds a line `commit: <40-char sha>` (the clone's HEAD) and a line `STEPS NOT FOLLOWED: none`, or that line with the steps it could not follow. The script reads it: PASS when the commit is in the local git, README.md is the same there as at HEAD, and the line says `none`. FAIL on any of those. SKIP when the file is not there. |
| 2 | command | `check-docs.mjs item2` | README.md at HEAD and at `origin/main`. | The first line is `# HydraLoop`. There is prose before the first `##` heading (what it is), and the first prose line of the README on main (Son's intro) is still a line of it. Level-2 headings `The parts`, `Install`, `Build and test`, `Quick start` and `The loop`, once each. Links (`[text](target)`, outside code) to `https://claude.ai/code/artifact/a14891a2-9485-4b29-bf29-a4291b30ccc4`, to a target under `planning/`, and to `CONTRIBUTING.md`. Every link target of the README on main is still a link target. |
| 3 | command | `check-docs.mjs item3` | CONTRIBUTING.md and README.md at HEAD, `package.json` and `planning/package.json` at HEAD. | CONTRIBUTING.md exists. Level-2 headings `Set up`, `Scripts`, `Add a command`, `Tests` and `PR rules`, once each. For every key in `package.json` `scripts`, the Scripts section holds `npm run <key>` as a backticked span or an `sh` line (or a `&&` part of one). For `test`, `npm test` is fine too. The Scripts section holds `npm run check` and the word `planning` (the planning check). Every `npm run <x>` anywhere in either file, code included, names a key of `package.json` `scripts`, or is `check`, which `planning/package.json` has. Every `npm test`, `npm start`, `npm stop` and `npm restart` names a real script. |
| 4 | command | `check-docs.mjs item4` | Both docs at HEAD. The list of files at HEAD (`git ls-tree -r --name-only HEAD`). | CONTRIBUTING.md exists. Outside code blocks: every relative link (no scheme, not `#...`, no `<`) is a file or folder at HEAD, or one the Add a command steps create. A backticked span is a repo path when it has no space, `<`, `*` or `://`, does not start with `-`, `@` or `#`, and is not a bare extension like `.ts`; and either it has a `/` and its first part is a top-level name at HEAD (spans under `dist/`, `node_modules/` and `coverage/` are build output and skipped), or it has no `/` and is a file name (`name.md`, `.json`, `.ts`, `.js`, `.mjs`, `.cjs`, `.yaml`, `.yml`, `.txt`, `.sh`) or a dot name (`.nvmrc`). A repo path must be at HEAD or made by the steps. A bare name must be the name of some file or folder at HEAD, or of a file the steps create. So `hl/101-package-scaffold`, `origin/main` and `@types/node` are not paths. No code point in U+1F000 to U+1FAFF, U+2600 to U+27BF, U+FE0F, or the other single emoji in `check-docs.mjs` (such as U+2B50, U+231A, U+23E9 to U+23F3), anywhere in either file. |
| 5 | run | `check-docs.mjs item5`: clones HEAD into a temp folder, `npm ci`, follows the Add a command steps in order, then `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `node_modules/.bin/vitest run <each new test file>`, `node dist/cli/main.js <name>` and `node dist/cli/main.js --help`. | CONTRIBUTING.md at HEAD. The temp repo. The file list at HEAD. | The section follows the conventions. Every `sh` step exits 0 and matches its `text` block. The four npm scripts exit 0. Each new test file runs and passes on its own (Vitest exits 1 when it finds no test). The new command exits 0. `--help` lists `<name>` under `Commands:`. `prettier --check` on the written files is logged as info, not a fault. |
| 6 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `sh -c 'cd planning && npm run check'`, in the worktree. `npm ci` first only where `node_modules/` is missing. | The worktree. | Every command exits 0. |
| 7 | command | `git diff --name-only origin/main...HEAD` | The branch. | Every path is `README.md`, `CONTRIBUTING.md` or under `.hydraloop/specs/HL-108/`. |

Items run in order and share nothing but the temp repo and the worktree's `node_modules/`.

## How the script was proved

In a throwaway clone of the branch, with the script committed, I wrote a short README.md and CONTRIBUTING.md that follow the conventions. The README kept Son's text and added the five sections, with the real output of `--help`, `--version` and `version --json`. CONTRIBUTING's Add a command wrote `src/cli/hello.ts`, the full new `src/cli/commands.ts` and `test/cli/hello.test.ts`, then ran `npm run build` and `node dist/cli/main.js hello` with a `text` block `hello`. The full script passed every item, and the `docs:` and `tree:` lines (57 s).

Then I broke the docs one way at a time, committed, and ran the item that must catch it. Each failed on its own fault:

- Item 1: no `## Build and test` heading; `0.0.1` as the `--version` output; an extra `node -e "process.exit(3)"` line; a `bash` block; a `$ npm ci` prompt; a Quick start `sh` block with no `text` block; a wrong clone URL; no `npm test` line.
- Item 1 (reader): a report with `STEPS NOT FOLLOWED: step 4 ...`; a report on an older commit whose README differs; a report with no `commit:` line. A clean report on HEAD passed.
- Item 2: `## The parts` renamed; an old link (`.hydraloop/ROUTINE.md`) made plain text; the CONTRIBUTING link gone; Son's intro line changed.
- Item 3: `## Tests` renamed; `npm run lints`; the `npm run clean` line gone; `npm run compile` in README; no CONTRIBUTING.md.
- Item 4: a link to `docs/architecture.md`; `test/cli/registy.test.ts`; U+2705 in CONTRIBUTING; U+1F680 in README; `.nvmrcx`; a link to `.hydraloop/memories/`.
- Item 5: a type error in the command (build failed); a path line with no colon; the `commands.ts` step dropped (the command is unknown); a failing test; a wrong `text` output; no `node dist/cli/main.js <name>` step; an `async` handler with no `await` (lint failed).
- Item 6: a new `src/x.ts` with `any` (lint failed).
- Item 7: a change to `src/cli/version.ts`; a change to `planning/README.md`.
- `docs:` failed on a README change left out of HEAD.

The throwaway clone was deleted. It is not part of this PR.

## Before the build

Run on 2026-11-29 at commit `00aeb77` (spec and plan only; the script and helper not yet committed). README.md is Son's text. There is no CONTRIBUTING.md. Node v22.23.5, npm 10.9.9. The script exited 1.

~~~
item 1: FAIL - README.md has no "## Build and test" heading (and 1 more, see .hydraloop/specs/HL-108/evidence/1-run.txt)
item 1 (reader): SKIP - a fresh agent follows README alone; save its report to .hydraloop/specs/HL-108/evidence/1-run-reader.txt
item 2: FAIL - README.md has no "## The parts" heading (and 4 more, see .hydraloop/specs/HL-108/evidence/2-command.txt)
item 3: FAIL - CONTRIBUTING.md not found on the branch
item 4: FAIL - CONTRIBUTING.md not found on the branch
item 5: FAIL - CONTRIBUTING.md not found on the branch
item 6: PASS
item 7: PASS
docs: PASS (README.md and CONTRIBUTING.md match HEAD)
tree: PASS (unchanged apart from evidence/)
~~~

Item 1 fails: no Build and test and no Quick start section. Item 2 fails on five faults: no The parts, Install, Build and test or Quick start heading, and no link to CONTRIBUTING.md. Son's links and intro are all there. Items 3, 4 and 5 fail: there is no CONTRIBUTING.md. In item 4, README's 8 relative links all exist. The reader check skips: no reader has run. Item 6 passes: lint, typecheck, test (35 files, 2319 tests), build and the planning check all exit 0; it guards that the task breaks none of them. Item 7 passes: the branch so far adds only files under `.hydraloop/specs/HL-108/`.

The evidence of this run is not committed.

## Memory

- Applied: `npm/npx-no-swallows-name.md` (scope `.hydraloop/specs/`). The script calls no tool through `npx`. It runs npm scripts, `node`, and `node_modules/.bin/vitest` and `node_modules/.bin/prettier`.
- Applied: `review/parallel-reviewers-one-worktree.md` (scope `.hydraloop/specs/`). Items 1 and 5 run `npm ci` only in their own temp clones. Item 6 never runs `npm ci` in the worktree when `node_modules/` is there.
- Applied: `cli/bin-proofs.md`. The proofs run `node dist/cli/main.js`, which needs no exec bit, and make no symlink.
- Read, not applied: `config/live-check-own-command.md` (scope `.hydraloop/specs/`). There is no live check.
- Read, not applied: `review/memory-scope-wording.md`, `shape/approve-after-gap-rounds.md`, `config/name-kind-messages.md`, `markers/read-rule-and-every-epic.md`, `ci/probe-pins-the-file.md` (scope `.hydraloop/specs/`). They are about the rules pack, shape review, config messages, markers and CI probes, none of which this test spec touches.

## Approved test files

Approved by the test spec reviewer in run 20261129-1146-472d, round 1, with the two fixes in da06aa9 (reader setup, a reader skip fails the run). The two nits (bare dot names such as `.env` count as paths; U+2600 to U+27BF covers text dingbats too) are left as is: the docs avoid them. The builder does not change these files.

| File | git hash-object |
| --- | --- |
| `.hydraloop/specs/HL-108/proofs.sh` | `ec665a2108f1a90e7e4c05444787b95b65beafe6` |
| `.hydraloop/specs/HL-108/check-docs.mjs` | `a8326d4328f052497d3a17a1086595deb91dfe7f` |
