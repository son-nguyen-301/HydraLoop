# Rules pack: HL-301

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
- `CONTRIBUTING.md`: tests live in `test/` in the same folders as `src/`. Prettier style (single quotes, no semicolons, width 100); run `npm run format` and `npm run lint` before each commit. A new choice or convention is a draft decision in `.hydraloop/specs/<ID>/decisions.md`. Tests never call a real outside service: pass in a fake. Never a real token in any file, tests included: use made-up values such as `test-token-1`.
- `docs/architecture.md`: the core lives in `src/core/` and lists what it has today. A new core module is added to that list.

## Principles

- P-001: fixed steps live in the core. Finding the token has one right answer, so it lives in `src/core/github/`.

## Decisions in force that apply

- D-003: GitHub through REST only. `gh auth token` reads gh's local login; it is not a GitHub API call.
- D-008, D-009: errors and exit codes. No token is `GITHUB_ERROR` (exit 21), one line.
- D-017: `Env` and the pattern of passing env in, with `process.env` as the default.
- D-020 Prettier and ESLint config. D-021 the paths they skip.
- No other open task PR, so no pending draft decisions.

## Guard path

`src/core/github/` is in `guard_paths`. Code review gets a second, security-only reviewer.

## Memory

Applied:

- `github/rest-only.md` (scope `src/core/github/`): REST only, never GraphQL. This task makes no API call.
- `tooling/format-and-lint-before-commit.md`: format and lint before each commit.
- `review/parallel-reviewers-one-worktree.md`: the two reviewers share one worktree, so neither runs `npm ci`.
- `shape/diff-scope-allows-memory.md`: any diff-scope item allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: tester notes that change the spec go back to the tester before the review.

Read, not applied (scope `src/core/` matches, but the task has no such code):

- `cli/fold-lines-linear.md`: no text is folded to one line here.
- `markers/ascii-login-fold.md`: no login is compared.
- `markers/null-prototype-table.md`: no table is keyed by text from GitHub.
- `never/remember-a-failed-scan.md`: no scan looks ahead.
- `tooling/escape-line-separators.md` (scope `src/`, `test/`): no file names U+2028 or U+2029. Each new file was scanned for control characters anyway.
- `tooling/widening-breaks-test-casts.md` (scope `src/`, `test/`): no type an approved test casts was widened.
- `docs/rule-needs-a-decision.md`, `docs/draft-decisions-from-plan.md` (scope `docs/`): the new line in `docs/architecture.md` is backed by the draft decision and the code, and the draft row states only what the code does.
- `docs/word-checks-need-a-name-match.md` (scope `docs/`): no doc proof checks a name.

Read, not applied (scope `.hydraloop/specs/` matches, but the task has no such step):

- `ci/probe-pins-the-file.md`: no CI fail probe ran.
- `config/live-check-own-command.md`: no live check and no fixture.
- `config/name-kind-messages.md`: no config value kind is added.
- `docs/fix-reader-findings-by-cutting.md`, `docs/reader-run-last.md`: no README change and no reader agent.
- `markers/read-rule-and-every-epic.md`: no marker is designed.
- `never/deny-list-not-seen.md`: no deny-list checker.
- `npm/npx-no-swallows-name.md`: no proof runs `npx --no`.
- `review/approve-after-last-review-round.md`: applies only if blockers are still open after round 3. Then ask Son with option (a) approve as fixed.
- `review/memory-scope-wording.md`: applied in review round 2: each matching entry is listed here.
