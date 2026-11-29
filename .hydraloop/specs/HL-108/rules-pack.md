# Rules pack: HL-108

Built by run 20261129-1146-472d. The builder, the tester and the reviewers get this same pack.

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

- `CLAUDE.md` "Build and test": `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. The planning check is `cd planning && npm ci && npm run check`.
- `CLAUDE.md` "Who may merge": Son merges; the task runner may merge as `.hydraloop/LOOP.md` says. CONTRIBUTING must say the same, not a looser rule.
- `CONTRIBUTING.md` does not exist yet (this task adds it). `docs/architecture.md` does not exist yet (HL-109). Do not link it.
- `README.md` holds Son's own text (the intro, links and "The loop"). Keep its facts. Do not drop a link.
- Owner paths (`merge.owner_paths`): `.hydraloop/LOOP.md`, `hydraloop.yaml`, `planning/`, `.github/workflows/planning-sync.yml`, `.github/workflows/hydraloop-sweep.yml`, `.github/hydraloop/`. This task must not touch them. Guard paths: none touched.
- D-021: Prettier skips Markdown. Write the docs by hand.
- The docs must not claim what does not exist: no npm package yet (story 1.4), no fake GitHub yet, no MCP server or adapter code yet (empty stubs), one CLI command (`version`).

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. This task adds no `src/` code. CONTRIBUTING's "add a command" steps must keep it: fixed-step logic goes in `src/core/`, the command only calls it.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

The docs must agree with these where they touch them:
- D-004 TypeScript `~6.0.3`; D-005 Vitest `~4.1.12`, tests need Node 20.19 or newer; D-007 commander `~14.0.3`.
- D-006 `typecheck` uses `tsconfig.test.json`, `build` uses `tsconfig.json` (only `src/`).
- D-008 exit codes table in `src/core/errors.ts`; D-009 one error line, `HydraError` picks the code; D-010 help text is lower case.
- D-020 Prettier and ESLint settings, a rule is turned off on one line only with a reason; D-021 what they skip.
- D-022 CI on every PR, `check (node 20)` and `check (node 22)`.
- D-001 to D-003: the runner flow, sprint planning, REST only.
- D-011 to D-019 are config and marker internals; the docs do not describe them.
- Pending in open task PRs: none (no other task PR is open).
- Draft in this PR: none planned.

## 5. Memory (.hydraloop/memory/)

Applied:
- `npm/install-edgesout-crash.md` "npm 10.9 crashes on npm install of Vitest; use npm 11 for the install" and `npm/lockfile-npm11.md` "Change the lockfile with npm 11, even when npm 10.9 does not crash": CONTRIBUTING tells contributors to set up with `npm ci`, and to change dependencies with npm 11.
- `cli/bin-proofs.md` "Prove the hydraloop bin through a real npm link, not a bare symlink": the quick start runs `node dist/cli/main.js`, which needs no exec bit, and does not tell a reader to symlink the bin.
- `tooling/format-and-lint-before-commit.md` "Run `npm run format` and `npm run lint` before each commit of code": CONTRIBUTING says so, and gives the one-line rule-off form.
- `npm/npx-no-swallows-name.md` "With npm 10.9, `npx --no <tool>` does not run the tool": any proof that runs a tool calls `node_modules/.bin/<tool>` or an npm script.
- `review/parallel-reviewers-one-worktree.md` "Two reviewers in one worktree must not both run npm ci": parallel reviewers are told not to run `npm ci`.
- `review/memory-scope-wording.md` "In the rules pack, say read, not applied when a memory scope matches": this list names each entry whose scope matches.

Read, not applied:
- `config/live-check-own-command.md`: scope `.hydraloop/specs/`. Holds if a live check is needed; none is planned.
- `shape/approve-after-gap-rounds.md`: small depth has no shape reviewer.
- `config/name-kind-messages.md`, `markers/read-rule-and-every-epic.md`: scope holds `.hydraloop/specs/`. This task adds no value kind and no marker.
- `ci/probe-pins-the-file.md`: scope `.hydraloop/specs/`. This task runs no CI fail probe.
- `github/rest-only.md`: CONTRIBUTING's PR rules say GitHub code in `src/` uses REST only, which is hard rule 2. Nothing else here calls GitHub.
- The other `cli/*`, `config/*` and `markers/*` entries: their scopes and anchors are paths this diff does not touch.
