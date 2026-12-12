# Rules pack: HL-304

Built by run 20261212-0553-7691. The builder, the tester and the reviewers get this same pack.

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

For this task: the scanner and the test read local files only. No test reaches GitHub, npm or a model. A test that writes files writes them in a temp folder from `os.tmpdir()` and removes it, never under `src/`.

## 2. Conventions

- `CLAUDE.md` "Build and test": `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, plus `cd planning && npm ci && npm run check`.
- `CONTRIBUTING.md`: Prettier (single quotes, no semicolons, width 100) and ESLint type-checked rules on `src/` and `test/`.
- `docs/architecture.md`: line 38 states the REST-only rule. This task names the test there.
- Owner paths (`merge.owner_paths`): this task touches none.
- Guard paths (`guard_paths`): `src/core/never/` (comment edits in `check.ts`). A second, security-only reviewer runs in review.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. This task adds no core code; it only changes three comments.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-003 runs use `gh api` (REST). Never `gh issue`, `gh pr` or GraphQL. This task checks it in `src/`.
- D-020, D-021 Prettier and ESLint; D-006 `tsconfig.test.json` type-checks `test/`.
- D-046 the built-in never-rules that `src/core/never/check.ts` checks. Its behaviour does not change; only three comments do.
- Pending in open task PRs: none (no other task PR is open).
- Draft in this PR (`decisions.md`): the scan rule.

## 5. Memory (.hydraloop/memory/)

Every entry whose scope matches a path this task touches (`src/core/never/`, `src/core/`, `test/support/`, `test/`, `docs/`, `.hydraloop/specs/`, review, shape) is listed, as applied or read, not applied.

Applied:
- `github/rest-only.md`: `gh issue`, `gh pr` and GraphQL are blocked in cloud sessions. This is the rule the test checks.
- `never/deny-list-not-seen.md`: the scan is a deny-list. Its "does not see" list is in `investigation.md`, the spec and the module comment; reviewers are told not to report a case of a listed kind.
- `tooling/format-and-lint-before-commit.md`: run `npm run format` and `npm run lint` before each commit of code.
- `tooling/escape-line-separators.md`: after each write, scan the new files for real U+2028, U+2029 and other control characters.
- `shape/diff-scope-allows-memory.md`: the diff-scope item allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: if the tester's notes change the spec, the tester gets the changed lines before the review.
- `review/parallel-reviewers-one-worktree.md`: the two reviewers are told `node_modules` is installed and not to run `npm ci`.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`: this list.
- `docs/draft-decisions-from-plan.md`: the draft row states only what this PR builds.
- `docs/word-checks-need-a-name-match.md`: the doc proof greps the test path, not a bare word.
- `docs/rule-needs-a-decision.md`: the doc line is backed by D-003 and the draft decision.

Read, not applied:
- `never/read-args-like-the-tool.md`, `never/hard-rules-vs-story.md`, `cli/full-refspec-for-branches.md`: scope `src/core/never/`. This task does not change how the checker reads commands.
- `never/remember-a-failed-scan.md`, `cli/fold-lines-linear.md`: scope `src/core/`. The scan is one regex test per line, with no look-ahead for a close.
- `github/blocked-by-rest-facts.md`, `github/dependency-summary-counts.md`: scope `test/support/`; this task does not change the fake.
- `review/approve-after-last-review-round.md` (qa, fresh to 2027-03-11): only if the last review round finds blockers.
- `docs/fix-reader-findings-by-cutting.md`: only if a reviewer flags the doc line.
- `markers/null-prototype-table.md`, `markers/ascii-login-fold.md`, `config/nfkd-keeps-some-letters.md`, `cli/execfile-message-holds-stderr.md`, `github/cap-followed-links.md`, `github/fixed-errors-cover-proxy-traps.md`, `github/writes-may-have-run.md`: scope `src/core/`, but about tables, logins, slugs, child processes, links, argument checks and writes. None is here.
- `config/name-kind-messages.md`, `config/live-check-own-command.md`, `markers/read-rule-and-every-epic.md`, `docs/reader-run-last.md`, `ci/probe-pins-the-file.md`, `npm/npx-no-swallows-name.md`, `npm/tmpdir-compile-cache.md`, `shape/pin-retry-edges-in-spec.md`, `shape/object-object-step.md`: scope `.hydraloop/specs/`, but about config kinds, fixtures, markers, README readers, CI probes, npx, temp folder checks, retries and `[object Object]` steps.
