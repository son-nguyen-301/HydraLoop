# Rules pack: HL-313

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
- `CONTRIBUTING.md`: tests live in `test/` in the same folders as `src/`. Prettier style (single quotes, no semicolons, width 100); run `npm run format` and `npm run lint` before each commit. A new choice or convention is a draft decision in `.hydraloop/specs/<ID>/decisions.md`. Tests never call a real outside service: pass a fake `fetch` and token, or use `FakeGitHub` (`test/support/fake-github.ts`). Never a real token in any file: use made-up values such as `test-token-1`. Approved acceptance tests do not change without a reason in the PR.
- `docs/architecture.md`: the "Core" client line says what the client does today. This task adds the count and `freshBlockers` to it.

## Principles

- P-001: fixed steps live in the core. "Which open issues block n" has one right answer, so the call lives in `src/core/github/`.

## Decisions in force that apply

- D-003: GitHub through REST only.
- D-008, D-009: errors and exit codes. A failed GitHub call is `GITHUB_ERROR`.
- D-052 to D-055: `request` and `paginate` are the one way the core calls GitHub. `paginate` does not change.
- D-056: the `GitHubClient` interface. This task adds `freshBlockers(number)`.
- D-057: types are plain readonly JSON with REST snake_case names. It names this task's field: `total_blocked_by` on `Issue`.
- D-058, D-062, D-064: answers are read through own keys; a misfit is a `GitHubApiError` with `tries: 0` and the fixed issue misfit message; a wrong argument is a `TypeError` with a fixed message, before the token is read.
- D-066: blocked-by calls live in `dependencies.ts` and take a `DependencyContext`. `freshBlockers` follows it.
- D-068: `FakeGitHub` implements `GitHubClient` and copies the real client's rules. It gets `freshBlockers` and the new field too. A read logs nothing in `writes`.
- D-069: the fake gives both counts through `blockedBySummary(n)`; `total_blocked_by` counts every blocker. Not changed.
- D-020, D-021: Prettier and ESLint config.
- No other open task PR, so no pending draft decisions.

## Guard path

`src/core/github/` is in `guard_paths`. Code review gets a second, security-only reviewer.

## Memory

The diff touches `src/core/github/` (`types.ts`, `rest-client.ts`, `dependencies.ts`, `client.ts`), `test/support/fake-github.ts`, `test/support/`, `test/core/github/`, `docs/architecture.md`, `.hydraloop/specs/HL-313/` and maybe `.hydraloop/memory/`. Each entry whose scope matches is listed (memory `review/spec-folder-scope-matches.md`).

Applied:

- `github/dependency-summary-counts.md`: `total_blocked_by` counts closed blockers, so the doc comment says it never means "ready", and `freshBlockers` gives only open blockers from the list.
- `github/blocked-by-rest-facts.md`: blockers may sit in another repo; `freshBlockers` keeps them as `listBlockedBy` gives them. The fake sits above HTTP.
- `github/rest-only.md`: REST only; `freshBlockers` reads through `paginate`.
- `github/fixed-errors-cover-proxy-traps.md`: the number check is on a primitive; answers are read through own keys; errors are fixed text and never echo a value.
- `markers/null-prototype-table.md` (scope `src/core/`): error messages are fixed and never echo a value from GitHub.
- `github/comment-time-rule.md` and `github/mark-ready-rest.md` (scope `test/fakes/`, the fake): the fake keeps the real rules: a PR item has no count, as on GitHub.
- `github/cap-followed-links.md`: `freshBlockers` uses `paginate`, which has the page cap. No new loop.
- `tooling/format-and-lint-before-commit.md`, `tooling/stub-params-left-out.md`, `tooling/escape-line-separators.md`, `tooling/widening-breaks-test-casts.md` (scope `src/`, `test/`): run format and lint before each commit; check for raw control characters after writing; a widened type can break test casts.
- `shape/diff-scope-allows-memory.md`: a "diff touches only" item allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: the spec names the old tests that change and why.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`, `review/parallel-reviewers-one-worktree.md`: rules pack scope; two reviewers in one worktree do not both run `npm ci`.

Read, not applied (scope matches, nothing to do here): `github/writes-may-have-run.md` (`freshBlockers` only reads), `github/add-label-creates-it.md`, `github/allow-line-ends-at-comment.md` (no scan), `github/fallback-on-exact-refusal.md` (no fallback: every error passes through), `github/combined-status-pending-empty.md` (CI), `shape/pin-retry-edges-in-spec.md` (no retry or wait), `shape/object-object-step.md` (the issue steps read fine), `markers/ascii-login-fold.md` (no login), `config/name-kind-messages.md`, `config/live-check-own-command.md`, `docs/word-checks-need-a-name-match.md`, `docs/draft-decisions-from-plan.md` (applied in spirit: the plan names the draft decisions), `docs/rule-needs-a-decision.md`, `docs/reader-run-last.md`, `docs/fix-reader-findings-by-cutting.md`, `markers/read-rule-and-every-epic.md`, `never/deny-list-not-seen.md`, `never/remember-a-failed-scan.md`, `cli/fold-lines-linear.md`, `cli/execfile-message-holds-stderr.md`, `config/nfkd-keeps-some-letters.md`, `ci/probe-pins-the-file.md`, `npm/npx-no-swallows-name.md`, `npm/tmpdir-compile-cache.md`, `review/approve-after-last-review-round.md`.
