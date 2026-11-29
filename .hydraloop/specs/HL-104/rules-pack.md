# Rules pack: HL-104

Built by run 20261129-1114-cbeb. The builder, the tester and the reviewers get this same pack.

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

- `CLAUDE.md` "Build and test": `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. The CI job runs exactly these. The `planning/` check runs in Son's `planning-sync.yml`, not here.
- `CONTRIBUTING.md` and `docs/architecture.md` do not exist yet (HL-108, HL-109).
- Owner paths (`merge.owner_paths`): `.hydraloop/LOOP.md`, `hydraloop.yaml`, `planning/`, `.github/workflows/planning-sync.yml`, `.github/workflows/hydraloop-sweep.yml`, `.github/hydraloop/`. This task must not touch them. `.github/workflows/ci.yml` is not one.
- Guard paths include `.github/`. This diff touches it, so review gets a second, security-only reviewer.
- The existing workflows in `.github/workflows/` set `permissions`, `timeout-minutes` and a header comment, and use `actions/checkout@v4` and `actions/setup-node@v4`.
- D-021: Prettier and ESLint skip `.github/`, so the new YAML is not formatted by a tool. Write it by hand in the style of the existing workflows (two-space indent, single quotes where quotes are needed).

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. Not touched: this task adds no `src/` code. CI runs no model and holds no agent key.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-005: tests need Node 20.19 or newer. For this task: `node-version: 20` (latest 20.x), never a pin below 20.19.
- D-006: `npm run typecheck` uses `tsconfig.test.json`, `npm run build` uses `tsconfig.json`. CI runs the scripts as they are.
- D-017: `GITHUB_ACTIONS=true` makes a run a cloud run. The tests pass their env in by hand; a green CI run proves they hold under the job's env.
- D-020, D-021: `npm run lint` is ESLint with type-checked rules; it skips `.github/`.
- D-001 to D-004, D-007 to D-016, D-018, D-019 are in force and not touched by this task.
- Pending in open task PRs: none (no other task PR is open).
- Draft in this PR (`decisions.md`): the CI workflow's shape, if the review agrees it is a choice worth a row.

## 5. Memory (.hydraloop/memory/)

Applied:
- `github/rest-only.md` "Cloud sessions reach GitHub through REST only, and cannot delete branches". Its scope holds `.github/`. The proofs read check runs with `gh api` REST, and the lint-error probe goes on this task branch, not on a new branch that could never be deleted. A write that answers "Something went wrong" is checked before a retry.
- `npm/npx-no-swallows-name.md` "With npm 10.9, `npx --no <tool>` does not run the tool". Any local proof that runs a tool calls `node_modules/.bin/<tool>` or `npx --no --offline <tool>`.
- `review/parallel-reviewers-one-worktree.md` "Two reviewers in one worktree must not both run npm ci". The parallel reviewers are told not to run `npm ci`.
- `review/memory-scope-wording.md` "In the rules pack, say read, not applied when a memory scope matches". This list names each entry whose scope matches.

Read, not applied:
- `npm/lockfile-npm11.md`, `npm/install-edgesout-crash.md`: scope `package.json`, `package-lock.json`. This task does not change them. CI uses `npm ci` on the committed lockfile, which the second entry says works.
- `tooling/format-and-lint-before-commit.md`: scope `src/`, `test/`, the lint and format configs. This task adds no code there. It holds for the lint-error probe commit only in reverse: that commit breaks lint on purpose and is taken back out.
- `config/live-check-own-command.md`: scope `.hydraloop/specs/`. Holds if a live check is needed; none is planned.
- `shape/approve-after-gap-rounds.md`: small depth has no shape reviewer.
- `config/name-kind-messages.md` "A design that adds a value kind names its exact message and its one line per bad value": its scope holds `.hydraloop/specs/`, which this diff touches. Not applied: this task adds no value kind and no config message.
- `markers/read-rule-and-every-epic.md` "A marker design needs a read rule per field and a grep of every epic for that marker": its scope holds `.hydraloop/specs/`. Not applied: this task adds no marker kind or field.
- The other `cli/*`, `config/*` and `markers/*` entries: their scopes are only `src/` and `test/` paths, which this task does not touch.
