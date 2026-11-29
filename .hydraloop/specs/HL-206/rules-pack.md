# Rules pack: HL-206

Built by run 20261129-0544-8487. The builder, the tester and the reviewers get this same pack.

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
- Hard rule 4 for this task: `mergeConfig` is a pure function. Its tests read no file, no env and no home folder. They build both inputs in code, or parse fixture text with `parseRepoConfig` and `parseGlobalConfig`.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. For this task: the merge is a fixed rule with one right answer. It calls no model, no GitHub and no agent.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-001 to D-003: the runner, sprint planning, REST only. Not touched.
- D-004, D-005, D-007: the typescript, vitest and commander pins. Do not change them.
- D-006 `npm run typecheck` covers `src/`, `test/` and `vitest.config.ts`; `npm run build` covers only `src/`.
- D-008, D-009: exit codes and the one-line error. The merge itself throws nothing on valid inputs.
- D-010 CLI help text is lower case. Not touched.
- D-011 zod `~4.6.7` and yaml `~2.9.1`. Add no other dependency.
- D-012 Unknown keys are kept at every level. The merge keeps the repo's unknown keys and does not map the global file's unknown keys.
- D-013 The config path format: dots, list indexes in brackets, an odd key as a JSON string in brackets. The keys of the source map use the same format (`formatPath`).
- D-014 The global file fills no defaults. The merge relies on it: a value in `GlobalConfig` is always the owner's own.
- D-015 The home folder rule. Not touched: the merge reads no file.
- Pending in open task PRs: none (no other task PR is open).
- Drafts in this PR (`decisions.md`): see that file.

## 5. Memory (.hydraloop/memory/)

- `config/zod-issue-internals.md` (scope `src/core/config/`): applied. The design names zod behaviour only after a probe: key order of the parsed output, defaults on a missing block, and a dropped `__proto__` key (see `investigation.md`).
- `config/string-kinds.md` (scope `src/core/config/`): applied as a check. This task adds no string field. Every global value it copies has a kind as strict as the repo field's or stricter (`login` into `owner` and `approvers`, `line` into `person`).
- `shape/approve-after-gap-rounds.md` (scope shape): applies only if a shape review runs out of rounds.
- `config/intl-varies.md`, `config/name-kind-messages.md`: do not match. No new kind, no Intl call.
- `config/live-check-own-command.md`: does not match. This task has no live check.
- `cli/*.md`, `npm/*.md`, `github/rest-only.md`: do not match. No CLI, no dependency, no GitHub.

## 6. Notes for this task

- The HL-201, HL-202 and HL-205 test files and fixtures are approved test files. Do not change them. A change to `load-repo.ts` or `parse-yaml.ts` must keep every one of their tests passing as is.
