# Rules pack: HL-205

Built by run 20261129-0435-140c. The builder, the tester and the reviewers get this same pack.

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
- Hard rule 4 for this task: tests never read the real home folder. Every test sets the home folder through `HYDRALOOP_HOME` or the `home` option, and sets `userHome` too, both inside a temp folder, so `~` paths never reach the real home folder. `person.style` points inside the temp folder.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. For this task: the loader reads local files and checks them. It calls no model, no GitHub and no agent.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-001 to D-003: the runner, sprint planning, REST only. Not touched. `github.transport` takes only `rest`, which matches D-003.
- D-004, D-005, D-007: the typescript, vitest and commander pins. Do not change them.
- D-006 `npm run typecheck` covers `src/`, `test/` and `vitest.config.ts`; `npm run build` covers only `src/`.
- D-008 Exit codes. A bad global file throws `ConfigError` (`CONFIG_INVALID`, 20).
- D-009 A thrown error prints one line. The message must read well on one line.
- D-010 CLI help text is lower case. Not touched.
- D-011 zod `~4.6.7` and yaml `~2.9.1`. Use them; add no other dependency.
- D-012 Unknown keys are kept at every level, and the known keys are listed so the loader warns on each one. The global schema follows the same rule.
- D-013 The config line format: `<file>: <path> <phrase>`, YAML errors with line and column, `ConfigError` with `lines`, and the unknown-key warning. The global loader uses the same lines.
- Pending in open task PRs: none (no other task PR is open).
- Drafts in this PR (`decisions.md`): see that file.

## 5. Memory (.hydraloop/memory/)

- `config/string-kinds.md` (scope `src/core/config/`): applied. Every new string field uses a kind from `schema.ts` (line, command, model) or its own pattern, never a bare `z.string()`. Test each new string field with empty, only spaces, spaces at the ends and two lines.
- `config/zod-issue-internals.md` (scope `src/core/config/`): applied. Print the real zod issues with `safeParse` before the design names an issue field. Zod internals stay in `issue-lines.ts`.
- `cli/catch-everything.md` (scope `src/core/errors.ts`): applied in spirit. No raw throw leaves the loader: a read error, a YAML error, a `toJS` throw and a schema failure all become `CONFIG_INVALID`; a style read problem becomes a warning.
- `shape/approve-after-gap-rounds.md` (scope shape): applies only if a shape review runs out of rounds.
- `npm/*.md`: do not match. This task adds no dependency.
- `cli/bin-proofs.md`, `github/rest-only.md`: do not match.

## 6. Notes for this task

- `test/fixtures/config/homereel.yaml` and `broken.yaml` and the HL-201 and HL-202 test files are approved test files. Do not change them. A refactor of `load-repo.ts` must keep every HL-202 test passing as is.
- The design's global example cannot be read in this session. The fixture is built from the sources in `investigation.md`, and Son gets a live check.
