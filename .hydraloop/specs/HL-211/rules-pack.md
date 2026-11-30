# Rules pack: HL-211

Built by run 20261129-1600-16b1, checked again by run 20261130-0838-9708 (no new decision, principle or memory entry since). The builder, the tester and the reviewers get this same pack.

Son's answer in PR #424: the real old markers are `<!-- hk-loop:<kind> -->` with no fields (claim, review, fixed seen). See `spec.md`.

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
- `docs/architecture.md`: `src/core/markers/` holds the marker kinds and their text (D-018, D-019). Comments carry HTML markers that say who holds a task, which stage it reached and what waits on the owner.
- House style for a fixed table, from `src/core/env.ts`: a `readonly` export, deep frozen with `Object.freeze`, a doc comment on each export, pure code with no I/O.
- `src/core/index.ts` is the one barrel. A new module adds one `export * from` line there.
- `src/core/markers/` is a guard path (`hydraloop.yaml`): the code review gets a second, security-only reviewer.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. For this task: mapping an old marker kind to a new one is a fixed step. No model, no GitHub, no agent, no I/O.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-018: the 14 kinds live in `MARKER_TABLE`. A marker read from GitHub needs only `run`. `ParsedMarker` has `legacy?: true` for this task. Must not change.
- D-019: the marker text rule and the frame (lower-case `hydraloop:`, kind of 1 to 64 of `A-Z a-z 0-9 _ -`, fields part of at most 1024 characters with no `<!--`, `-->` or `--!>`). `parseMarkers` never throws and skips an unknown kind. A `runner:` frame must keep the same limits.
- D-004, D-005, D-011, D-020: pins. Add no dependency.
- D-029, D-030: no queue file; not touched.
- Pending in open task PRs: none (no other task PR is open).

## 5. Memory (.hydraloop/memory/)

- `markers/null-prototype-table.md` (pattern, scope `src/core/markers/`): applied. The old-to-new kind table is keyed by comment text. Build it on `Object.create(null)` or a Map, and test `__proto__`, `toString` and `constructor` as old kinds.
- `markers/html-comment-enders.md` (pattern, scope `src/core/markers/`): applied. The old `hk-loop:` and `runner:` frame must stop at `<!--`, `-->` and `--!>` like the `hydraloop:` frame.
- `markers/read-rule-and-every-epic.md` (pattern, scope `src/core/markers/`): applied. Grep every epic for the old markers: E05 (`runner:claim`, HL-5xx claim-stale), E11 (migrate guard), E12 (`runner:review` round counts).
- `config/live-check-own-command.md` (pattern, scope `test/fixtures/`): applied as a check. The fixture of real runner text is a test input; never ask Son to paste over an approved fixture.
- `tooling/format-and-lint-before-commit.md` (pattern, scope `src/`, `test/`): applied at build.
- Other entries: read, not applied. No config, CLI, npm, docs or CI change.
