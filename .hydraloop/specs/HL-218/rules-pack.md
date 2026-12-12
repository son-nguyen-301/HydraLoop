# Rules pack: HL-218

Built by run 20261212-0355-bb89. The builder, the tester and the reviewers get this same pack.

## 1. Hard rules (CLAUDE.md)


A PR must never break these. A run that breaks one fixes it in the same PR, whatever its size.

1. Never push to the default branch and never force-push. Work on `hl/<task number>-<slug>` branches (for example `hl/101-package-scaffold`) and merge through a PR.
2. GitHub access in `src/` uses the REST API only. Never GraphQL: cloud sessions block it. (`planning/scripts/project.mjs` is Son's planning tool and is the one exception.)
3. The core (`src/core/`) does fixed steps only. It never calls a model and never depends on an agent.
4. Every change to code in `src/` has tests. A task with no `src/` code (tooling, config, docs) proves itself with command or run proofs instead. Tests never call real external services (GitHub, npm, a model). Use the fake GitHub from the tests folder.
5. The built-in never-rules: never change repo settings, branch protection or secrets; never push tags or publish releases; never publish to npm; never touch another repo; never edit issue text you did not write; never put a real token in any file.
6. TypeScript in strict mode, ES modules, Node 20 or newer.
7. Write in Son's style: short sentences, plain words, the main point first, no filler, no emoji. This covers docs, comments, commit messages, PR text and issue text.
8. Never edit anything under `planning/`, `hydraloop.yaml`, `.hydraloop/LOOP.md` or `.hydraloop/ROUTINE.md` in a task PR. Son changes them in his own PR.

## 1b. Never list (hydraloop.yaml)

- edit anything under planning/, or the project board, in a task PR
- use GraphQL in src/ (REST only; planning/scripts/project.mjs is Son's tool)
- publish to npm

For this task: `src/core/ids.ts` stays pure. It reads no file, no env, no network and no clock. The tests call only these functions; no test reaches GitHub, npm or a model.

## 2. Conventions

- `CLAUDE.md` "Build and test": `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, plus `cd planning && npm ci && npm run check`.
- `CONTRIBUTING.md`: Prettier and ESLint; a fixed step with one right answer goes in `src/core/`.
- `docs/architecture.md`: the core list names each module today; the "Planned" line names what is left. This task updates both.
- Owner paths (`merge.owner_paths`): this task touches none.
- Guard paths (`guard_paths`): this task touches none.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. A branch name, a spec path and a PR title have one right answer, so they are core code.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-075 the task ID format and `formatTaskId`, `parseTaskId`, `taskTitle`. This task builds on it and does not change it.
- D-073 `hydraloop push`: the branch prefix is `branch`, else `id` in lower case. `branchFor` uses the same rule. Push is not changed.
- D-025 the spec folder is `.hydraloop/specs/<ID>/`. `specDir` builds it.
- D-040, D-049, D-062: wrong arguments throw a `TypeError` with a fixed message that never echoes a value.
- Pending in open task PRs: none (no other task PR is open).
- Draft in this PR (`decisions.md`): the branch name, spec folder and PR title forms.

## 5. Memory (.hydraloop/memory/)

Applied:
- `markers/ascii-login-fold.md` "Compare GitHub logins by folding only A-Z, never with toLowerCase". The slug folds only A to Z, after the text is ASCII. Item 2 tests the Kelvin sign and a dotted capital I.
- `markers/null-prototype-table.md` "A table keyed by text from GitHub needs a null prototype and a fixed error message". The fold table is a `Map`, keyed by title characters, so `__proto__` or `toString` in a title reads nothing. No message echoes a value (item 7).
- `github/fixed-errors-cover-proxy-traps.md` "A read that throws must cover the object check and own-key check". `branchFor` and `prTitle` put the object check and the reads in one `try`; item 7 names a getter, a Proxy and a revoked Proxy.
- `cli/fold-lines-linear.md` and `never/remember-a-failed-scan.md`: scope `src/core/`. No backtracking regex reads a title, no look-ahead scan, and item 8 tests long input with a time limit.
- `tooling/format-and-lint-before-commit.md`: run `npm run format` and `npm run lint` before each commit of code.
- `tooling/stub-params-left-out.md`: no `_` names for unused parameters.
- `shape/diff-scope-allows-memory.md`: item 12 allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: if the tester's notes change the spec, the tester gets the changed lines before the review.
- `review/parallel-reviewers-one-worktree.md`: reviewers are told `node_modules` is installed and not to run `npm ci`.
- `docs/draft-decisions-from-plan.md`: the draft row states only what this PR builds and cites story 2.5, epic E5 and D-073.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`: every entry scoped to `.hydraloop/specs/`, `src/`, `src/core/`, `test/` or `docs/` is listed here.

Read, not applied:
- `tooling/escape-line-separators.md`: scope `src/`, `test/`. The tests write control characters as `\u` or `\n` escapes; the builder scans the files for real ones after each write.
- `tooling/widening-breaks-test-casts.md`: scope `src/`, `test/`. Applies only if a review asks to widen a parameter type an approved test casts.
- `github/cap-followed-links.md`, `github/writes-may-have-run.md`, `github/comment-time-rule.md`, `github/mark-ready-rest.md`, `github/add-label-creates-it.md`, `github/blocked-by-rest-facts.md`, `github/dependency-summary-counts.md`, `github/rest-only.md`: scope `src/core/github/` or `src/core/`; this task makes no GitHub call.
- `cli/execfile-message-holds-stderr.md`: scope `src/core/`; no child process.
- `review/approve-after-last-review-round.md`: only if the last review round finds blockers.
- `docs/rule-needs-a-decision.md`, `docs/word-checks-need-a-name-match.md`, `docs/fix-reader-findings-by-cutting.md`: scope `docs/`. The doc line states only what the code does, backed by the draft decision. Item 10 greps the name `branchFor` and the `Planned:` line start.
- `config/name-kind-messages.md`, `config/live-check-own-command.md`, `markers/read-rule-and-every-epic.md`, `docs/reader-run-last.md`, `ci/probe-pins-the-file.md`, `npm/npx-no-swallows-name.md`, `npm/tmpdir-compile-cache.md`, `shape/pin-retry-edges-in-spec.md`, `shape/object-object-step.md`, `never/deny-list-not-seen.md`: scope `.hydraloop/specs/` or `src/core/`, but about config kinds, fixtures, markers, README readers, CI probes, npx, temp folders, retries, `[object Object]` steps (the HL-218 steps read fine) and deny lists.
