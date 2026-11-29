# Rules pack: HL-209

Built by run 20261129-0633-9496, checked again by run 20261129-0941-0357 after BASE moved. The builder, the tester and the reviewers get this same pack.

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

- `CLAUDE.md` "Build and test": `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`, plus `cd planning && npm run check`. `npm run lint` does not exist yet (HL-103 is open), so it is "not added yet" (LOOP.md section 10).
- `CONTRIBUTING.md` and `docs/architecture.md` do not exist yet (HL-108, HL-109).
- House style for a fixed table, from `src/core/env.ts`: a `readonly` export, deep frozen with `Object.freeze`, a doc comment on each export, pure code with no I/O.
- `src/core/index.ts` is the one barrel. A new module adds one `export * from` line there.
- `src/core/markers/` is a guard path (`hydraloop.yaml`): the code review gets a second, security-only reviewer.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. For this task: the marker kinds and fields are a fixed table. No model, no GitHub, no agent.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-001 to D-003: the runner, sprint planning, REST only. Not touched.
- D-004, D-005, D-007, D-011: the typescript, vitest, commander, zod and yaml pins. Add no dependency.
- D-006 `npm run typecheck` covers `src/`, `test/` and `vitest.config.ts`; `npm run build` covers only `src/`. Type-level tests in `test/` are checked by `npm run typecheck`.
- D-008 to D-010: exit codes, the one-line error, lower-case help. Not touched (no command, no error).
- D-012 to D-017: the config rules. Not touched.
- Pending in open task PRs: none (no other task PR is open).
- Drafts in this PR (`decisions.md`): see that file.

## 5. Memory (.hydraloop/memory/)

- `config/source-map-empties.md` (scope `src/core/config/`, anchor `merge.ts`, unchanged since captured): applied as a check. This task maps each kind to its fields, so the design states the rule for an empty value: an optional field, the `decisions` list when a land numbers none, and a kind with no own fields.
- `config/string-kinds.md`, `config/zod-issue-internals.md`, `config/intl-varies.md`, `config/name-kind-messages.md`: do not match. No schema, no zod, no Intl, no config kind. Value checks are HL-210's.
- `config/prove-not-read.md`, `config/live-check-own-command.md`: do not match. No file reads, no live check.
- `shape/approve-after-gap-rounds.md` (qa, captured 2026-11-29, fresh): applied. The HL-209 design ran out of rounds with only gaps left, and Son picked (a).
- `markers/read-rule-and-every-epic.md` (pattern, scope `src/core/markers/`, captured 2026-11-29 after this design): applied. The approved design already has a read rule per field and the fields found by a grep of every epic.
- `cli/*.md`, `npm/*.md`, `github/rest-only.md`: do not match. No CLI, no dependency, no GitHub.

## 6. Notes for this task

- The design doc lives in Claude Docs, which this session cannot read. The issue and story 2.4 hold its list of kinds and fields (investigation.md). The test's list of kinds comes from the issue text.
- All existing test files are approved test files of earlier tasks. Do not change them.
