# Spec: HL-109 Write docs/architecture.md

## Goal

A reader opens `docs/architecture.md` and learns how HydraLoop is built: the parts, what each one does and does not do, how they connect, and where state lives. Each part says what exists today and what is planned.

## In scope

- `docs/architecture.md`, new, with one section per part:
  - **The split**: the core does the fixed steps (one right answer), the agent does the thinking steps (build, triage, review). P-001, hard rule 3.
  - **Core** (`src/core/`): fixed steps only, never calls a model, never depends on an agent. What is in it today.
  - **CLI and MCP server**: two front doors to the same core. The CLI is `hydraloop` (`src/cli/`); the MCP server (`src/mcp/`, planned in E10) gives each run command as an MCP tool with the same JSON result as `--json`.
  - **Adapters** (`src/adapters/`): thin, one per agent; they tell one agent how to call the core; no agent logic in the core. Planned: Claude Code (E10), then Codex, Gemini CLI and Antigravity (E13).
  - **Triggers**: what starts a run: `claude-routine`, `github-actions`, `local`, the `trigger` key in `hydraloop.yaml`. The `loop-go` label and the chain. Today: a Claude routine runs `.hydraloop/LOOP.md`.
  - **State model**: live state in GitHub (issues, labels, PRs, comments with `hydraloop:` markers, milestones); history in merged PRs and closed issues; the repo keeps only `.hydraloop/DECISIONS.md`, specs and memory. No queue file and no status file.
  - **Config**: `hydraloop.yaml` in the repo, the global file only on a local run (D-017). Short, with links.
  - Links: the design doc, README, CONTRIBUTING, DECISIONS, LOOP.md.
- `README.md`: one line that links `docs/architecture.md`. Nothing else in README changes.
- The spec folder for HL-109.

## Out of scope

- Any change to `src/`, `test/`, `package.json`, `CONTRIBUTING.md`, `CLAUDE.md` or an owner path.
- `AGENTS.md` and decision seeding (HL-110).
- New rules or decisions. The doc only states rules that a hard rule, a D-row, P-001 or LOOP.md already holds.
- Per-command detail of later epics. The doc names the epic instead.

## Acceptance items

| # | Proof | Item |
| --- | --- | --- |
| 1 | run | The issue's check: a fresh reviewer agent checks each part (the split, core, CLI, MCP server, adapters, triggers, state model) against the design as the plan copies it (`planning/project.yaml`, the HL-109 text and story 1.1 in E01, E2, E3, E4, E10, E13) and against the code, and reports no part that is missing, wrong, or claims code that is not there. It also reports no rule in the doc that lacks a named backing (hard rule, D-row, P-001, LOOP.md or code). |
| 2 | command | The doc has a section for each part the issue names: core, CLI, MCP server, adapters, triggers, state model. It names the three triggers `claude-routine`, `github-actions` and `local`, and the three things the repo keeps: `DECISIONS.md`, specs and memory. It says the core never calls a model, and that the CLI and the MCP server are two front doors to the same core. |
| 3 | command | Every relative link in the doc points to a file or folder on the branch. Every repo path in backticks exists on the branch, or its line says the path is planned (for example "not built yet" or "planned"), apart from placeholders with `<...>`. The doc holds no emoji. |
| 4 | command | `README.md` links `docs/architecture.md`, and every other line of README is unchanged. |
| 5 | command | The other checks still pass: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `cd planning && npm ci && npm run check`. |
| 6 | command | The PR diff touches only `docs/architecture.md`, `README.md`, files under `.hydraloop/specs/HL-109/`, and files under `.hydraloop/memory/` (not `archive/`). |
| 7 | live | Son reads `docs/architecture.md` beside the design doc and finds no part that differs from it. This session cannot read the design doc (Claude Docs, no connector). |
