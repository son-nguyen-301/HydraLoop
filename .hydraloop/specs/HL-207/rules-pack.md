# Rules pack: HL-207

Built by run 20261129-0611-c239. The builder, the tester and the reviewers get this same pack.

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
- Hard rule 4 for this task: no test reads `process.env`, the real home folder or the real `~/.hydraloop`. This session runs with `CLAUDE_CODE_REMOTE=true`, and CI will run with `GITHUB_ACTIONS=true`. Each test passes its own env and its own home folder (a fresh temp folder, removed after the test), like `test/core/config/load-global.test.ts`.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. For this task: the cloud check and the choice of loaders are fixed rules with one right answer. They call no model, no GitHub and no agent.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-001 to D-003: the runner, sprint planning, REST only. Not touched.
- D-004, D-005, D-007: the typescript, vitest and commander pins. Do not change them.
- D-006 `npm run typecheck` covers `src/`, `test/` and `vitest.config.ts`; `npm run build` covers only `src/`.
- D-008, D-009: exit codes and the one-line error. A bad config still throws `ConfigError` (`CONFIG_INVALID`). No failure prints on stdout.
- D-010 CLI help text is lower case. Not touched.
- D-011 zod `~4.6.7` and yaml `~2.9.1`. Add no dependency.
- D-012 Unknown keys are kept, with a warning each.
- D-013 The config line format. New lines this task writes follow it where they name a file.
- D-014 The global file fills no defaults.
- D-015 The home folder rule: `HYDRALOOP_HOME`, else `~/.hydraloop`. A missing global file gives null.
- D-016 The merge rule: `mergeConfig(global, repoInput)`; `mergeConfig(null, ...)` is the repo alone.
- Pending in open task PRs: none (no other task PR is open).
- Drafts in this PR (`decisions.md`): see that file.

## 5. Memory (.hydraloop/memory/)

- `config/source-map-empties.md` (scope `src/core/config/`, anchor `merge.ts`, unchanged since captured): applied as a check. `loadConfig` passes the sources through from `mergeConfig` as they are; on a cloud run no source may be `global`.
- `config/string-kinds.md` (scope `src/core/config/`): applied to the env values. Test each env signal with an empty value, a value of only spaces, spaces at the ends, other case, and other values such as `1` and `false`.
- `shape/approve-after-gap-rounds.md` (scope shape, qa, captured 2026-11-29, fresh): applies only if a shape review runs out of rounds.
- `config/zod-issue-internals.md`, `config/intl-varies.md`, `config/name-kind-messages.md`: do not match. No schema, no kind, no Intl call.
- `config/live-check-own-command.md`: does not match. This task has no live check.
- `cli/*.md`, `npm/*.md`, `github/rest-only.md`: do not match. No CLI, no dependency, no GitHub.

## 6. Notes for this task

- The HL-201, HL-202, HL-205 and HL-206 test files and fixtures are approved test files. Do not change them. `test/core/config/merge-loaders.test.ts` pins the keys of `loadRepoConfig` and `parseRepoConfig` results; do not change those loaders' shapes.
