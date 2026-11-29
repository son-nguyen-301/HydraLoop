# Rules pack: HL-109

Built by run 20261129-1235-d50a. The builder, the tester and the reviewers get this same pack.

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
- `CLAUDE.md` "Who may merge": Son merges; the task runner may merge as `.hydraloop/LOOP.md` says. The doc must not state a looser rule.
- `CONTRIBUTING.md` (HL-108): PR rules, add a command, tests. The doc must agree with it, and must not repeat its steps; link it instead.
- `README.md` "The parts": the short form of the same parts. The doc and README must say the same thing about each part and about what exists today.
- `docs/architecture.md` does not exist yet (this task adds it). Once it lands it is a convention file (`hydraloop.yaml` `rules.conventions`): every rule in it binds later tasks. So each rule it states names what backs it (memory `docs/rule-needs-a-decision.md`).
- Owner paths (`merge.owner_paths`): `.hydraloop/LOOP.md`, `hydraloop.yaml`, `planning/`, `.github/workflows/planning-sync.yml`, `.github/workflows/hydraloop-sweep.yml`, `.github/hydraloop/`. This task must not touch them. Guard paths: none touched.
- D-021: Prettier skips Markdown. Write the doc by hand.
- The doc must not claim what does not exist. Today: one CLI command (`version`); `src/mcp/` and `src/adapters/` are empty stubs; no GitHub client, no fake GitHub, no queue or loop commands; the loop is hand-run from `.hydraloop/LOOP.md` with a Claude routine as the trigger.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. The doc describes this split; it must say it the same way.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

The doc must agree with these where it touches them:
- D-001 the task runner builds this repo by LOOP.md until the core runs the loop. D-002 sprint planning. D-003 REST only for runs.
- D-008 exit codes, D-009 one result shape (`--json` is one JSON line; errors on stderr). The MCP server returns the same JSON (E10).
- D-017 cloud run versus local run; a cloud run never reads the global file.
- D-018 and D-019 the marker kinds and text: live state on GitHub is kept in markers.
- D-022 CI on every PR.
- D-004 to D-007, D-010 to D-016, D-020, D-021 are tool pins and config internals; the doc does not describe them.
- Pending in open task PRs: none (no other task PR is open).
- Draft in this PR: none planned.

## 5. Memory (.hydraloop/memory/)

Applied:
- `docs/rule-needs-a-decision.md` "A rule written in a doc needs a decision or the code behind it": each rule in the doc names its backing; the doc adds no unbacked rule.
- `shape/diff-scope-allows-memory.md` "A diff touches only proof item must also allow .hydraloop/memory/": the diff-scope item allows `.hydraloop/memory/` (not `archive/`).
- `review/memory-scope-wording.md` "In the rules pack, say read, not applied when a memory scope matches": this list names each entry whose scope matches.
- `review/parallel-reviewers-one-worktree.md` "Two reviewers in one worktree must not both run npm ci": reviewers are told `node_modules` is installed and not to run `npm ci`.
- `npm/npx-no-swallows-name.md` (scope `.hydraloop/specs/`): no proof calls a tool through `npx`.
- `docs/reader-run-last.md` "Run the fresh reader agent after the last README change, not before review": item 1 runs after the doc text is settled, and again after each later doc change.
- `shape/approve-after-gap-rounds.md` "When shape review rounds run out with only gaps left, Son approves the stage as is": the test spec still had "changes needed" after round 2, so the run asked Son with option (a) as the pick, and Son picked (a).
- `config/live-check-own-command.md` (scope `.hydraloop/specs/`): item 7, the live check, has exact steps and an exact pass, and the PR body gives the same steps.

Read, not applied:
- `ci/probe-pins-the-file.md`, `config/name-kind-messages.md`, `markers/read-rule-and-every-epic.md`: scope holds `.hydraloop/specs/`; this task runs no CI probe and adds no value kind or marker.
- `github/rest-only.md`: the doc says GitHub access in `src/` is REST only (hard rule 2, D-003). It writes no GitHub code.
- The other `cli/*`, `config/*`, `markers/*`, `npm/*` and `tooling/*` entries: their scopes and anchors are paths this diff does not touch.
