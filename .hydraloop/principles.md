# Principles

How code is written in this repo. One entry per principle: what to do, why, which paths it covers, and where it came from.

- `source: owner` means Son wrote it. A run never changes it; it can only propose a change under "Principle changes for approval" in the PR description.
- `source: derived` means a run found it in the code. Each one names 2 or 3 files as evidence. A change to a derived principle rides the task PR.

There is no code yet, so there are no derived principles. Epic E9 adds `hydraloop principles derive`, which fills this file from the code.

## P-001 Fixed steps live in the core, judgment lives in the agent

- **Do:** put every step that has one right answer (labels, locks, counts, numbering, merges) in `src/core/`. Leave build, triage and review to the agent.
- **Why:** the model spends tokens on fixed steps and can get them wrong.
- **Paths:** `src/`
- **Source:** owner (the HydraLoop design doc)
