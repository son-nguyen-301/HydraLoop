# Rules pack: HL-212

Built by run 20261130-0905-3af3. The builder, the design reviewer, the tester and the code reviewers get this same pack.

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
- `docs/architecture.md`: `src/core/markers/` holds the marker kinds and their text (D-018, D-019). The core reads input and returns a result; the agent decides what to do with it. Once the GitHub client lands (E3), comments come from it.
- House style in `src/core/markers/`: a `readonly` export, deep frozen with `Object.freeze`, a doc comment on each export, pure code with no I/O and no clock, and functions that read text from GitHub never throw.
- `src/core/index.ts` is the one barrel. A new module adds one `export * from` line there.
- `src/core/markers/` is a guard path (`hydraloop.yaml`): the code review gets a second, security-only reviewer.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. For this task: picking the latest marker and the last approved stage is a fixed step. No model, no GitHub call, no agent, no I/O.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-018: the 14 kinds in `MARKER_TABLE`. A marker read from GitHub needs only `run`; `at` may be missing. Must not change.
- D-019: `parseMarkers` never throws, skips what it cannot read. This task calls it per comment and does not change it.
- D-038: old `hk-loop:` and `runner:` markers map to `claim`, `review` and `fixed`, with `legacy: true` and no `at`. Readers tell an old marker by `legacy`.
- D-004, D-005, D-011, D-020: pins. Add no dependency.
- D-029, D-030: no queue file; not touched.
- Pending in open task PRs: none (no other task PR is open).

## 5. Memory (.hydraloop/memory/)

- `markers/null-prototype-table.md` (pattern, scope `src/core/markers/`): applied. Kinds and logins come from GitHub text. Check a kind with `isMarkerKind`, keep trusted logins in a `Set`, never in a plain object keyed by text, and test `__proto__`, `toString` and `constructor` as kinds and as logins.
- `markers/read-rule-and-every-epic.md` (pattern, scope `src/core/markers/`): applied. Epics grepped for `latestMarker`, `lastApprovedStage` and trust: E03 HL-308 (bot login), HL-310 (comment shape), E04 HL-405 and HL-406, E05 HL-510 (old claims count, comment time when the marker has none).
- `markers/old-runner-hk-loop.md` (qa, scope `src/core/markers/`, anchor `src/core/markers/legacy.ts`): applied. Old markers have no `at` and no run. Its anchor changed in the merge of the PR the entry came from (#424), the same day it was captured, so it is still fresh.
- `markers/html-comment-enders.md` (pattern, scope `src/core/markers/`): read, not applied. This task does not touch the frame or the value rules.
- `tooling/format-and-lint-before-commit.md` (pattern, scope `src/`, `test/`): applied at build.
- `review/parallel-reviewers-one-worktree.md` (pattern, scope review): applied. Parallel reviewers do not run `npm ci`.
- `shape/diff-scope-allows-memory.md` (pattern, scope `.hydraloop/specs/`): applied to the diff-scope proof item.
- `shape/tests-follow-spec-edits.md` (pattern, scope `.hydraloop/specs/`, `test/`): applied. If the tester's notes change the spec, the tester gets the changed lines before the review.
- Other entries (cli, config, ci, docs, github, npm, other review and shape entries): read, not applied. No CLI, config, CI, docs or GitHub client change.
