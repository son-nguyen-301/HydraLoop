# Rules pack: HL-213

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
- `CONTRIBUTING.md`: tests live in `test/` in the same folders as `src/`. Prettier style (single quotes, no semicolons, width 100); run `npm run format` and `npm run lint` before each commit. A new choice or convention is a draft decision in `.hydraloop/specs/<ID>/decisions.md`. Tests never call a real outside service.
- `docs/architecture.md`: the core lives in `src/core/` and lists what it has today. A new core module is added to that list.

## Principles

- P-001: fixed steps live in the core. The never-rules list and its text have one right answer, so they live in `src/core/never/`.

## Decisions in force that apply

- D-008, D-009: errors and exit codes. This task throws nothing.
- D-012: the config keeps unknown keys. `never` is a known key.
- D-016: the merge joins the `never` lists of both files, repo items first, exact duplicates removed. `neverRulesText` reads the result.
- D-020 Prettier and ESLint config. D-021 the paths they skip.
- D-041: one-line text folds a run of line breaks to one space in linear time.
- No open task PR has draft decisions (no other open `hl/` PR).

## Guard path

`src/core/never/` is in `guard_paths`. Code review gets a second, security-only reviewer.

## Memory

Applied:

- `tooling/format-and-lint-before-commit.md`: format and lint before each commit.
- `cli/fold-lines-linear.md`: an extra rule from config becomes one text line, so fold line breaks by splitting, never with a backtracking regex, and test a long run of spaces with a time limit.
- `tooling/escape-line-separators.md`: tests that name U+2028 and U+2029 keep the `\u` escapes.
- `markers/null-prototype-table.md`: the rule list is not keyed by outside text, but the input config is. Read `never` without trusting its shape, and throw nothing that echoes it.
- `docs/draft-decisions-from-plan.md`: the draft decision states only what the code does and what the story and `CLAUDE.md` say.
- `docs/rule-needs-a-decision.md`: the line added to `docs/architecture.md` is backed by the draft decision and the code.
- `shape/diff-scope-allows-memory.md`: any diff-scope item allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: tester notes that change the spec go back to the tester before the review.
- `review/parallel-reviewers-one-worktree.md`: two reviewers in one worktree must not run `npm ci`.

Read, not applied:

- `tooling/widening-breaks-test-casts.md`: no type an approved test casts is changed.
- `markers/ascii-login-fold.md`: scope `src/core/`, but this task compares no logins.
- `config/*`: scope `src/core/config/`, which this task does not change.
- `cli/*` others, `markers/*` others, `github/rest-only.md`, `ci/probe-pins-the-file.md`, `npm/*`, `docs/*` others: their paths are not touched.
