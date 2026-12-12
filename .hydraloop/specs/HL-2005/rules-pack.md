# HL-2005 rules pack

Files the task touches: `.github/ISSUE_TEMPLATE/task.yml` (line 40), `test/docs/issue-templates.test.ts` (new), `.hydraloop/specs/HL-2005/`, maybe `.hydraloop/memory/`. It reads, and does not change, `epic.yml` and `story.yml`.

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

## 2. Conventions

- `CLAUDE.md`: Son's style, build and test commands, memory rules.
- `CONTRIBUTING.md`: tests live in `test/`, mirror the tree, and read only repo files or fakes. Prettier style: single quotes, no semicolons, width 100.
- `docs/architecture.md`: no part of it covers `.github/` or issue forms.

## 3. Principles

P-001 covers `src/` only. This task changes no `src/` file. Read, not applied.

## 4. Decisions in force

- D-021: Prettier and ESLint skip `.github/`, so no tool checks the issue forms today. The new test is what catches a broken form.
- D-022: CI runs `npm test` on every PR, so the new test runs in CI.
- `test/docs/agent-files.test.ts` (HL-110) is the model for a test that reads repo files with no network. The new test follows it.
- No draft decisions in other open task PRs (none are open).

## 5. Memory

Applied:

- `github/rest-only.md`: all GitHub calls in this run use `gh api` REST.
- `tooling/format-and-lint-before-commit.md`: run `npm run format` and `npm run lint` before each commit of the test.
- `review/spec-folder-scope-matches.md`: every entry whose scope matches a touched path is listed here.
- `review/memory-scope-wording.md`: entries that match but do not bear on the task say "read, not applied".
- `review/parallel-reviewers-one-worktree.md` and `review/reviewer-scratch-folders.md`: the code and security reviewers each get their own worktree and scratch folder.
- `shape/diff-scope-allows-memory.md`: the diff-scope item allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: if the tester's notes change the spec, the tests go back to the tester before review.

Read, not applied (the scope matches the spec folder, `test/`, review or YAML, but the lesson is about something this task does not do):

- `ci/probe-pins-the-file.md`: After a CI fail probe, do not touch the workflow file, and post a proof result only once the rerun is done.
- `config/live-check-own-command.md`: A live check gets its own command, not a paste over an approved fixture.
- `config/name-kind-messages.md`: A design that adds a value kind names its exact message and its one line per bad value.
- `config/yaml-comment-ownership.md`: Before you remove a yaml node, find which node each comment belongs to.
- `docs/draft-decisions-from-plan.md`: A decision row copied from the plan must not state a planned default or a reason the plan does not give.
- `docs/fix-reader-findings-by-cutting.md`: Fix a fresh reader's doc finding by cutting or marking planned, not by adding a new claim.
- `docs/reader-clone-from-shallow.md`: A local bare origin for a reader needs receive.shallowUpdate, because the worktree is shallow.
- `docs/reader-run-last.md`: Run the fresh reader agent after the last README change, not before review.
- `docs/word-checks-need-a-name-match.md`: A doc proof that checks a name must match it as a name, not as a word anywhere.
- `github/fixed-errors-cover-proxy-traps.md`: "A read that throws" must cover the object check and own-key check, not only the getter.
- `markers/read-rule-and-every-epic.md`: A marker design needs a read rule per field and a grep of every epic for that marker.
- `never/deny-list-not-seen.md`: Give a deny-list checker a "does not see" list and tell each reviewer to skip its kinds.
- `npm/npx-no-swallows-name.md`: With npm 10.9, `npx --no <tool>` does not run the tool; use `npx --no --offline <tool>`.
- `npm/tmpdir-compile-cache.md`: npm writes node-compile-cache/ into TMPDIR, so set NODE_DISABLE_COMPILE_CACHE=1 to prove a temp folder is left empty.
- `review/approve-after-last-review-round.md`: When the last code review round finds blockers and every one is fixed, Son approves the PR as fixed.
- `shape/name-refs-vs-number-refs.md`: A builder that checks names first cannot promise a bad number seeds nothing.
- `shape/new-field-old-tests-list.md`: When a task adds a field to a shared type, give the tester the names of the old tests it breaks.
- `shape/object-object-step.md`: When an issue step reads [object Object], read the step from its planning file.
- `shape/pin-retry-edges-in-spec.md`: A spec for retries and waits needs exact sequences, edges and error fields, or review takes 5 rounds.
- `tooling/escape-line-separators.md`: Check that U+2028 and U+2029 escapes stay escapes after a file write.
- `tooling/stub-params-left-out.md`: A stub method leaves out its unused parameters; an underscore does not pass lint.
- `tooling/widening-breaks-test-casts.md`: Widening a parameter type in src can make an approved test's cast fail lint.

`config/yaml-comment-ownership.md` is about removing YAML nodes in `src/core/config/`; this task removes none. `ci/probe-pins-the-file.md` is about a CI fail probe; this task changes no workflow file. `review/approve-after-last-review-round.md` applies only if the last review round finds blockers.
