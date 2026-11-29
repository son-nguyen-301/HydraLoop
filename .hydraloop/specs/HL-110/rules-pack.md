# Rules pack: HL-110

Built by run 20261129-1447-6b31. The builder, the tester and the reviewers get this same pack.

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

- `CLAUDE.md` "Hard rules" and "Who may merge": the two sections `AGENTS.md` copies. The copy must be word for word.
- `CLAUDE.md` "Build and test": `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. The planning check is `cd planning && npm ci && npm run check`.
- `CONTRIBUTING.md`: tests live in `test/`, named `*.test.ts`; run `npm run format` and `npm run lint` before a commit; tests never call real external services.
- `docs/architecture.md` (HL-109): a line marked planned is not a rule in force. Lines 81 and 90 name HL-110 as the task that adds "no queue file" and "no STATUS.md"; this task must leave them true.
- `.hydraloop/DECISIONS.md` header: one row per decision in force; a task PR writes drafts in `decisions.md` and Land numbers them. A change is a new row that names the row it replaces.
- Owner paths (`merge.owner_paths`): `.hydraloop/LOOP.md`, `hydraloop.yaml`, `planning/`, `.github/workflows/planning-sync.yml`, `.github/workflows/hydraloop-sweep.yml`, `.github/hydraloop/`. This task must not touch them. Guard paths: none touched.
- D-020: Prettier and ESLint cover `test/`. D-021: Prettier skips Markdown, so `AGENTS.md` and the drafts are written by hand.
- The design doc cannot be read in this session (Claude Docs, no connector). The drafts take text and reasons from the plan's copy in `planning/`; a row must not claim code that is not there.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. The model-routing row must agree: the core picks a model name, the agent makes the call.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-001 to D-022 stay unchanged, word for word. The drafts add rows only and replace none.
- D-001 the hand-run loop, D-003 REST only, D-017 cloud versus local run (the global-config draft points to it), D-004, D-005, D-007 (pins that build on Node 20), D-006 and D-020 (typecheck and lint cover `test/`), D-022 CI on every PR.
- Pending in open task PRs: none (no other task PR is open).
- Draft in this PR: 13 rows in `decisions.md` (12 owner decisions and the AGENTS.md copy rule).

## 5. Memory (.hydraloop/memory/)

Applied:
- `docs/rule-needs-a-decision.md` "A rule written in a doc needs a decision or the code behind it": `AGENTS.md`'s copy rule gets draft row 13, and the architecture.md lines name their D-rows.
- `docs/fix-reader-findings-by-cutting.md` "Fix a fresh reader's doc finding by cutting or marking planned, not by adding a new claim": each draft marks its planned part and names the epic.
- `docs/word-checks-need-a-name-match.md` "A doc proof that checks a name must match it as a name": the section checks match the `## ` heading lines exactly, case-sensitive.
- `shape/diff-scope-allows-memory.md` "A diff touches only proof item must also allow .hydraloop/memory/": item 9 allows `.hydraloop/memory/` (not `archive/`).
- `review/memory-scope-wording.md` "In the rules pack, say read, not applied when a memory scope matches": this list names each matching entry.
- `review/parallel-reviewers-one-worktree.md` "Two reviewers in one worktree must not both run npm ci": reviewers are told `node_modules` is installed and not to run `npm ci`.
- `tooling/format-and-lint-before-commit.md` "Run npm run format and npm run lint before each commit of code": the new test file is in `test/`.
- `npm/npx-no-swallows-name.md` (scope `.hydraloop/specs/`): a proof that calls a tool through `npx` uses `npx --no --offline <tool>`.
- `config/live-check-own-command.md` (scope `.hydraloop/specs/`): the live item has exact steps and an exact pass, and the PR body gives the same steps.

Read, not applied:
- `docs/reader-run-last.md`: no fresh-reader proof in this task.
- `shape/approve-after-gap-rounds.md`: small depth, no shape reviewer rounds.
- `ci/probe-pins-the-file.md`, `config/name-kind-messages.md`, `markers/read-rule-and-every-epic.md`: scope holds `.hydraloop/specs/`; this task runs no CI probe and adds no value kind or marker.
- The other `cli/*`, `config/*`, `markers/*`, `npm/*` and `github/*` entries: their scopes and anchors are paths this diff does not touch.
