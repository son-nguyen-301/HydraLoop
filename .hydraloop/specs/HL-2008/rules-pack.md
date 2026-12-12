# HL-2008 rules pack

Files the task touches: `CONTRIBUTING.md` ("Add a command" section), `.hydraloop/specs/HL-2008/`, maybe `.hydraloop/memory/`. It reads, and does not change, `src/cli/commands.ts`, `src/cli/registry.ts` and `src/cli/commands/config.ts`.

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
- `CONTRIBUTING.md`: the file this task changes. Code examples follow the Prettier style (single quotes, no semicolons, width 100), imports end in `.js`. Prettier skips Markdown (D-021), so the example is formatted by hand to match what Prettier gives for the same code.
- `docs/architecture.md`: line 65 describes the CLI and two-word names. It stays as it is.

## 3. Principles

P-001 covers `src/` only. This task changes no `src/` file. The hello example keeps the existing "keep the handler thin" line. Read, not applied.

## 4. Decisions in force

- D-036: a command name is one word or two; `Registry.group(name, summary)` sets a group's help summary; a group name is one word; `hydraloop <group>` alone prints the group help on stderr and exits with `USAGE`. The new lines cite it.
- D-037: `config check` and `config show`, the real group.
- D-073: `hydraloop push`, registered in `defaultRegistry` with `deps`.
- D-008, D-009, D-010: the error table, the one-line error and the lower-case help. The hello example already follows them; unchanged.
- D-021: Prettier and ESLint skip Markdown.
- No draft decisions in other open task PRs (none are open).

## 5. Memory

Applied:

- `docs/rule-needs-a-decision.md`: every rule the new lines state is backed by D-036 or by the code, and cites it.
- `docs/fix-reader-findings-by-cutting.md`: say only what `src/cli/registry.ts` and D-036 say; if a reviewer flags a line, cut it before adding a new claim.
- `cli/two-word-names.md`: a two-word name is a commander group; the new lines describe that as D-036 does.
- `github/rest-only.md`: all GitHub calls in this run use `gh api` REST.
- `review/spec-folder-scope-matches.md`: every entry whose scope matches a touched path is listed here.
- `review/memory-scope-wording.md`: entries that match but do not bear on the task say "read, not applied".
- `review/parallel-reviewers-one-worktree.md` and `review/reviewer-scratch-folders.md`: a reviewer gets its own worktree and scratch folder.
- `shape/diff-scope-allows-memory.md` and `shape/diff-scope-grep-archive.md`: the diff-scope item allows `.hydraloop/memory/` and checks `archive/` by name.
- `shape/tests-follow-spec-edits.md`: if the tester's notes change the spec, the proofs go back to the tester before review.
- `docs/word-checks-need-a-name-match.md`: a proof that checks the doc names `Registry.group` or D-036 matches them as written, backticked.

Read, not applied (the scope matches the spec folder, docs, `src/cli/` or review, but the lesson is about something this task does not do):

- `review/approve-after-last-review-round.md`: only if the last review round finds blockers.
- `docs/draft-decisions-from-plan.md`: no decision row is drafted.
- `docs/reader-run-last.md` and `docs/reader-clone-from-shallow.md`: no fresh-reader proof in this spec.
- `shape/pin-retry-edges-in-spec.md`, `shape/name-refs-vs-number-refs.md`, `shape/new-field-old-tests-list.md`, `shape/object-object-step.md`: no retries, builders, shared types or `[object Object]` steps here.
- `config/name-kind-messages.md`, `config/live-check-own-command.md`, `markers/read-rule-and-every-epic.md`, `never/deny-list-not-seen.md`, `ci/probe-pins-the-file.md`, `github/fixed-errors-cover-proxy-traps.md`, `npm/npx-no-swallows-name.md`, `npm/tmpdir-compile-cache.md`, `tooling/stub-params-left-out.md`: no config kinds, markers, checkers, workflows, GitHub reads or npm changes.
- `never/read-args-like-the-tool.md`, `never/checker-message-names.md`, `cli/catch-everything.md`, `cli/bin-proofs.md`, `cli/execfile-message-holds-stderr.md`, `cli/full-refspec-for-branches.md`: scoped to `src/cli/`, which this task only reads.
