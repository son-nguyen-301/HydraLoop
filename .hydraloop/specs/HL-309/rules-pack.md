# Rules pack: HL-309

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
- `CONTRIBUTING.md`: tests live in `test/` in the same folders as `src/`. Prettier style (single quotes, no semicolons, width 100); run `npm run format` and `npm run lint` before each commit. A new choice or convention is a draft decision in `.hydraloop/specs/<ID>/decisions.md`. Tests never call a real outside service: pass in a fake (here a fake `fetch` and token). Never a real token in any file, tests included: use made-up values such as `test-token-1`.
- `docs/architecture.md`: the "Core" list says what each module does today. This task changes the client line: the PR calls work.

## Principles

- P-001: fixed steps live in the core. Opening, reading, readying and merging a PR have one right answer, so the calls live in `src/core/github/`.

## Decisions in force that apply

- D-003: GitHub through REST only. No GraphQL, even for "mark ready", which GitHub offers only in GraphQL.
- D-008, D-009: errors and exit codes. A failed GitHub call is `GITHUB_ERROR` (exit 21). A wrong argument is a `TypeError` with a fixed message (D-049, D-054, D-056, D-058 follow this).
- D-039: names compare with only A-Z folded.
- D-052 to D-055: `request` and `paginate` are the one way the core calls GitHub. Not changed. A POST is retried on a 5xx only with `idempotent: true`; `idempotent: false` stops the retry for any method.
- D-056: the `GitHubClient` interface and `createClient`. Later stories add their calls; this task adds the 5 PR calls.
- D-057: the `PullRequest` type, set by HL-305. `merged` is `merged_at !== null`.
- D-058, D-059, D-060: the issue and label calls and their argument checks. The PR calls follow the same patterns (own keys, fixed messages, checks before the token is read, one mapping function, a misfit `GitHubApiError` with `tries: 0`).
- D-020 Prettier and ESLint config. D-021 the paths they skip.
- No other open task PR, so no pending draft decisions.

## Guard path

`src/core/github/` is in `guard_paths`. Code review gets a second, security-only reviewer.

## Memory

The diff touches `src/core/github/` (`rest-client.ts`, `client.ts`, `types.ts`), `docs/architecture.md`, `test/core/github/`, `.hydraloop/specs/HL-309/` and maybe `.hydraloop/memory/`. Each entry whose scope matches one of these is listed (memory `review/spec-folder-scope-matches.md`).

Applied:

- `github/rest-only.md` (scope `src/core/github/`): REST only. Every call goes through `request` or `paginate`. Mark ready has no REST route that works, so `markReady` reports the refusal instead of reaching for GraphQL.
- `github/writes-may-have-run.md` (scope `src/core/github/`): the merge PUT passes `idempotent: false`, so a 5xx is not retried and its error says the change may have gone through. `openPullRequest` is a POST and keeps the default (not retried).
- `github/fixed-errors-cover-proxy-traps.md` (scope `src/core/`, `.hydraloop/specs/`): for the new argument checks, the object check, the own-key check and the read sit in one `try`; tests name a Proxy whose trap throws and a revoked Proxy.
- `github/cap-followed-links.md` (scope `src/core/github/`): `listPullRequests` follows links only through `paginate`, which keeps its cap.
- `github/add-label-creates-it.md` (scope `src/core/github/`): read; the PR calls add no label, so no `ensureLabels` step is needed here.
- `markers/ascii-login-fold.md` (scope `src/core/`): no name is compared in this task; nothing uses `toLowerCase`.
- `markers/null-prototype-table.md` (scope `src/core/`): input and answers are read through own keys only; error messages are fixed and never echo a value from the caller.
- `cli/fold-lines-linear.md`, `never/remember-a-failed-scan.md` (scope `src/core/`): the merge error keeps GitHub's line only as `request` already folded and cut it; each check is one pass.
- `tooling/format-and-lint-before-commit.md` (scope `src/`, `test/`): format and lint before each commit.
- `tooling/escape-line-separators.md` (scope `src/`, `test/`): each new file is scanned for real control characters after it is written.
- `tooling/widening-breaks-test-casts.md` (scope `src/`, `test/`): this task widens no type an approved test casts; it only adds interface members.
- `tooling/stub-params-left-out.md` (scope `src/`, `test/`): no stub is added.
- `review/parallel-reviewers-one-worktree.md`: the two code reviewers share one worktree, so neither runs `npm ci`.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`: this list.
- `shape/diff-scope-allows-memory.md`: a diff-scope item allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: tester notes that change the spec go back to the tester before the review. No approved test is changed.
- `shape/pin-retry-edges-in-spec.md`: the spec pins the retry rule of each write (POST not retried, PATCH retried, merge PUT not retried), each check order, each fixed message and the fields of each error.
- `docs/draft-decisions-from-plan.md` (scope `.hydraloop/specs/`, `docs/`): the doc line and the draft decision rows state only what the code does.
- `review/approve-after-last-review-round.md` (qa, captured 2026-12-11, fresh): only if blockers are still open after round 3.

Read, not applied (scope matches, but the task has no such code or step):

- `ci/probe-pins-the-file.md` (scope `.hydraloop/specs/`): no CI fail probe.
- `config/live-check-own-command.md` (scope `.hydraloop/specs/`): no live check and no fixture.
- `config/name-kind-messages.md` (scope `.hydraloop/specs/`): no config value kind is added.
- `docs/fix-reader-findings-by-cutting.md`, `docs/reader-run-last.md` (scope `.hydraloop/specs/`, `docs/`): no README change and no reader agent.
- `docs/word-checks-need-a-name-match.md` (scope `.hydraloop/specs/`, `docs/`): no doc proof checks a name as a word.
- `docs/rule-needs-a-decision.md` (scope `docs/`): the doc line states no new rule beyond the draft decisions.
- `markers/read-rule-and-every-epic.md` (scope `.hydraloop/specs/`): no marker is designed.
- `never/deny-list-not-seen.md` (scope `.hydraloop/specs/`): no deny-list checker.
- `npm/npx-no-swallows-name.md` (scope `.hydraloop/specs/`): no proof runs `npx --no`.
