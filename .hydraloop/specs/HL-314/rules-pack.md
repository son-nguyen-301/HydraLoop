# Rules pack: HL-314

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
- `docs/architecture.md`: the "Core" client line says what the client does today. This task adds the milestone calls to it.

## Principles

- P-001: fixed steps live in the core. "Which milestone is the current sprint" has one right answer, so the rule lives in `src/core/github/`.

## Decisions in force that apply

- D-002: planning mode is sprint; only the current sprint milestone counts. This task gives the rule that finds it (see investigation.md, "The rule question").
- D-003: GitHub through REST only.
- D-008, D-009: errors and exit codes. A failed GitHub call is `GITHUB_ERROR`.
- D-052 to D-055: `request` and `paginate` are the one way the core calls GitHub. They do not change.
- D-056: the `GitHubClient` interface. This task adds `listMilestones`, `currentMilestone` and `closeMilestone`.
- D-057: types are plain readonly JSON with REST snake_case names. `Milestone` exists; its keys do not change.
- D-058, D-062, D-064: answers are read through own keys; a misfit is a `GitHubApiError` with `tries: 0` and a fixed message; a wrong argument is a `TypeError` with a fixed message, before the token is read.
- D-066: calls in their own file take a context (repo and request options). The milestone calls follow it.
- D-068: `FakeGitHub` implements `GitHubClient` and copies the real client's rules. It gets the milestone calls; a read logs nothing in `writes`, a write logs `{ call, args }`.
- D-020, D-021: Prettier and ESLint config.
- No other open task PR, so no pending draft decisions.

## Guard path

`src/core/github/` is in `guard_paths`. Code review gets a second, security-only reviewer.

## Memory

The diff touches `src/core/github/` (`types.ts` doc comments, `milestones.ts`, `rest-client.ts`, `client.ts`), maybe `src/core/config/kinds.ts` (export the time zone check), `test/support/fake-github.ts`, `test/core/github/`, `test/support/`, `docs/architecture.md`, `.hydraloop/specs/HL-314/` and maybe `.hydraloop/memory/`. Each entry whose scope matches is listed (memory `review/spec-folder-scope-matches.md`).

Applied:

- `config/intl-varies.md`: the time zone check is the one the config kind uses, which rejects offsets (with `-`, `+` and U+2212) before it asks Intl. Today's date is built from `formatToParts`, not from a locale's text.
- `github/writes-may-have-run.md`: `closeMilestone` is a PATCH to a fixed state, so it is safe to repeat and may be retried on a 5xx.
- `github/rest-only.md`: REST only; the list reads through `paginate`.
- `github/cap-followed-links.md`: the list uses `paginate`, which has the page cap. No new loop.
- `github/fixed-errors-cover-proxy-traps.md`: argument checks read own keys inside try; a read that throws gives the fixed message; errors never echo a value.
- `markers/null-prototype-table.md` (scope `src/core/`): error messages are fixed and never echo a value from GitHub.
- `github/comment-time-rule.md`, `github/mark-ready-rest.md` (scope `test/fakes/`, the fake): the fake keeps the real rules and uses the same `pickCurrentMilestone`.
- `tooling/format-and-lint-before-commit.md`, `tooling/stub-params-left-out.md`, `tooling/escape-line-separators.md`, `tooling/widening-breaks-test-casts.md`: format and lint before each commit; no raw control characters; a stub leaves out unused params; a widened type can break test casts.
- `shape/diff-scope-allows-memory.md`: the "diff touches only" item allows `.hydraloop/memory/`.
- `shape/new-field-old-tests-list.md`: no field is added to a shared type. New calls on `GitHubClient` break the old interface key tests: `test/core/github/client-types.test.ts` (and any test that lists the client's methods) gets the three names.
- `shape/tests-follow-spec-edits.md`: when the spec changes after the tester runs, the tests go back first.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`, `review/parallel-reviewers-one-worktree.md`: rules pack scope; two reviewers in one worktree do not both run `npm ci`.

Read, not applied (scope matches, nothing to do here): `github/add-label-creates-it.md`, `github/allow-line-ends-at-comment.md`, `github/blocked-by-rest-facts.md`, `github/dependency-summary-counts.md`, `github/fallback-on-exact-refusal.md` (no fallback: every error passes through), `github/combined-status-pending-empty.md`, `shape/pin-retry-edges-in-spec.md` (no new retry), `shape/object-object-step.md` (the issue steps read fine), `markers/ascii-login-fold.md`, `config/name-kind-messages.md`, `config/live-check-own-command.md`, `config/string-kinds.md`, `config/zod-issue-internals.md`, `docs/draft-decisions-from-plan.md` (applied in spirit: the plan names the draft decisions), `docs/rule-needs-a-decision.md`, `docs/word-checks-need-a-name-match.md`, `review/approve-after-last-review-round.md`.
