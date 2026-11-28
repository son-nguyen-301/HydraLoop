# Rules pack: HL-106

Built by run 20261128-1734-0df4. The builder, the tester and the reviewers get this same pack.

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

- `CLAUDE.md` "Build and test": the checks are `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`, plus `cd planning && npm run check`. `npm run lint` does not exist yet (HL-103 is open), so it is "not added yet" (LOOP.md section 10).
- `CONTRIBUTING.md` and `docs/architecture.md` do not exist yet (HL-108, HL-109).

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. For this task: `src/core/errors.ts` holds only the error type and a fixed table. It never calls a model and never depends on an agent or on the CLI.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-001 The task runner builds this repo one task at a time.
- D-002 Planning mode is sprint.
- D-003 Runs use `gh api` (REST). Never `gh issue`, `gh pr` or GraphQL.
- D-004 Pin `typescript` to `~6.0.3`. Do not change it.
- D-005 Pin `vitest` and `@vitest/coverage-v8` to `~4.1.12`. Do not change it.
- D-006 `npm run typecheck` uses `tsconfig.test.json` (src, test, vitest.config.ts); `npm run build` uses `tsconfig.json` (src only).
- D-007 Use commander `~14.0.3` as the CLI parser. Do not change it.
- Pending in open task PRs: none (no other task PR is open).
- Drafts in this PR (`decisions.md`): the exit code table, the `USAGE` code, and the error line format.

## 5. Memory (.hydraloop/memory/)

- `cli/bin-proofs.md` (scope `src/cli/`, `package.json`): applied. A run proof of the built bin uses `node dist/cli/main.js`, which needs no exec bit.
- `npm/install-edgesout-crash.md`, `npm/lockfile-npm11.md` (scope `package.json`, `package-lock.json`): not applied. This task adds no dependency.
- `github/rest-only.md` (scope `src/core/github/`, `.github/`, `planning/scripts/`): does not match. Not applied.

## 6. Notes from earlier tasks

- Issue #10 has a note from HL-105 (PR #388): the CLI catch lives in `src/cli/run.ts` (`runCli`), not `main.ts`. `runCli` returns 1 for every failure as a stop-gap. `src/cli/main.ts` calls `readVersion()` before `runCli`, so a broken `package.json` gives a stack trace. Help text mixes lower case option lines with capitalised command summaries; pick one.
