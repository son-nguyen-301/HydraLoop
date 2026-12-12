# HL-2001 rules pack

Files the task touches: `src/cli/registry.ts`, `src/cli/run.ts`, `src/cli/version.ts`, new tests in `test/cli/`, `CONTRIBUTING.md`, `docs/architecture.md`, `.hydraloop/specs/HL-2001/`, maybe `.hydraloop/memory/`, and `.hydraloop/DECISIONS.md` at Land. None is a guard path or an owner path.

## 1. Hard rules (CLAUDE.md, in full)


A PR must never break these. A run that breaks one fixes it in the same PR, whatever its size.

1. Never push to the default branch and never force-push. Work on `hl/<task number>-<slug>` branches (for example `hl/101-package-scaffold`) and merge through a PR.
2. GitHub access in `src/` uses the REST API only. Never GraphQL: cloud sessions block it. (`planning/scripts/project.mjs` is Son's planning tool and is the one exception.)
3. The core (`src/core/`) does fixed steps only. It never calls a model and never depends on an agent.
4. Every change to code in `src/` has tests. A task with no `src/` code (tooling, config, docs) proves itself with command or run proofs instead. Tests never call real external services (GitHub, npm, a model). Use the fake GitHub from the tests folder.
5. The built-in never-rules: never change repo settings, branch protection or secrets; never push tags or publish releases; never publish to npm; never touch another repo; never edit issue text you did not write; never put a real token in any file.
6. TypeScript in strict mode, ES modules, Node 20 or newer.
7. Write in Son's style: short sentences, plain words, the main point first, no filler, no emoji. This covers docs, comments, commit messages, PR text and issue text.
8. Never edit anything under `planning/`, `hydraloop.yaml`, `.hydraloop/LOOP.md` or `.hydraloop/ROUTINE.md` in a task PR. Son changes them in his own PR.

Never list from `hydraloop.yaml`:

- edit anything under planning/, or the project board, in a task PR
- use GraphQL in src/ (REST only; planning/scripts/project.mjs is Son's tool)
- publish to npm

## 2. Conventions

- `CLAUDE.md`: Son's style; checks are lint, typecheck, test, build.
- `CONTRIBUTING.md`: Prettier (single quotes, no semicolons, width 100), imports end in `.js`, run the four checks before a push. "Add a command" says how a command is built; this task adds one sentence there.
- `docs/architecture.md` line 65: the CLI paragraph. This task adds one clause.
- D-010: CLI help text and messages are lower case.

## 3. Principles

- P-001 (`src/`): the guard is a fixed check in the CLI shell. No model, no agent. Applied.

## 4. Decisions in force

- D-008, D-009: exit codes and the one error line. A throw from `register` happens when the registry is built, before `runCli`; unchanged.
- D-010: messages lower case.
- D-036: command names, groups and the register checks. This task adds the reserved checks next to them (draft in `decisions.md`). It changes none of D-036's rules.
- D-007: commander 14.0.x. Unchanged.
- No draft decisions in other open task PRs (none are open).

## 5. Memory

Applied:

- `cli/two-word-names.md`: commander makes a group for the first word, and each group gets its own implicit `help`; so `help` is reserved as any word.
- `cli/catch-everything.md`: no new path in `runCli` fails; the version is passed, not read. No change to the catch.
- `cli/bin-proofs.md`: item 6 runs `node dist/cli/main.js`, which needs no exec bit.
- `never/read-args-like-the-tool.md`: the flags string is split the way commander reads it (spaces, commas, `|`), and the `--no-` forms are covered.
- `tooling/format-and-lint-before-commit.md`: `npm run format` and `npm run lint` before each commit.
- `tooling/widening-breaks-test-casts.md`: `CommandContext` grows a field; grep showed no test builds one.
- `tooling/escape-line-separators.md`: scan new files for real U+2028 and U+2029 after a write.
- `shape/new-field-old-tests-list.md`: the trial breaks no old test; investigation says so.
- `shape/tests-follow-spec-edits.md`: if the tester's notes change the spec, the tests go back to the tester before review.
- `shape/diff-scope-allows-memory.md` and `shape/diff-scope-grep-archive.md`: item 7 allows `.hydraloop/memory/` and checks `archive/` by name.
- `shape/pin-retry-edges-in-spec.md`: the spec names both sides of each edge (`help` against `helper`, `--json` against `--json-out`).
- `review/spec-folder-scope-matches.md` and `review/memory-scope-wording.md`: every entry whose scope matches is listed here.
- `review/parallel-reviewers-one-worktree.md`, `review/reviewer-scratch-folders.md` and `review/runner-scratch-subfolder.md`: each agent gets its own scratch folder and does not run `npm ci`; the run keeps its files in `scratchpad/runner/`.
- `review/approve-after-last-review-round.md`: only if the last review round finds blockers.
- `docs/draft-decisions-from-plan.md`: the draft decision says only what the code does.

Read, not applied (the scope matches `src/`, `src/cli/`, `test/` or the spec folder, but the lesson is about something this task does not do):

- `cli/execfile-message-holds-stderr.md`, `cli/full-refspec-for-branches.md`, `never/scan-what-git-prints.md`, `never/checker-message-names.md`: no child process, git push, diff scan or outside text in an error line (the flag in the message comes from code, not a user).
- `cli/fold-lines-linear.md`: no line folding.
- `tooling/stub-params-left-out.md`: no stub methods.
- `markers/read-rule-and-every-epic.md`, `config/name-kind-messages.md`, `github/fixed-errors-cover-proxy-traps.md`, `never/deny-list-not-seen.md`: other modules.
- `ci/probe-pins-the-file.md`, `config/live-check-own-command.md`, `docs/reader-*.md`, `docs/word-checks-need-a-name-match.md`, `docs/fix-reader-findings-by-cutting.md`, `npm/*`, `shape/name-refs-vs-number-refs.md`, `shape/object-object-step.md`: no workflow, live check, reader run, npm step, scene builder or `[object Object]` step.
