# Rules pack: HL-316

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
- `CONTRIBUTING.md`: tests live in `test/`. Vitest picks up every `test/**/*.test.ts`. Test what the code does, not how. Prettier style (single quotes, no semicolons, width 100); run `npm run format` and `npm run lint` before each commit. To turn a lint rule off, do it on one line with a reason. A new choice or convention is a draft decision in `.hydraloop/specs/<ID>/decisions.md`. Never a real token in any file. Approved acceptance tests do not change without a reason in the PR and the code reviewer's OK.
- `docs/architecture.md`: describes `src/`. This task adds no `src/` code, so it does not change.

## Principles

- P-001: fixed steps live in the core. Not touched: the fake is test code. It must not hold a rule the core needs; it only copies GitHub's and the client's rules.

## Decisions in force that apply

- D-003: GitHub through REST only. The fake calls no network at all.
- D-008, D-009: error codes. A failed GitHub call is `GITHUB_ERROR`; a guard refusal is `USAGE`.
- D-020, D-021: Prettier and ESLint config; `test/` is linted with the type-checked rules.
- D-054: `GitHubApiError` and its message form `GitHub answered <status> to <METHOD> <path>: <message>.`
- D-056: `GitHubClient`; the fake (HL-316) implements it.
- D-057: the data types. Frozen plain data. Not changed.
- D-058: the issue calls: `listIssues` drops PRs, filters by state (default open), labels and milestone, keeps GitHub's order.
- D-059, D-065: the `updateIssue` and `updateComment` guards.
- D-060, D-061: the label calls and `HYDRALOOP_LABELS`. `removeLabel` takes a 404 as ok; `ensureLabels` folds only A-Z and never changes a label.
- D-062, D-063: the PR calls, `markReady` refusing a draft, the 405 and 409 merge errors.
- D-064: `listComments` sorts oldest first.
- D-066, D-067: the blocked-by calls; a repeat add or remove is ok.
- No other open task PR, so no pending draft decisions.

## Guard path

The diff touches no path in `guard_paths` (`test/support/` is not one). Code review gets one reviewer.

## Memory

The diff touches `test/support/` (new), `CONTRIBUTING.md` (one line), `.hydraloop/specs/HL-316/` and maybe `.hydraloop/memory/`. Each entry whose scope matches one of these, or names the fake (`test/fakes/`, the old name for this folder), is listed (memory `review/spec-folder-scope-matches.md`).

Applied:

- `github/comment-time-rule.md` (scope `test/fakes/`): every time the fake gives is ISO UTC, like `2026-12-11T10:00:00Z`.
- `github/mark-ready-rest.md` (scope `test/fakes/`): `markReady` on a draft rejects the same way the real client does.
- `github/blocked-by-rest-facts.md` (scope `test/fakes/`): links go by issue; a repeat add is ok. The entry says the fake must answer a repeat add with 422 and a missing link with 404. The fake sits above HTTP: it implements the client contract, where those answers end as "ok" after the read back (D-067). So the fake resolves both, as the real client does. The 422 and 404 read back paths stay tested with a fake `fetch` in `test/core/github/dependencies.test.ts`.
- `github/add-label-creates-it.md` (topic labels): adding a label the repo does not have creates it with GitHub's default color, in `addLabels`, `createIssue` and `updateIssue`.
- `markers/ascii-login-fold.md` (topic logins): the guards and label names fold only A-Z.
- `tooling/format-and-lint-before-commit.md` (scope `test/`): format and lint before each commit.
- `tooling/escape-line-separators.md` (scope `test/`): each new file is scanned for real control characters after it is written.
- `tooling/stub-params-left-out.md` (scope `test/`, `.hydraloop/specs/`): no `_` names for unused parameters; leave them out.
- `shape/tests-follow-spec-edits.md` (scope `test/`): tester notes that change the spec go back to the tester before the review.
- `shape/diff-scope-allows-memory.md`: a diff-scope item allows `.hydraloop/memory/`.
- `shape/pin-retry-edges-in-spec.md`: no retries here, but the spec pins each error's class, code, status, method, path, tries and message.
- `docs/rule-needs-a-decision.md` (scope `CONTRIBUTING.md`): the one changed line states a rule hard rule 4 already makes.
- `docs/fix-reader-findings-by-cutting.md` (scope `CONTRIBUTING.md`): a doc finding is fixed by cutting, not by a new claim.
- `docs/draft-decisions-from-plan.md`: the draft decision states only what the code does.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`: this list.
- `review/parallel-reviewers-one-worktree.md`: reviewers do not run `npm ci`.
- `review/approve-after-last-review-round.md` (qa, captured 2026-12-11, fresh): only if blockers are still open after round 3.

Read, not applied (scope matches, but the task has no such code or step):

- `github/writes-may-have-run.md`, `github/rest-only.md`, `github/cap-followed-links.md`, `github/fixed-errors-cover-proxy-traps.md`: about `src/core/github/` requests and argument reads. The fake sends nothing and does not copy the deep argument checks.
- `tooling/widening-breaks-test-casts.md` (scope `test/`): no `src/` type changes.
- `ci/probe-pins-the-file.md` (scope `.hydraloop/specs/`): no CI fail probe.
- `config/live-check-own-command.md`, `config/name-kind-messages.md` (scope `.hydraloop/specs/`): no live check, no fixture, no config kind.
- `docs/reader-run-last.md`, `docs/word-checks-need-a-name-match.md` (scope `.hydraloop/specs/`): no README change, no doc proof on a name.
- `markers/read-rule-and-every-epic.md` (scope `.hydraloop/specs/`): no marker is designed.
- `never/deny-list-not-seen.md` (scope `.hydraloop/specs/`): no deny-list checker.
- `npm/npx-no-swallows-name.md` (scope `.hydraloop/specs/`): no proof runs `npx --no`.
