# Rules pack: HL-201

Built by run 20261128-1802-9322. The builder, the tester and the reviewers get this same pack.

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

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. For this task: `src/core/config/schema.ts` is a pure data check. It reads no file, calls no model, no GitHub and no agent.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-001 The task runner builds this repo one task at a time.
- D-002 Planning mode is sprint.
- D-003 Runs use `gh api` (REST). Never `gh issue`, `gh pr` or GraphQL.
- D-004 Pin `typescript` to `~6.0.3`. Do not change it.
- D-005 Pin `vitest` and `@vitest/coverage-v8` to `~4.1.12`. Do not change it.
- D-006 `npm run typecheck` uses `tsconfig.test.json` (src, test, vitest.config.ts); `npm run build` uses `tsconfig.json` (src only).
- D-007 Use commander `~14.0.3`. Do not change it.
- D-008 Exit codes come from one table in `src/core/errors.ts`. `CONFIG_INVALID` is 20. This task throws nothing yet; HL-202 maps schema errors to `CONFIG_INVALID`.
- D-009 Error output format. Not touched by this task.
- D-010 CLI help text is lower case. Not touched by this task.
- Pending in open task PRs: none (no other task PR is open).
- Drafts in this PR (`decisions.md`): the zod and yaml pins, and the rule for unknown keys.

## 5. Memory (.hydraloop/memory/)

- `npm/lockfile-npm11.md` (scope `package.json`, `package-lock.json`): applied. Add zod and yaml with `npx -y npm@11 install`, check the lockfile diff adds only them, then check a plain `npm ci`.
- `npm/install-edgesout-crash.md` (scope `package.json`, `package-lock.json`): applied with the entry above (use npm 11 for the install).
- `cli/bin-proofs.md` (scope `src/cli/`, `package.json`): matches by scope, since this task changes `package.json`, but does not apply. It is about proving the bin, and this task does not change the bin.
- `cli/catch-everything.md` (scope `src/cli/`, `src/core/errors.ts`): does not match. This task touches neither.
- `github/rest-only.md`: does not match.

## 6. Notes for this task

- The design doc lives in Claude Docs. This cloud session has no Claude Docs connector, so it cannot read the Homereel example. The block list comes from story 2.1 (#20), the epics in `planning/epics/` (E02, E05, E07, E14) and this repo's own `hydraloop.yaml`, whose header says its keys follow the design doc.
