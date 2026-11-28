# HydraLoop

HydraLoop turns the task runner flow into one plugin that works in any coding agent. A small core (a CLI and an MCP server) does the fixed steps: lock, pick, label, merge, chain. The agent does only the thinking steps: build, triage and review.

- Design: [HydraLoop plugin design](https://claude.ai/code/artifact/a14891a2-9485-4b29-bf29-a4291b30ccc4)
- Plan: [planning/](planning/README.md) holds the releases, sprints, epics, stories and tasks. [planning/BACKLOG.md](planning/BACKLOG.md) is the overview.
- Board: GitHub Issues and the "HydraLoop" GitHub Project.

## The loop

The HydraLoop task runner builds this repo with the HydraLoop flow, one task per run, until the HydraLoop core can run the loop itself.

- Runbook: [.hydraloop/LOOP.md](.hydraloop/LOOP.md). Config: [hydraloop.yaml](hydraloop.yaml).
- Setup and the scheduled task prompt: [.hydraloop/ROUTINE.md](.hydraloop/ROUTINE.md).
- Decisions: [.hydraloop/DECISIONS.md](.hydraloop/DECISIONS.md). Memory: [.hydraloop/memory/](.hydraloop/memory/).
- Sweep: [.github/workflows/hydraloop-sweep.yml](.github/workflows/hydraloop-sweep.yml) restarts a chain that stopped with no reason.
