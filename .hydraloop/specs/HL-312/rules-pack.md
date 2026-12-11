# Rules pack: HL-312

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
- `CONTRIBUTING.md`: tests live in `test/` in the same folders as `src/`. Prettier style (single quotes, no semicolons, width 100); run `npm run format` and `npm run lint` before each commit. A new choice or convention is a draft decision in `.hydraloop/specs/<ID>/decisions.md`. Tests never call a real outside service: pass in a fake (here a fake `fetch` and token). Never a real token in any file, tests included: use made-up values such as `test-token-1`. The fake GitHub (HL-316) does not exist yet, so the tests fake `fetch`, as `comments.test.ts` does.
- `docs/architecture.md`: the "Core" list says what each module does today. This task changes the client line: the blocked-by calls work.

## Principles

- P-001: fixed steps live in the core. Listing, adding and removing a blocked-by link have one right answer, so the calls live in `src/core/github/`.

## Decisions in force that apply

- D-003: GitHub through REST only.
- D-008, D-009: errors and exit codes. A failed GitHub call is `GITHUB_ERROR` (exit 21). A wrong argument is a `TypeError` with a fixed message.
- D-052 to D-055: `request` and `paginate` are the one way the core calls GitHub. Not changed. A POST is retried on a 5xx only with `idempotent: true`; GET and DELETE are retried. `paginate` caps at 1000 pages.
- D-056: the `GitHubClient` interface and `createClient`. Later stories add their calls; this task adds the 3 blocked-by calls of story 3.4.
- D-057: the `Issue` type. Not changed. `Issue.id` is the internal id the POST takes.
- D-058: the issue calls and `toIssue`: own keys, fixed messages, checks before the token is read, a misfit `GitHubApiError` with `tries: 0`. The blocked-by list maps each item through the same `toIssue`.
- D-060: `removeLabel` turns any 404 into ok. `removeBlockedBy` is stricter (it reads the list back); a draft decision says so.
- D-064, D-065: the comment calls, the latest pattern for new calls.
- D-020 Prettier and ESLint config. D-021 the paths they skip.
- No other open task PR, so no pending draft decisions.

## Guard path

`src/core/github/` is in `guard_paths`. Code review gets a second, security-only reviewer.

## Memory

The diff touches `src/core/github/` (`dependencies.ts` new, `rest-client.ts`, `client.ts`), `docs/architecture.md`, `test/core/github/`, `.hydraloop/specs/HL-312/` and maybe `.hydraloop/memory/`. Each entry whose scope matches one of these is listed (memory `review/spec-folder-scope-matches.md`).

Applied:

- `github/rest-only.md` (scope `src/core/github/`): REST only. Every call goes through `request` or `paginate`.
- `github/writes-may-have-run.md` (scope `src/core/github/`): a write that failed may have run, so read the state back. `addBlockedBy` reads the list back on a 422 and `removeBlockedBy` on a 404, so a repeat is ok. The POST is `idempotent: true` because of that read back.
- `github/cap-followed-links.md` (scope `src/core/github/`, `src/core/`): `listBlockedBy` follows links only through `paginate`, which keeps its cap.
- `github/fixed-errors-cover-proxy-traps.md` (scope `src/core/`, `.hydraloop/specs/`): the calls take only numbers; the check (`Number.isSafeInteger`) runs no trap on a Proxy and reads no key. Tests still pass a Proxy and a revoked Proxy as a number.
- `markers/null-prototype-table.md` (scope `src/core/`): answers are read through own keys only (`toIssue`); error messages are fixed and never echo a value from the caller or from GitHub.
- `tooling/format-and-lint-before-commit.md` (scope `src/`, `test/`): format and lint before each commit.
- `tooling/escape-line-separators.md` (scope `src/`, `test/`): each new file is scanned for real control characters after it is written.
- `tooling/widening-breaks-test-casts.md` (scope `src/`, `test/`): this task widens no type an approved test casts; it only adds interface members.
- `review/parallel-reviewers-one-worktree.md`: the two code reviewers share one worktree, so neither runs `npm ci`.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`: this list.
- `shape/diff-scope-allows-memory.md`: the diff-scope item allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: tester notes that change the spec go back to the tester before the review. No approved test is changed.
- `shape/pin-retry-edges-in-spec.md`: the spec pins the retry rule of each call, each read back, each check order, each fixed message and the fields of each error.
- `docs/draft-decisions-from-plan.md` (scope `.hydraloop/specs/`, `docs/`): the doc line and the draft decision rows state only what the code does.
- `review/approve-after-last-review-round.md` (qa, captured 2026-12-11, fresh): only if blockers are still open after round 3.

Read, not applied (scope matches, but the task has no such code or step):

- `github/add-label-creates-it.md` (scope `src/core/github/`): the blocked-by calls add no label.
- `github/mark-ready-rest.md` (scope `src/core/github/`): no draft PR.
- `github/comment-time-rule.md` (scope `src/core/github/`): no comment time is read.
- `markers/ascii-login-fold.md` (scope `src/core/`): no login is compared.
- `cli/fold-lines-linear.md`, `never/remember-a-failed-scan.md` (scope `src/core/`): no text is folded or scanned.
- `tooling/stub-params-left-out.md` (scope `src/`, `test/`, `.hydraloop/specs/`): no stub is added.
- `ci/probe-pins-the-file.md` (scope `.hydraloop/specs/`): no CI fail probe.
- `config/live-check-own-command.md` (scope `.hydraloop/specs/`): no live check and no fixture.
- `config/name-kind-messages.md` (scope `.hydraloop/specs/`): no config value kind is added.
- `docs/fix-reader-findings-by-cutting.md`, `docs/reader-run-last.md` (scope `.hydraloop/specs/`, `docs/`): no README change and no reader agent.
- `docs/word-checks-need-a-name-match.md` (scope `.hydraloop/specs/`, `docs/`): no doc proof checks a name as a word.
- `docs/rule-needs-a-decision.md` (scope `docs/`): the doc line states no rule beyond the draft decisions.
- `markers/read-rule-and-every-epic.md` (scope `.hydraloop/specs/`): no marker is designed.
- `never/deny-list-not-seen.md` (scope `.hydraloop/specs/`, review): no deny-list checker.
- `npm/npx-no-swallows-name.md` (scope `.hydraloop/specs/`): no proof runs `npx --no`.
