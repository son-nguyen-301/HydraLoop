# Rules pack: HL-217

Built by run 20261212-0339-14dd. The builder, the tester and the reviewers get this same pack.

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

For this task: `src/core/ids.ts` is pure. It reads no file, no env, no network and no clock. The tests call only these functions; no test reaches GitHub, npm or a model.

## 2. Conventions

- `CLAUDE.md` "Build and test": `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, plus `cd planning && npm ci && npm run check`.
- `CONTRIBUTING.md`: Prettier and ESLint; a fixed step with one right answer goes in `src/core/`.
- `docs/architecture.md`: the core list names each module today; the "Planned" line names what is left. This task updates both.
- Owner paths (`merge.owner_paths`): this task touches none.
- Guard paths (`guard_paths`): this task touches none.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. Reading and writing an ID has one right answer, so it is core code.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-025 the spec folder is `.hydraloop/specs/<ID>/` (the ID this task formats).
- D-040 `newRunId`: a pure core module, fixed `TypeError` messages that never echo a value. D-049 and D-062 do the same for wrong arguments.
- D-073 `hydraloop push`: the branch prefix is `branch`, else `id` in lower case. HL-218 builds branch names from the ID; this task does not change push.
- Pending in open task PRs: none (no other task PR is open).
- Draft in this PR (`decisions.md`): the task ID format and the three functions.

## 5. Memory (.hydraloop/memory/)

Applied:
- `cli/fold-lines-linear.md` "Fold a one-line message by splitting on line breaks, and blank control characters". The parser reads by hand, with no backtracking regex, and item 6 tests long input with a time limit. `taskTitle` refuses line breaks and control characters, U+0085, U+2028 and U+2029 included.
- `markers/null-prototype-table.md` "A table keyed by text from GitHub needs a null prototype and a fixed error message". No table here, but the fixed messages part holds: no message echoes a value (item 5).
- `github/fixed-errors-cover-proxy-traps.md` "A read that throws must cover the object check and own-key check". The arguments are primitives checked with `typeof` only, so no trap runs; a `String` object and a plain object are refused (item 5).
- `tooling/format-and-lint-before-commit.md`: run `npm run format` and `npm run lint` before each commit of code.
- `tooling/stub-params-left-out.md`: no `_` names for unused parameters.
- `shape/diff-scope-allows-memory.md`: the diff-scope item allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: if the tester's notes change the spec, the tester gets the changed lines before the review.
- `review/parallel-reviewers-one-worktree.md`: reviewers are told `node_modules` is installed and not to run `npm ci`.
- `docs/draft-decisions-from-plan.md`: the draft row states only what this PR builds and cites story 2.5, HL-217 and LOOP.md section 0.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`: every entry scoped to `.hydraloop/specs/`, `src/`, `src/core/` or `test/` is listed here.

Read, not applied:
- `tooling/escape-line-separators.md`: scope `src/`, `test/`. The test writes U+2028 and U+0085 as `\u` escapes; the builder checks they stay escapes after the file write.
- `tooling/widening-breaks-test-casts.md`: scope `src/`, `test/`. Applies only if a review asks to widen a parameter type an approved test casts.
- `markers/ascii-login-fold.md`: scope `src/core/`. No login is compared here. The prefix match is exact, so no case fold is used.
- `github/cap-followed-links.md`, `github/writes-may-have-run.md`, `github/comment-time-rule.md`, `github/mark-ready-rest.md`, `github/add-label-creates-it.md`, `github/blocked-by-rest-facts.md`, `github/dependency-summary-counts.md`, `github/rest-only.md`: scope `src/core/github/` or `src/core/`; this task makes no GitHub call.
- `never/remember-a-failed-scan.md`: scope `src/core/`; the parser has no look-ahead for a close, it reads each character once.
- `cli/execfile-message-holds-stderr.md`: scope `src/core/`; no child process.
- `review/approve-after-last-review-round.md`: only if the last review round finds blockers.
- `config/name-kind-messages.md`, `config/live-check-own-command.md`, `markers/read-rule-and-every-epic.md`, `docs/word-checks-need-a-name-match.md`, `docs/reader-run-last.md`, `docs/fix-reader-findings-by-cutting.md`, `ci/probe-pins-the-file.md`, `npm/npx-no-swallows-name.md`, `npm/tmpdir-compile-cache.md`, `shape/pin-retry-edges-in-spec.md`, `never/deny-list-not-seen.md`: scope `.hydraloop/specs/` or `src/core/`, but about config kinds, fixtures, markers, doc word checks, README readers, CI probes, npx, temp folders, retries and deny lists. `docs/word-checks-need-a-name-match.md` still holds for item 8: the grep matches the path `src/core/ids.ts` exactly.
