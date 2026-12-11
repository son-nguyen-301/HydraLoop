# Rules pack: HL-214

Every agent on this task gets this pack: the builder, the tester, and each reviewer.

## Hard rules (CLAUDE.md, in full)

1. Never push to the default branch and never force-push. Work on `hl/<task number>-<slug>` branches (for example `hl/101-package-scaffold`) and merge through a PR.
2. GitHub access in `src/` uses the REST API only. Never GraphQL: cloud sessions block it. (`planning/scripts/project.mjs` is Son's planning tool and is the one exception.)
3. The core (`src/core/`) does fixed steps only. It never calls a model and never depends on an agent.
4. Every change to code in `src/` has tests. A task with no `src/` code (tooling, config, docs) proves itself with command or run proofs instead. Tests never call real external services (GitHub, npm, a model). Use the fake GitHub from the tests folder.
5. The built-in never-rules: never change repo settings, branch protection or secrets; never push tags or publish releases; never publish to npm; never touch another repo; never edit issue text you did not write; never put a real token in any file.
6. TypeScript in strict mode, ES modules, Node 20 or newer.
7. Write in Son's style: short sentences, plain words, the main point first, no filler, no emoji. This covers docs, comments, commit messages, PR text and issue text.
8. Never edit anything under `planning/`, `hydraloop.yaml`, `.hydraloop/LOOP.md` or `.hydraloop/ROUTINE.md` in a task PR. Son changes them in his own PR.

`never` list in `hydraloop.yaml`:

- edit anything under planning/, or the project board, in a task PR
- use GraphQL in src/ (REST only; planning/scripts/project.mjs is Son's tool)
- publish to npm

## Conventions

- `CLAUDE.md`: build and test with `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
- `CONTRIBUTING.md`: tests live in `test/` in the same folders as `src/`. Prettier style (single quotes, no semicolons, width 100); run `npm run format` and `npm run lint` before each commit. Change a dependency with npm 11 (`npx -y npm@11 install <pkg> --save`), check the lockfile diff, check a plain `npm ci`. A new dependency is a decision: add a draft. A new choice or convention is a draft decision in `.hydraloop/specs/<ID>/decisions.md`. Tests never call a real outside service.
- `docs/architecture.md`: the core lives in `src/core/` and lists what it has today. A new core module is added to that list, and the planned line drops what is now built.

## Principles

- P-001: fixed steps live in the core. Whether a command breaks a built-in rule has one right answer, so the checker lives in `src/core/never/`. It reads text only: no process, no git, no network.

## Decisions in force that apply

- D-005, D-006: Vitest, and typecheck through `tsconfig.test.json`.
- D-008, D-009: exit codes and error lines. The checker is a pure function; a wrong call throws a `TypeError` with a fixed message, like `writeMarker` (D-019).
- D-020, D-021: Prettier and ESLint config, and the paths they skip.
- D-023: one package, Node 20 or newer, ES modules.
- D-041: one-line text, linear time.
- D-042: two repo names are the same when they match with only A-Z folded.
- D-046: the 7 built-in rules and their IDs. The checker names a broken rule by its ID.
- D-047: extra rules from config are text only.
- No open task PR has draft decisions (no other open `hl/` PR).

## Guard path

`src/core/never/` is in `guard_paths`. Code review gets a second, security-only reviewer.

## Memory

Applied:

- `never/hard-rules-vs-story.md`: read `CLAUDE.md` hard rules 1 and 5 next to story 2.3, take the wider wording. #437 (npm) has no answer, so npm publish stays out of the code check; story 2.3 says only built-in rules are checked by code.
- `tooling/format-and-lint-before-commit.md`: format and lint before each commit.
- `tooling/escape-line-separators.md`: any code or test that names U+2028 or U+2029 keeps the `\u` escapes; scan files after writing.
- `npm/lockfile-npm11.md`, `npm/install-edgesout-crash.md`: add shell-quote with npm 11, check the lockfile diff, then a plain `npm ci`.
- `npm/npx-no-swallows-name.md`: proofs call local tools as `node_modules/.bin/<tool>` or `npx --no --offline <tool>`.
- `cli/fold-lines-linear.md`: text from outside is folded in linear time; a long input gets a test with a time limit.
- `markers/null-prototype-table.md`: tables keyed by outside text (command names, subcommands) have no prototype, so `constructor` or `__proto__` never match.
- `markers/ascii-login-fold.md`: compare repo names with only A-Z folded (D-042).
- `docs/rule-needs-a-decision.md`, `docs/draft-decisions-from-plan.md`: the architecture line and each draft decision state only what the code does.
- `shape/diff-scope-allows-memory.md`: any diff-scope item allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: tester notes that change the spec go back to the tester before the review.
- `review/parallel-reviewers-one-worktree.md`: two reviewers in one worktree must not run `npm ci`.
- `tooling/widening-breaks-test-casts.md`: before a review fix changes a type, grep the approved tests for casts of it.

Read, not applied:

- `github/rest-only.md`: scope `src/core/github/`; this task makes no GitHub call. The checker reads `gh api` text only.
- `config/*`: scope `src/core/config/`, which this task does not change.
- `cli/*` others, `markers/*` others, `ci/probe-pins-the-file.md`, `docs/*` others, `review/approve-after-last-review-round.md`, `review/memory-scope-wording.md`: their paths are not touched, or they apply only if their case comes up.
