# Rules pack: HL-308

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

## Conventions

- `CLAUDE.md`: build and test with `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
- `CONTRIBUTING.md`: tests live in `test/` in the same folders as `src/`. Prettier style (single quotes, no semicolons, width 100); run `npm run format` and `npm run lint` before each commit. A new choice or convention is a draft decision in `.hydraloop/specs/<ID>/decisions.md`. Tests never call a real outside service: pass a fake `fetch` and token, or use `FakeGitHub` (`test/support/fake-github.ts`). Never a real token in any file: use made-up values such as `test-token-1`.
- `docs/architecture.md`: the "Core" list says what each module does today. This task adds `whoAmI` to the client line.

## Principles

- P-001: fixed steps live in the core. "Who am I" has one right answer, so the call lives in `src/core/github/`.

## Decisions in force that apply

- D-003: GitHub through REST only.
- D-008, D-009: errors and exit codes. A failed GitHub call is `GITHUB_ERROR`.
- D-039: logins compare with only A-Z folded.
- D-051: `getToken` caches the token for the process; a failed lookup is not cached. `whoAmI` caches the same way.
- D-052 to D-055: `request` and `paginate` are the one way the core calls GitHub. `GitHubApiError` has `status`, `method`, `path`, `tries`. Not changed.
- D-056: the `GitHubClient` interface and `createClient`, with the `login` option. This task adds `whoAmI` to the interface. `createClient` keeps its option keys.
- D-059, D-065: the `updateIssue` and `updateComment` guards fail closed with no `login`. Not changed: they do not call `whoAmI`.
- D-058, D-064: answers are read through own keys; a misfit is a `GitHubApiError` with `tries: 0` and a fixed message.
- D-068: `FakeGitHub` implements `GitHubClient` and copies the real client's rules. It gets `whoAmI` too. It is a read, so it logs nothing in `writes`.
- D-020, D-021: Prettier and ESLint config.
- No other open task PR, so no pending draft decisions.

## Guard path

`src/core/github/` is in `guard_paths`. Code review gets a second, security-only reviewer.

## Memory

The diff touches `src/core/github/` (`client.ts`, `rest-client.ts`), `test/support/fake-github.ts`, `test/core/github/`, `docs/architecture.md`, `.hydraloop/specs/HL-308/` and maybe `.hydraloop/memory/`. Each entry whose scope matches is listed (memory `review/spec-folder-scope-matches.md`).

Applied:

- `github/rest-only.md`: REST only; `whoAmI` calls `GET /user` through `request`.
- `github/fixed-errors-cover-proxy-traps.md`: `whoAmI` takes no argument; the answer is read through own keys and errors are fixed text.
- `markers/null-prototype-table.md` (scope `src/core/`): error messages are fixed and never echo a value from GitHub or the env.
- `markers/ascii-login-fold.md` (scope `src/core/`, logins): `whoAmI` gives the login as GitHub or the env wrote it; callers compare with `foldAscii`. No case change in `whoAmI`.
- `tooling/format-and-lint-before-commit.md`, `tooling/stub-params-left-out.md`, `tooling/escape-line-separators.md`, `tooling/widening-breaks-test-casts.md` (scope `src/`, `test/`): run format and lint before each commit.
- `shape/diff-scope-allows-memory.md`: a "diff touches only" item allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: when the tester's notes change the spec, the tests go back before review.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`, `review/parallel-reviewers-one-worktree.md`: rules pack scope; two reviewers in one worktree do not both run `npm ci`.

Read, not applied (scope matches, nothing to do here): `github/writes-may-have-run.md` (`whoAmI` is a GET), `github/cap-followed-links.md` (no links followed), `github/add-label-creates-it.md`, `github/mark-ready-rest.md`, `github/blocked-by-rest-facts.md`, `github/dependency-summary-counts.md`, `github/comment-time-rule.md`, `github/allow-line-ends-at-comment.md`, `shape/pin-retry-edges-in-spec.md` (no new retries), `shape/object-object-step.md`, `config/name-kind-messages.md`, `config/live-check-own-command.md`, `docs/word-checks-need-a-name-match.md`, `docs/draft-decisions-from-plan.md`, `docs/rule-needs-a-decision.md`, `markers/read-rule-and-every-epic.md`, `never/deny-list-not-seen.md`, `never/remember-a-failed-scan.md`, `cli/fold-lines-linear.md`, `cli/execfile-message-holds-stderr.md`, `config/nfkd-keeps-some-letters.md`, `ci/probe-pins-the-file.md`, `npm/npx-no-swallows-name.md`, `npm/tmpdir-compile-cache.md`, `review/approve-after-last-review-round.md`.
