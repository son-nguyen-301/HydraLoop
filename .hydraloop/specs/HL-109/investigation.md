# Investigation: HL-109 Write docs/architecture.md

Run 20261129-1235-d50a. Issue #14, story #12 (1.5 Project docs and agent files), epic #1.

## What exists today

- `docs/` does not exist. No architecture doc yet.
- `hydraloop.yaml` lists `docs/architecture.md` under `rules.conventions`, and LOOP.md section 5 reads it into every rules pack once it exists. So every rule written in it becomes a rule later reviewers enforce.
- `README.md` "The parts" (from HL-108) gives one line each for core, CLI, MCP server, adapters and triggers, and what exists today. It does not link an architecture doc.
- `src/core/`: `errors.ts` (exit codes, D-008), `env.ts` (cloud or local run, D-017), `config/` (repo and global config, merge, D-011 to D-016), `markers/` (marker kinds and text, D-018, D-019). `src/core/index.ts` says: fixed steps only, never calls a model.
- `src/cli/`: the `hydraloop` command (`main.ts`, `run.ts`, `registry.ts`, `output.ts`, `commands.ts`, `version.ts`). One command, `version`. `--json` prints one JSON line (D-009).
- `src/mcp/index.ts` and `src/adapters/index.ts`: empty stubs.
- No GitHub client yet (E3, Sprint 2). No queue, run, land or chain commands yet (E4, E5).
- `.github/workflows/`: `ci.yml` (D-022), `hydraloop-sweep.yml` (the sweep, LOOP.md section 19), `planning-sync.yml` (Son's planning tool).
- Today's loop is hand-run: `.hydraloop/LOOP.md` with a Claude routine as the trigger (D-001).
- `.hydraloop/`: `DECISIONS.md`, `memory/`, `specs/`, `principles.md`, `LOOP.md`, `ROUTINE.md`.

## The design doc

The design lives in a Claude Docs document. This session cannot read it: the Artifact read gives only the viewer, and there is no Claude Docs connector. HL-108, HL-201, HL-205 and HL-209 hit the same wall. The plan in `planning/` copies the design's parts, so this task takes them from there:

- Core, CLI, MCP server, adapters, triggers, state model: the HL-109 text and story 1.1 in `planning/epics/E01-foundation.yaml`.
- Core does fixed steps, agent does thinking steps: `planning/project.yaml`, E5 goal, P-001.
- MCP server: E10 story "MCP server: hydraloop mcp" (stdio, one tool per run command, the same JSON as `--json`).
- Adapters: E10 (Claude Code plugin: skills, reviewer subagent, hooks) and E13 ("an adapter is only a thin layer that tells one agent how to call it"; no agent-specific logic in the core).
- Triggers: E10 "claude-routine trigger", E13 "github-actions trigger" and "Build hydraloop daemon" (local). `trigger` is a `hydraloop.yaml` key with these three values (E2, `src/core/config/schema.ts`).
- State model: E3 ("GitHub is the only task list and holds all live state"), E4 ("There is no queue file", "There is no STATUS.md. History lives in merged PRs and closed issues"), story 2.4 (markers), E8 (memory in `.hydraloop/memory/`), E6 (specs in `.hydraloop/specs/<ID>/`).
- Global config only for local runs: E2 and D-017.

The issue's own proof is "the reviewer checks each part against the design doc". A reviewer here can read only the plan's copy. So the spec adds a live check: Son compares the doc with the design doc itself.

## What the issue asks

`docs/architecture.md` describes the parts: the core (fixed steps, no model), the CLI and the MCP server (two front doors to the same core), adapters (thin, one per agent), triggers (claude-routine, github-actions, local) and the state model (live state in GitHub, history in merged PRs, the repo keeps only DECISIONS.md, specs and memory). The story adds: the rule that the core does fixed steps and the agent does thinking steps.

## Depth

small, from the `size:small` label. One Markdown file, no `src/` code, no decision change.

## Open questions

None that stop the task. Choices:

- **What exists versus what is planned.** The doc describes the design, and marks each part that is not built yet, so it never claims code that is not there (as README does).
- **Rules in the doc.** Per memory `docs/rule-needs-a-decision.md`, each rule the doc states names what backs it: a hard rule, a D-row, P-001 or LOOP.md. The doc adds no new rule, so no draft decision.
- **A README link.** README's "The parts" is the short form of this doc. One line in README links the new doc, so a reader finds it. It is the only other file this task changes.
- **E14 says "the core picks the model for each step".** Hard rule 3 says the core never calls a model. Both hold: the core picks a model name from config (a fixed step); the agent calls the model. The doc says it this way.
