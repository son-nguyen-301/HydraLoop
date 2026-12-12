# HL-2011 rules pack

Files the task touches: `src/core/markers/index.ts`, new tests in `test/core/markers/`, `.hydraloop/specs/HL-2011/`, maybe `.hydraloop/memory/`, and `.hydraloop/DECISIONS.md` at Land. It reads, and does not change, `src/core/markers/query.ts`, `kinds.ts` and `legacy.ts`.

## 1. Hard rules (CLAUDE.md, in full)


A PR must never break these. A run that breaks one fixes it in the same PR, whatever its size.

1. Never push to the default branch and never force-push. Work on `hl/<task number>-<slug>` branches (for example `hl/101-package-scaffold`) and merge through a PR.
2. GitHub access in `src/` uses the REST API only. Never GraphQL: cloud sessions block it. (`planning/scripts/project.mjs` is Son's planning tool and is the one exception.)
3. The core (`src/core/`) does fixed steps only. It never calls a model and never depends on an agent.
4. Every change to code in `src/` has tests. A task with no `src/` code (tooling, config, docs) proves itself with command or run proofs instead. Tests never call real external services (GitHub, npm, a model). Use the fake GitHub from the tests folder.
5. The built-in never-rules: never change repo settings, branch protection or secrets; never push tags or publish releases; never publish to npm; never touch another repo; never edit issue text you did not write; never put a real token in any file.
6. TypeScript in strict mode, ES modules, Node 20 or newer.
7. Write in Son's style: short sentences, plain words, the main point first, no filler, no emoji. This covers docs, comments, commit messages, PR text and issue text.
8. Never edit anything under `planning/`, `hydraloop.yaml`, `.hydraloop/LOOP.md` or `.hydraloop/ROUTINE.md` in a task PR. Son changes them in his own PR.

Never list from `hydraloop.yaml`:

- edit anything under planning/, or the project board, in a task PR
- use GraphQL in src/ (REST only; planning/scripts/project.mjs is Son's tool)
- publish to npm

`src/core/markers/` is a guard path: the review has a second, security-only reviewer.

## 2. Conventions

- `CLAUDE.md`: Son's style; checks are lint, typecheck, test, build.
- `CONTRIBUTING.md`: Prettier (single quotes, no semicolons, width 100), imports end in `.js`, run the four checks before a push.
- `docs/architecture.md`: line 51 says `src/core/markers/` holds the marker kinds and their text (D-018, D-019). Unchanged.

## 3. Principles

- P-001 (`src/`): the skip is a fixed step with one right answer, in the core. No model, no agent. Applied.

## 4. Decisions in force

- D-018: the marker kinds table. Unchanged.
- D-019: the frame and the skip rules of `parseMarkers`. This task adds one skip rule (draft in `decisions.md`). It changes none of D-019's rules: the frame, the value rules and the other skips stay.
- D-038: old `hk-loop:` and `runner:` markers. They follow the new skip too.
- D-039: `latestMarker` and `lastApprovedStage` count only trusted authors. Unchanged; the new skip works under it.
- D-040: run IDs. Unchanged.
- No draft decisions in other open task PRs (none are open).

## 5. Memory

Applied:

- `markers/html-comment-enders.md`: the frame stays as it is (stops at `<!--`, `-->`, `--!>`). The skip runs on frame matches; it does not change the frame.
- `markers/read-rule-and-every-epic.md`: checked that no epic needs a quoted marker to count (`grep -n "quote\|fence" planning/epics/*.yaml` in investigation finds none about markers).
- `markers/old-runner-hk-loop.md`: old markers follow the same skip; the fixture `test/fixtures/markers/runner-comments.txt` has no fence or quote, so it still parses (trial run).
- `markers/ascii-login-fold.md`: the query tests use trusted logins as D-039 says; trust is unchanged.
- `never/remember-a-failed-scan.md`: the line walk is one pass, and each marker's line is found by moving forward, never a search from the start. Item 6 tests the speed.
- `cli/fold-lines-linear.md`: split on line breaks in one pass, no regex that backtracks over the body.
- `github/comment-time-rule.md`: query tests use ISO UTC times like `2026-12-12T10:00:00Z`.
- `shape/new-field-old-tests-list.md`: the trial run broke no old test; investigation says so.
- `shape/tests-follow-spec-edits.md`: if the tester's notes change the spec, the tests go back to the tester before review.
- `shape/diff-scope-allows-memory.md` and `shape/diff-scope-grep-archive.md`: item 8 allows `.hydraloop/memory/` and checks `archive/` by name.
- `shape/pin-retry-edges-in-spec.md`: the spec names both sides of each fence edge.
- `tooling/format-and-lint-before-commit.md`: `npm run format` and `npm run lint` before each commit.
- `tooling/escape-line-separators.md`: after a write, scan the code and tests for real U+2028 and U+2029.
- `tooling/widening-breaks-test-casts.md`: no type in `src/` widens.
- `review/spec-folder-scope-matches.md` and `review/memory-scope-wording.md`: every entry whose scope matches is listed here.
- `review/parallel-reviewers-one-worktree.md` and `review/reviewer-scratch-folders.md`: each reviewer gets its own worktree and scratch folder, and does not run `npm ci` in a shared one.
- `review/approve-after-last-review-round.md`: only if the last review round finds blockers.

Read, not applied (the scope matches `src/core/`, `test/` or the spec folder, but the lesson is about something this task does not do):

- `markers/null-prototype-table.md`: no new table keyed by text.
- `cli/execfile-message-holds-stderr.md`, `config/nfkd-keeps-some-letters.md`, `github/cap-followed-links.md`, `github/fixed-errors-cover-proxy-traps.md`: no child process, slug, link loop or GitHub client.
- `ci/probe-pins-the-file.md`, `config/live-check-own-command.md`, `config/name-kind-messages.md`, `docs/*`, `npm/*`, `never/deny-list-not-seen.md`, `shape/name-refs-vs-number-refs.md`, `shape/object-object-step.md`: no workflow, live check, config kind, doc, npm step, deny list, scene builder or `[object Object]` step.
- `tooling/stub-params-left-out.md`: no stub methods.
- `cli/two-word-names.md`, `config/prove-not-read.md`, `github/allow-line-ends-at-comment.md`, `github/blocked-by-rest-facts.md`, `github/dependency-summary-counts.md`, `github/mark-ready-rest.md`, `github/scrub-keeps-github-logins.md`: scoped to paths this task does not touch.
