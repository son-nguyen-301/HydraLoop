# Rules pack: HL-219

Built by run 20261212-0416-cb36. The builder, the tester and the reviewers get this same pack.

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

For this task: `src/core/next-id.ts` talks to GitHub only through the `GitHubClient` interface it is given. It reads no file, no env, no token and no clock. The tests use `FakeGitHub` and stub clients; no test reaches GitHub, npm or a model.

## 2. Conventions

- `CLAUDE.md` "Build and test": `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, plus `cd planning && npm ci && npm run check`.
- `CONTRIBUTING.md`: Prettier and ESLint; a fixed step with one right answer goes in `src/core/`. Wrong arguments in the core are a `TypeError` with a fixed message, as in `ids.ts` (D-075, D-076); `HydraError` is for expected stops.
- `docs/architecture.md`: the core list names each module today; the "Planned" line names what is left. This task updates both.
- Owner paths (`merge.owner_paths`): this task touches none.
- Guard paths (`guard_paths`): this task touches none (`src/core/github/` is read, not changed).

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. Numbering is named in P-001 as a fixed step, so `nextFreeId` is core code.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-075 the task ID format, `formatTaskId` and `parseTaskId`. This task uses them and does not change them.
- D-076 branch names, spec folders and PR titles. Not changed.
- D-056 `GitHubClient`, the one interface for the core's GitHub calls. D-058 `listIssues` reads every page and drops PRs. D-062 `listPullRequests` reads every page. D-055 `paginate` stops after 1000 pages.
- D-068 `FakeGitHub` is the in-memory client for tests.
- D-003 REST only.
- D-040, D-049, D-062: wrong arguments throw a `TypeError` with a fixed message that never echoes a value.
- Pending in open task PRs: none (no other task PR is open).
- Draft in this PR (`decisions.md`): the next free ID rule.

## 5. Memory (.hydraloop/memory/)

Every entry whose scope matches a path this task touches (`src/`, `src/core/`, `test/`, `docs/`, `.hydraloop/specs/`, review, shape) is listed, as applied or read, not applied.

Applied:
- `github/fixed-errors-cover-proxy-traps.md` "A read that throws must cover the object check and own-key check". The `gh` and `config` checks put the object check and the reads in one `try`; item 8 names a getter, a Proxy and a revoked Proxy.
- `cli/fold-lines-linear.md` and `never/remember-a-failed-scan.md`: scope `src/core/`. One pass over the items, `parseTaskId` is linear, no look-ahead scan; item 9 tests long input with a time limit.
- `github/cap-followed-links.md`: scope `src/core/`. `nextFreeId` follows no links itself; each list call goes through `paginate`, which has the 1000-page cap.
- `github/writes-may-have-run.md` and `github/rest-only.md`: `nextFreeId` makes reads only, through the client.
- `tooling/format-and-lint-before-commit.md`: run `npm run format` and `npm run lint` before each commit of code.
- `tooling/stub-params-left-out.md`: stub clients in the tests leave out unused parameters; no `_` names.
- `tooling/widening-breaks-test-casts.md`: before a review nit changes a type an approved test casts, grep the tests.
- `shape/diff-scope-allows-memory.md`: item 13 allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: if the tester's notes change the spec, the tester gets the changed lines before the review.
- `review/parallel-reviewers-one-worktree.md`: reviewers are told `node_modules` is installed and not to run `npm ci`.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`: this list.
- `docs/draft-decisions-from-plan.md`: the draft row states only what this PR builds and cites story 2.5 and HL-219.
- `docs/word-checks-need-a-name-match.md`: item 11 greps `` `nextFreeId` `` with its backticks and the `Planned:` line start.
- `docs/rule-needs-a-decision.md`: the doc line states only what the code does, backed by the draft decision.

Read, not applied:
- `tooling/escape-line-separators.md`: scope `src/`, `test/`. Applies only if a test writes U+2028 or U+2029; the builder scans for real ones after each write.
- `markers/null-prototype-table.md`, `markers/ascii-login-fold.md`: scope `src/core/`. No table keyed by GitHub text and no case fold: the max is a number.
- `config/nfkd-keeps-some-letters.md`: scope `src/core/`; no slug here.
- `cli/execfile-message-holds-stderr.md`: scope `src/core/`; no child process.
- `github/blocked-by-rest-facts.md`, `github/dependency-summary-counts.md`: scope `test/support/`; this task does not change the fake.
- `review/approve-after-last-review-round.md` (qa, fresh to 2027-03-11): only if the last review round finds blockers.
- `docs/fix-reader-findings-by-cutting.md`: only if a reviewer flags the doc line.
- `config/name-kind-messages.md`, `config/live-check-own-command.md`, `markers/read-rule-and-every-epic.md`, `docs/reader-run-last.md`, `ci/probe-pins-the-file.md`, `npm/npx-no-swallows-name.md`, `npm/tmpdir-compile-cache.md`, `shape/pin-retry-edges-in-spec.md`, `shape/object-object-step.md`, `never/deny-list-not-seen.md`: scope `.hydraloop/specs/` or `src/core/`, but about config kinds, fixtures, markers, README readers, CI probes, npx, temp folders, retries, `[object Object]` steps (the HL-219 steps read fine) and deny lists.
