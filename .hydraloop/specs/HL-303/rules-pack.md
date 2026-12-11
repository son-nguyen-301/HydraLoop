# Rules pack: HL-303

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
- `docs/architecture.md`: the core lives in `src/core/`; the "Core" list says what each module does today. This task changes the line for `request.ts`.

## Principles

- P-001: fixed steps live in the core. Following page links has one right answer, so it lives in `src/core/github/`.

## Decisions in force that apply

- D-003: GitHub through REST only.
- D-008, D-009: errors and exit codes. A failed GitHub call is `GITHUB_ERROR` (exit 21).
- D-041: the log line. This task adds no log line of its own.
- D-051: `getToken()`. Not changed.
- D-052: `request` is the one way the core calls GitHub, only `https://api.github.com`, with the path rule. `paginate` calls `request` for every page and never calls `fetch` itself.
- D-053: retries and rate-limit waits. Each page call gets them through `request`, unchanged.
- D-054: `GitHubApiError` and its fields. A page error from `request` passes through unchanged. Errors `paginate` throws itself use the same class.
- D-020 Prettier and ESLint config. D-021 the paths they skip.
- No other open task PR, so no pending draft decisions.

## Guard path

`src/core/github/` is in `guard_paths`. Code review gets a second, security-only reviewer.

## Memory

The diff touches `src/core/github/request.ts`, `docs/architecture.md`, `test/core/github/`, `.hydraloop/specs/HL-303/` and maybe `.hydraloop/memory/`. Each entry whose scope matches one of these is listed (memory `review/spec-folder-scope-matches.md`).

Applied:

- `github/rest-only.md` (scope `src/core/github/`): REST only, never GraphQL. Every page is a GET through `request`.
- `github/writes-may-have-run.md` (scope `src/core/github/`): `paginate` only reads (GET), so a page call is always safe to retry; it never sends a write.
- `never/remember-a-failed-scan.md` (scope `src/core/`): the `Link` parser reads GitHub text in one bounded pass, with no look-ahead that can go quadratic. Tested with long input and a time limit.
- `markers/null-prototype-table.md` (scope `src/core/`): the parsed links are a `Map` keyed by rel, so `__proto__` or `constructor` as a rel is a plain key. Errors for bad input use a fixed message that never echoes the value.
- `cli/fold-lines-linear.md` (scope `src/core/`): a refused next link is never echoed. The path of a followed next link does reach later error messages; it passed the path rule, so it is visible ASCII only, one line, with no control characters.
- `shape/pin-retry-edges-in-spec.md` (scope `.hydraloop/specs/`): the spec gives exact page sequences, both sides of each limit edge, and the fields of every error.
- `tooling/format-and-lint-before-commit.md` (scope `src/`, `test/`): format and lint before each commit.
- `tooling/escape-line-separators.md` (scope `src/`, `test/`): each new file is scanned for real control characters after it is written.
- `tooling/widening-breaks-test-casts.md` (scope `src/`, `test/`): before a type an approved test casts is changed, grep the tests for it. `request.test.ts` is an approved test of HL-302; this task must not change it.
- `review/parallel-reviewers-one-worktree.md`: the two code reviewers share one worktree, so neither runs `npm ci`.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`: this list.
- `shape/diff-scope-allows-memory.md`: the diff-scope item allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: tester notes that change the spec go back to the tester before the review.
- `docs/draft-decisions-from-plan.md`, `docs/rule-needs-a-decision.md`: the changed line in `docs/architecture.md` and the draft decision rows state only what the code does.
- `review/approve-after-last-review-round.md` (qa, captured 2026-12-11, fresh): only if blockers are still open after round 3. Then ask Son with option (a) approve as fixed.

Read, not applied (scope matches, but the task has no such code or step):

- `markers/ascii-login-fold.md` (scope `src/core/`): no login is compared.
- `ci/probe-pins-the-file.md` (scope `.hydraloop/specs/`): no CI fail probe.
- `config/live-check-own-command.md` (scope `.hydraloop/specs/`): no live check and no fixture.
- `config/name-kind-messages.md` (scope `.hydraloop/specs/`): no config value kind is added.
- `docs/fix-reader-findings-by-cutting.md`, `docs/reader-run-last.md` (scope `.hydraloop/specs/`, `docs/`): no README change and no reader agent.
- `docs/word-checks-need-a-name-match.md` (scope `.hydraloop/specs/`, `docs/`): no doc proof checks a name.
- `markers/read-rule-and-every-epic.md` (scope `.hydraloop/specs/`): no marker is designed.
- `never/deny-list-not-seen.md` (scope `.hydraloop/specs/`): no deny-list checker.
- `npm/npx-no-swallows-name.md` (scope `.hydraloop/specs/`): no proof runs `npx --no`.
