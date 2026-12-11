# Rules pack: HL-302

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
- `CONTRIBUTING.md`: tests live in `test/` in the same folders as `src/`. Prettier style (single quotes, no semicolons, width 100); run `npm run format` and `npm run lint` before each commit. A new choice or convention is a draft decision in `.hydraloop/specs/<ID>/decisions.md`. Tests never call a real outside service: pass in a fake (here a fake `fetch`, `sleep`, `now` and token). Never a real token in any file, tests included: use made-up values such as `test-token-1`.
- `docs/architecture.md`: the core lives in `src/core/` and lists what it has today. A new core module is added to that list.

## Principles

- P-001: fixed steps live in the core. A GitHub call, its retries and its waits have one right answer, so they live in `src/core/github/`.

## Decisions in force that apply

- D-003: GitHub through REST only. This module calls `https://api.github.com` and nothing else.
- D-008, D-009: errors and exit codes. A failed GitHub call is `GITHUB_ERROR` (exit 21), one line.
- D-051 and `TokenOptions` in `src/core/github/token.ts`: the pattern of passing a dependency in, with the real one as the default. Here: `fetch`, `sleep`, `now`, the token and the logger.
- D-020 Prettier and ESLint config. D-021 the paths they skip.
- D-041: the log line and the one-line fold. Retries log at `debug`. Text from GitHub in an error is folded with `oneLine` (`src/core/one-line.ts`).
- D-051: `getToken()` and its no-token error. This task calls it and does not change it.
- No other open task PR, so no pending draft decisions.

## Guard path

`src/core/github/` is in `guard_paths`. Code review gets a second, security-only reviewer.

## Memory

The diff touches `src/core/github/`, `src/core/index.ts`, `docs/architecture.md`, `test/core/github/`, `.hydraloop/specs/HL-302/` and maybe `.hydraloop/memory/`. Each entry whose scope matches one of these is listed (memory `review/spec-folder-scope-matches.md`).

Applied:

- `github/rest-only.md` (scope `src/core/github/`): REST only, never GraphQL. Also: GitHub can answer a write with "Something went wrong" and still apply it, so a retry must check whether the first try worked. This is why a POST is not retried on a 5xx or a network error unless the caller says it is safe.
- `cli/fold-lines-linear.md` (scope `src/core/`): GitHub's message in an error is folded with `oneLine`, which is linear.
- `markers/null-prototype-table.md` (scope `src/core/`): GitHub's error body is read with an own-key check, never through the prototype, and any table keyed by a caller's text (the methods) is a `Set`. Errors that report a bad argument use a fixed message that does not echo it.
- `tooling/format-and-lint-before-commit.md` (scope `src/`, `test/`): format and lint before each commit.
- `tooling/escape-line-separators.md` (scope `src/`, `test/`): each new file is scanned for real control characters after it is written.
- `tooling/widening-breaks-test-casts.md` (scope `src/`, `test/`): before a type an approved test casts is changed, grep the tests for it.
- `review/parallel-reviewers-one-worktree.md`: the two code reviewers share one worktree, so neither runs `npm ci`.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`: this list.
- `shape/diff-scope-allows-memory.md`: the diff-scope item allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: tester notes that change the spec go back to the tester before the review.
- `docs/draft-decisions-from-plan.md`, `docs/rule-needs-a-decision.md`: the new line in `docs/architecture.md` and the draft decision rows state only what the code does, with the source of each reason.
- `review/approve-after-last-review-round.md`: only if blockers are still open after round 3. Then ask Son with option (a) approve as fixed.

Read, not applied (scope matches, but the task has no such code or step):

- `markers/ascii-login-fold.md` (scope `src/core/`): no login is compared.
- `never/remember-a-failed-scan.md` (scope `src/core/`): no scan looks ahead for a close.
- `ci/probe-pins-the-file.md` (scope `.hydraloop/specs/`): no CI fail probe.
- `config/live-check-own-command.md` (scope `.hydraloop/specs/`): no live check and no fixture.
- `config/name-kind-messages.md` (scope `.hydraloop/specs/`): no config value kind is added.
- `docs/fix-reader-findings-by-cutting.md`, `docs/reader-run-last.md` (scope `.hydraloop/specs/`, `docs/`): no README change and no reader agent.
- `docs/word-checks-need-a-name-match.md` (scope `.hydraloop/specs/`, `docs/`): no doc proof checks a name.
- `markers/read-rule-and-every-epic.md` (scope `.hydraloop/specs/`): no marker is designed.
- `never/deny-list-not-seen.md` (scope `.hydraloop/specs/`): no deny-list checker.
- `npm/npx-no-swallows-name.md` (scope `.hydraloop/specs/`): no proof runs `npx --no`.
