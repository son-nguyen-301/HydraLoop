# Rules pack: HL-102

Built by run 20261128-1653-68eb. The builder, the tester and the reviewers get this same pack.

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

- `CLAUDE.md` "Build and test": once `package.json` exists, the checks are `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. A check whose script does not exist yet is "not added yet" (LOOP.md section 10). Lint comes in HL-103. This task adds `npm test`.
- `CONTRIBUTING.md` and `docs/architecture.md` do not exist yet (HL-108, HL-109).

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. For this task: the sample test only imports `src/core`; no agent code goes there.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-001 The task runner builds this repo one task at a time, as `.hydraloop/LOOP.md` says.
- D-002 Planning mode is sprint.
- D-003 Runs use `gh api` (REST). Never `gh issue`, `gh pr` or GraphQL.
- D-004 Pin `typescript` to `~6.0.3`. For this task: do not change the TypeScript pin.
- Pending in open task PRs: none (no other task PR is open).
- Draft in this PR (`decisions.md`): pin Vitest to `~4.1.12` for Node 20; typecheck through `tsconfig.test.json`.

## 5. Memory (.hydraloop/memory/)

- `github/rest-only.md`: scope `src/core/github/`, `.github/`, `planning/scripts/`. Does not match the files this task touches. Not applied.
- No other entries.
