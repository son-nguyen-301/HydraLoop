# Rules pack: HL-216

Built by run 20261212-0806-446b. The builder, the tester and the reviewers get this same pack.

## 1. Hard rules (CLAUDE.md)

A PR must never break these. A run that breaks one fixes it in the same PR, whatever its size.

1. Never push to the default branch and never force-push. Work on `hl/<task number>-<slug>` branches (for example `hl/101-package-scaffold`) and merge through a PR.
2. GitHub access in `src/` uses the REST API only. Never GraphQL: cloud sessions block it. (`planning/scripts/project.mjs` is Son's planning tool and is the one exception.)
3. The core (`src/core/`) does fixed steps only. It never calls a model and never depends on an agent.
4. Every change to code in `src/` has tests. A task with no `src/` code (tooling, config, docs) proves itself with command or run proofs instead. Tests never call real external services (GitHub, npm, a model). Use the fake GitHub from the tests folder.
5. The built-in never-rules: never change repo settings, branch protection or secrets; never push tags or publish releases; never publish to npm; never touch another repo; never edit issue text you did not write; never put a real token in any file.
6. TypeScript in strict mode, ES modules, Node 20 or newer.
7. Write in Son's style: short sentences, plain words, the main point first, no filler, no emoji. This covers docs, comments, commit messages, PR text and issue text.
8. Never edit anything under `planning/`, `hydraloop.yaml`, `.hydraloop/LOOP.md` or `.hydraloop/ROUTINE.md` in a task PR. Son changes them in his own PR.

## 1b. Never list (hydraloop.yaml)

- edit anything under planning/, or the project board, in a task PR
- use GraphQL in src/ (REST only; planning/scripts/project.mjs is Son's tool)
- publish to npm

For this task: the scan checks hard rule 5 "never put a real token in any file". No test file may hold a token shape as written text: build fake tokens at run time (for example `['ghp', body].join('_')`), or this PR's own files would be refused by the scan. Tests use a fake git runner or real git with a local bare remote in a temp folder. No test reaches GitHub or the network.

## 2. Conventions

- `CLAUDE.md` "Build and test": `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, plus `cd planning && npm ci && npm run check`.
- `CONTRIBUTING.md`: Prettier and ESLint; a command is a `Command` in the registry; handlers return `{ ok, text, data }` or throw a `HydraError`.
- `docs/architecture.md`: one line per core file; the CLI paragraph says what `push` refuses. This task adds the secrets line and changes the push sentence.
- Owner paths (`merge.owner_paths`): this task touches none.
- Guard paths (`guard_paths`): `src/core/never/` (new `secrets.ts`). The review gets a second, security-only reviewer.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. The scan has one right answer, so it is pure code in the core; the git calls stay in the CLI command.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-008 exit code table; D-009 one error line on stderr, `hydraloop: <CODE>: <message>`.
- D-046 the 7 built-in never-rule IDs; this task checks `real-token` in files.
- D-049 `checkCommand` result and its fixed reasons that never echo the command; a wrong call throws a `TypeError` with a fixed message. The scan follows both: a finding never holds the token, and a wrong call gives a fixed `TypeError`.
- D-050 the checker trusts a remote name such as `origin`.
- D-074 `hydraloop push` retries and errors; a runner that rejects is `INTERNAL` (exit 22). Unchanged.
- D-059, D-065 a refused guard throws `HydraError` code `USAGE` (exit 23).
- Pending in open task PRs: none (no other task PR is open).
- Draft in this PR (`decisions.md`): the scan shapes and placeholder rule, and the push scan step.

## 5. Memory (.hydraloop/memory/)

Applied:
- `never/deny-list-not-seen.md` "Give a deny-list checker a 'does not see' list and tell each reviewer to skip its kinds". The spec has a "Does not see" list; the review brief says not to report a case of a kind on it.
- `never/remember-a-failed-scan.md` "A scan that looks ahead for a close must be bounded, or it goes quadratic". The name look-back is bounded to 64 characters; each shape match takes its whole run; item 6 tests long near-miss lines with a time limit.
- `never/read-args-like-the-tool.md` "A checker that reads git or gh arguments must read them the way the tool does". The diff reader follows git's hunk counts, so a hunk line that starts with `+++` is content, and git's quoted path form is kept.
- `never/hard-rules-vs-story.md` "Compare a never-rule list from the plan with CLAUDE.md hard rules 1 and 5". Story 2.3 says ".env"; hard rule 5 and D-046 say "any file". The scan reads every added line of any file.
- `cli/full-refspec-for-branches.md` "Name a branch to git by its full ref, never by its short name". Every scan call names `refs/heads/<B>` and `refs/remotes/origin/<base>` in full.
- `cli/execfile-message-holds-stderr.md` "The error of a failed execFile holds the child's whole stderr in its message". The scan uses the HL-215 runner, whose reject reason never holds git output; the diff refusal line never holds git output either.
- `cli/catch-everything.md` "Keep printing inside the catch, and never trust a thrown value". Every new failure path has a test.
- `github/fixed-errors-cover-proxy-traps.md` "A read that throws must cover the object check and own-key check". The `TypeError` rule covers any step on the argument, with a Proxy and a revoked Proxy in the tests.
- `shape/pin-retry-edges-in-spec.md` "A spec for retries and waits needs exact sequences". No retries here, but the spec pins both sides of each length edge and the exact git call order.
- `shape/tests-follow-spec-edits.md` "When the tester's notes change the spec, send the tests back before the review". The spec names the HL-215 tests that change, and why.
- `shape/diff-scope-allows-memory.md`: the diff-scope item allows `.hydraloop/memory/`.
- `tooling/format-and-lint-before-commit.md`: run `npm run format` and `npm run lint` before each commit of code.
- `tooling/stub-params-left-out.md`: no `_` names for unused parameters.
- `tooling/escape-line-separators.md`: after writing files that name `\r` or control characters, scan them for real control characters.
- `review/parallel-reviewers-one-worktree.md`, `review/reviewer-scratch-folders.md`: each reviewer gets its own worktree and scratch folder and does not run `npm ci`.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`: every entry scoped to `.hydraloop/specs/`, `src/`, `src/core/`, `src/core/never/`, `src/cli/`, `test/` or `docs/` is listed here.

Read, not applied:
- `github/allow-line-ends-at-comment.md` (scope `src/core/never/`, scans, allow lists): the scan has no allow-line comment; only the body placeholder rule.
- `cli/fold-lines-linear.md` (scope `src/core/`): the scan writes no one-line text of its own; the path comes quoted from git and the error line goes through the existing fold.
- `markers/ascii-login-fold.md`, `markers/null-prototype-table.md`, `github/cap-followed-links.md` (scope `src/core/`): no logins, no table keyed by outside text, no links.
- `config/nfkd-keeps-some-letters.md` (scope `src/core/`): no slugs.
- `tooling/widening-breaks-test-casts.md`: no type an approved test casts is widened; `PushDeps` and `GitRun` do not change.
- `shape/new-field-old-tests-list.md`: no shared type gets a field; the changed HL-215 tests are named in the spec.
- `shape/name-refs-vs-number-refs.md`, `shape/object-object-step.md`: no builder; the issue steps read clean.
- `review/approve-after-last-review-round.md`: only if the last review round finds blockers.
- `docs/draft-decisions-from-plan.md`: the draft rows state only what this PR builds.
- `docs/rule-needs-a-decision.md`, `docs/fix-reader-findings-by-cutting.md`, `docs/word-checks-need-a-name-match.md` (scope `docs/`): the doc lines describe built code with a draft decision; item 14 matches the file name.
- `config/name-kind-messages.md`, `config/live-check-own-command.md`, `markers/read-rule-and-every-epic.md`, `docs/reader-run-last.md`, `docs/reader-clone-from-shallow.md`, `ci/probe-pins-the-file.md`, `npm/npx-no-swallows-name.md`, `npm/tmpdir-compile-cache.md` (scope `.hydraloop/specs/`): about config kinds, fixtures, markers, README readers, CI probes, npx and npm temp folders. None of those are in this task.
