# Rules pack: HL-317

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
- `CONTRIBUTING.md`: Prettier style (single quotes, no semicolons, width 100); run `npm run format` and `npm run lint` before each commit. A new choice or convention is a draft decision in `.hydraloop/specs/<ID>/decisions.md`. Tests never call a real outside service: use `FakeGitHub` (`test/support/fake-github.ts`). Never a real token in any file. Approved acceptance tests do not change without a reason in the PR.
- `docs/architecture.md`: covers `src/` only. This task adds nothing in `src/`, so it does not change.

## Principles

- P-001 (paths `src/`): not touched. The builder is test support.

## Decisions in force that apply

- D-068, D-069, D-082: `FakeGitHub` copies the real rules; seed calls log nothing in `writes`; D-082 names this task: a scene can set up a red check by name.
- D-075, D-076: task IDs and the task title form `<id> - <title>`.
- The marker format (HL-211, `src/core/markers/`): markers come from `writeMarker`.
- D-020, D-021: Prettier and ESLint config.
- No other open task PR, so no pending draft decisions.

## Guard path

The diff touches no path in `guard_paths`. One code reviewer.

## Memory

The diff touches `test/support/scene.ts`, `test/support/scene.test.ts`, `.hydraloop/specs/HL-317/` and maybe `.hydraloop/memory/`. Each entry whose scope matches is listed (memory `review/spec-folder-scope-matches.md`).

Applied:

- `github/comment-time-rule.md` (scope `test/fakes/`, the fake and any scene builder): every comment time the builder sets is strict ISO UTC, such as `2026-12-11T10:00:00Z`, so marker queries see it.
- `github/dependency-summary-counts.md` (scope `test/support/`): a test that checks blocked-by counts uses `blockedBySummary`, and counts open PRs too when it works out a count by hand.
- `github/blocked-by-rest-facts.md` (scope `test/support/`): links are seeded through `seedBlockedBy`; the builder adds no rule of its own.
- `tooling/format-and-lint-before-commit.md`, `tooling/stub-params-left-out.md`, `tooling/escape-line-separators.md`, `tooling/widening-breaks-test-casts.md` (scope `test/`): format and lint before each commit; no raw control characters.
- `shape/diff-scope-allows-memory.md`: any "diff touches only" item allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: when the spec changes after the tester runs, the tests go back first.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`, `review/parallel-reviewers-one-worktree.md`, `review/reviewer-scratch-folders.md`: rules pack scope; a reviewer does not run `npm ci` in a shared worktree and writes to its own scratch folder.

Read, not applied (scope matches, nothing to do here): `github/allow-line-ends-at-comment.md` (no scan), `shape/new-field-old-tests-list.md` (no field added to a shared type), `shape/object-object-step.md` (the issue steps read fine), `shape/pin-retry-edges-in-spec.md` (no retry), `ci/probe-pins-the-file.md` (no CI probe), `config/live-check-own-command.md`, `config/name-kind-messages.md` (no value kind), `docs/draft-decisions-from-plan.md` (applied in spirit: the draft decision states only what the code does), `docs/fix-reader-findings-by-cutting.md`, `docs/reader-run-last.md`, `docs/word-checks-need-a-name-match.md` (no doc change), `markers/read-rule-and-every-epic.md` (no marker change), `never/deny-list-not-seen.md`, `npm/npx-no-swallows-name.md`, `npm/tmpdir-compile-cache.md`, `github/fixed-errors-cover-proxy-traps.md` (scope `src/core/`; the builder takes typed input from tests), `review/approve-after-last-review-round.md`.
