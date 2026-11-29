# Rules pack: HL-210

Built by run 20261129-0958-a566. The builder, the tester and the reviewers get this same pack.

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

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. For this task: writing and parsing marker text is a fixed step. No model, no GitHub, no agent, no I/O.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-001 to D-003: the runner, sprint planning, REST only. Not touched.
- D-004, D-005, D-007, D-011: the typescript, vitest, commander, zod and yaml pins. Add no dependency. The markers module does not use zod.
- D-006: `npm run typecheck` covers `src/`, `test/` and `vitest.config.ts`. Type-level tests in `test/` are checked by it.
- D-008 to D-010: exit codes, the one-line error, lower-case help. No command here. A wrong call to `writeMarker` is a bug, so it throws a plain `TypeError`, as `markerFields` does; the CLI maps it to `INTERNAL` (D-009).
- D-012 to D-017: the config rules. Not touched. The GitHub login rule of `src/core/config/kinds.ts` is reused as the same pattern.
- D-018: the marker kinds and fields live in `MARKER_TABLE`. The core writes every required field; a marker read from GitHub needs only `run`. `stop` and `note` are not core kinds. This task builds on it and must not change it.
- Pending in open task PRs: none (no other task PR is open).
- Drafts in this PR (`decisions.md`): see that file.

## 5. Memory (.hydraloop/memory/)

- `markers/null-prototype-table.md` (pattern, scope `src/core/markers/`): applied. Kinds and keys come from comment text anyone can write. Look them up only through `isMarkerKind`, a Map or `Object.hasOwn`, never build an object keyed by text, throw fixed messages that never echo a value, and test the prototype keys.
- `markers/read-rule-and-every-epic.md` (pattern, scope `src/core/markers/`): applied. The design gives each field its read rule (bad or missing) and was checked against every epic's marker text (`grep -n "hydraloop:" planning/epics/*.yaml`).
- `config/source-map-empties.md` (pattern): applied as a check. The design names the rule for an empty value, an empty list, a key that holds `undefined` and a field left out.
- `config/name-kind-messages.md` (pattern): applied as a check. Each value rule and each debug line has its exact text in the design.
- `cli/catch-everything.md` (pattern): applied as a check. `parseMarkers` never throws, even when the debug hook throws or the input is not a string.
- `shape/approve-after-gap-rounds.md` (qa, captured 2026-11-29, freshness 90d, no anchor, fresh): applied only if the design runs out of rounds.
- `config/string-kinds.md`, `config/zod-issue-internals.md`, `config/intl-varies.md`, `config/prove-not-read.md`, `config/live-check-own-command.md`, `npm/*.md`, `cli/bin-proofs.md`, `github/rest-only.md`: do not match. No zod, no Intl, no file reads, no dependency, no bin, no GitHub call.

## 6. Notes for this task

- The design doc lives in Claude Docs, which this session cannot read. The issue, story 2.4 and D-018 hold what the task needs.
- All existing test files are approved test files of earlier tasks. Do not change them.
- `src/core/markers/kinds.ts` is HL-209's approved code. Change it only if the design says so.
