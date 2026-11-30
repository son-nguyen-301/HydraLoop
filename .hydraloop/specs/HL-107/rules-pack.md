# Rules pack: HL-107

Built by run 20261130-0941-359f. The builder, the design reviewer, the tester and the code reviewers get this same pack.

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

## 2. Conventions

- `CLAUDE.md` "Build and test": `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`, plus `cd planning && npm run check`. All scripts exist.
- `CONTRIBUTING.md`: install with `npm ci`; run lint, typecheck, test and build before a push; a new dependency is a decision. A fixed step goes in `src/core/`.
- `docs/architecture.md`: lists what the core has today and what is planned. "Planned: the logger with a run ID (E1)" must move to the "today" list when this lands.
- House style in `src/core/`: a `readonly` export, frozen with `Object.freeze`, a doc comment on each export, a top comment that says what the module is and whether it is pure. `src/core/env.ts` reads only the env it is given (default `process.env`). An env value is trimmed, and a blank one counts as unset (D-015, D-017).
- Output: a failure prints one line on stderr (D-009); stdout holds only the result, so `--json` stays one clean line. The CLI writes through `CliIo` (`src/cli/output.ts`), so tests pass a fake stdout and stderr.
- A callback that logs (`loadConfig`'s `log`, `parseMarkers`'s `debug`) lets its throw go up to the caller (HL-207 design). HL-107 may plug a logger into them later.
- `src/core/index.ts` is the one barrel. A new module adds one `export * from` line there.
- `src/core/markers/` is a guard path (`hydraloop.yaml`): if the diff touches it, the code review gets a second, security-only reviewer.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. For this task: making a run ID and writing a log line are fixed steps. No model, no GitHub call, no agent.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-008, D-009: exit codes and the one-line error. An env value that cannot be used throws a `HydraError` with a code from the table; no new code.
- D-013: a config problem names the field and the fix in one line. Used as the model for the bad `HYDRALOOP_RUN_ID` line.
- D-015, D-017: env values are trimmed; a blank value counts as unset; the module reads the env it is given.
- D-018, D-019: every marker carries `run`. The run rule is `1 to 64 of A-Z a-z 0-9 . _ -, starting with a letter or digit` (`RUN` in `src/core/markers/index.ts`). A run ID the core uses must pass it, or `writeMarker` throws.
- D-038: `LEGACY_RUN` is `legacy`. Old markers with no run share it; a real run ID starts with a date.
- D-039: readers order markers by comment time, not by run ID, so the run ID needs no sort order.
- D-004, D-005, D-007, D-020: pins. Add no dependency (`node:crypto` is built in).
- Pending in open task PRs: none (no other task PR is open).

## 5. Memory (.hydraloop/memory/)

- `markers/null-prototype-table.md` (pattern, scope `src/core/`): applied. An error for a bad env value has a fixed message that never echoes the value.
- `cli/catch-everything.md` (pattern, scope `src/cli/`, anchor `src/cli/run.ts`): applied if `src/cli/run.ts` changes. A throw from the new code must end in one line and a mapped exit code, with a test for each new path.
- `config/string-kinds.md` (pattern, scope `src/core/config/`): read, applied by analogy. Test the env value empty, only spaces, spaces at the ends and with two lines.
- `tooling/format-and-lint-before-commit.md` (pattern, scope `src/`, `test/`): applied at build.
- `tooling/widening-breaks-test-casts.md` (pattern, scope `src/`, `test/`): applied at review. Grep the tests before a type change.
- `review/parallel-reviewers-one-worktree.md` (pattern, scope review): applied. Parallel reviewers do not run `npm ci`.
- `shape/diff-scope-allows-memory.md` (pattern, scope `.hydraloop/specs/`): applied to any diff-scope proof item.
- `shape/tests-follow-spec-edits.md` (pattern, scope `.hydraloop/specs/`, `test/`): applied. If the tester's notes change the spec, the tester gets the changed lines before the review.
- `docs/rule-needs-a-decision.md` and `docs/fix-reader-findings-by-cutting.md` (scope `docs/`): applied to the `docs/architecture.md` line. Say only what the code does.
- `markers/html-comment-enders.md`, `markers/read-rule-and-every-epic.md`, `markers/ascii-login-fold.md` (scope `src/core/markers/`): read, not applied. This task reuses the run rule and changes no marker kind, field, frame or value rule.
- Other entries (config, ci, github, npm, other shape and review entries): read, not applied. No config, CI, GitHub client or lockfile change.
