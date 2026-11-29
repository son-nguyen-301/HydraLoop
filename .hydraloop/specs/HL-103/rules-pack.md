# Rules pack: HL-103

Built by run 20261129-1036-eb19. The builder, the tester and the reviewers get this same pack.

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

- `CLAUDE.md` "Build and test": the checks are `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`, plus `cd planning && npm ci && npm run check`. This task adds `npm run lint`. Once it exists it must pass.
- `CONTRIBUTING.md` and `docs/architecture.md` do not exist yet (HL-108, HL-109).
- Owner paths (`hydraloop.yaml` `merge.owner_paths`): `.hydraloop/LOOP.md`, `hydraloop.yaml`, `planning/`, `.github/workflows/planning-sync.yml`, `.github/workflows/hydraloop-sweep.yml`, `.github/hydraloop/`. A task PR that touches one waits for Son. This task must not touch them, so the formatter and linter must not rewrite them.
- Guard paths include `src/core/markers/` and `.github/`. A diff that touches one gets a second, security-only reviewer.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. For this task: the style changes must not change what any code in `src/` does.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-004 Pin `typescript` to `~6.0.3`; typescript-eslint 8.x supports only `typescript <6.1.0`. For this task: keep the pin. typescript-eslint must be 8.x.
- D-005 Vitest 4.1.x; tests need Node 20.19 or newer. For this task: a lint tool that needs Node 20.19 does not raise the floor.
- D-006 `npm run typecheck` uses `tsconfig.test.json` (src, test, vitest.config.ts). `npm run build` uses `tsconfig.json` (src only). For this task: typed lint rules can use `tsconfig.test.json` to cover the tests.
- D-007, D-011: dependencies are pinned with `~` to a minor line.
- D-001 to D-003, D-008 to D-019 are in force and not touched by this task.
- Pending in open task PRs: none (no other task PR is open).
- Draft in this PR (`decisions.md`): the style rules and what Prettier and ESLint skip.

## 5. Memory (.hydraloop/memory/)

Applied:
- `npm/lockfile-npm11.md` "Change the lockfile with npm 11, even when npm 10.9 does not crash". The install uses `npx -y npm@11 install`; then check the lock diff only adds and a plain `npm ci` works.
- `npm/install-edgesout-crash.md` "npm 10.9 crashes on npm install of Vitest; use npm 11 for the install". Same step.
- `review/parallel-reviewers-one-worktree.md` "Two reviewers in one worktree must not both run npm ci". The parallel reviewers are told not to run `npm ci`.

Read, not applied:
- `cli/*`, `config/*` and `markers/*`: their scopes match, since the reformat and the lint fixes touch `src/cli/`, `src/core/config/` and `src/core/markers/`. They are about what the code does, and this task changes only style. The markers guards (`markers/html-comment-enders.md`, `markers/null-prototype-table.md`) must still hold after the reformat; the review checks that.
- `github/rest-only.md`: no GitHub code changes.
- `shape/approve-after-gap-rounds.md`: small depth has no shape reviewer.
