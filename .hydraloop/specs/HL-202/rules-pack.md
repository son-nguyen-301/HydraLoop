# Rules pack: HL-202

Built by run 20261129-0311-2874. The builder, the tester and the reviewers get this same pack.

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

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. For this task: the loader reads one local file and checks it. It calls no model, no GitHub and no agent.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-001 to D-003: the runner, sprint planning, REST only. Not touched.
- D-004, D-005, D-007: the typescript, vitest and commander pins. Do not change them.
- D-006 `npm run typecheck` covers `src/`, `test/` and `vitest.config.ts`; `npm run build` covers only `src/`.
- D-008 Exit codes from `src/core/errors.ts`. A bad config throws `HydraError` with `CONFIG_INVALID` (20).
- D-009 A thrown error prints one line on stderr; newlines in the message turn into spaces. So the loader's message must read well on one line.
- D-010 CLI help text is lower case. Not touched.
- D-011 zod `~4.6.7` and yaml `~2.9.1`. Use them; add no other dependency.
- D-012 The schema keeps unknown keys at every level and lists the known keys (`REPO_CONFIG_KEYS`, `BLOCK_KEYS`), so the loader warns on each unknown key with its path. This task builds that warning.
- Pending in open task PRs: none (no other task PR is open).
- Drafts in this PR (`decisions.md`): the config error and warning line format.

## 5. Memory (.hydraloop/memory/)

- `config/string-kinds.md` (scope `src/core/config/`): applied. This task adds no schema field, but the loader tests feed empty, blank and two-line values through the loader, and the error lines must name them.
- `cli/catch-everything.md` (scope `src/core/errors.ts`): applied in spirit. The loader never lets a raw throw out: a read error, a YAML error, a `toJS` throw (missing alias) and a schema failure all become `CONFIG_INVALID`. A test covers each path.
- `shape/approve-after-gap-rounds.md` (scope shape): applies only if a shape review runs out of rounds.
- `npm/*.md`: do not match. This task adds no dependency.
- `cli/bin-proofs.md`, `github/rest-only.md`: do not match.

## 6. Notes for this task

- `test/fixtures/config/homereel.yaml` is an approved HL-201 test file. Read it; do not change it.
- The four notes from PR #391 on issue #22 are listed in `investigation.md`. Notes 1 to 3 are in scope; note 4 (owner as a login in a REST path) is not.
