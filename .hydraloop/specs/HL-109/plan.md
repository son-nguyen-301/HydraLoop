# Plan: HL-109 Write docs/architecture.md

## Files

- `docs/architecture.md` (new): the split, core, CLI and MCP server, adapters, triggers, state model, config, links.
- `README.md` (change): one line in the link list at the top: `- Architecture: [docs/architecture.md](docs/architecture.md) says how the parts fit.`
- `.hydraloop/specs/HL-109/`: investigation, rules pack, spec, plan, tests, the proof script the tester writes, evidence.

## Steps

1. Tester writes `tests.md` and a proof script for items 2 to 6, runs it before the build, records the failures.
2. Write `docs/architecture.md`. Take each part from the planning sources named in `investigation.md`. Check each "today" line against `src/`. Give each rule its backing in brackets or in the same sentence (hard rule n, D-0NN, P-001, LOOP.md section n).
3. Add the README line.
4. Run the proof script. Fix the doc until items 2 to 6 pass.
5. Run item 1 with a fresh reviewer agent once the doc text is settled (memory `docs/reader-run-last.md`). Save its report as evidence.
6. Add the live check (item 7) to the PR body.

## Tests to add

No `src/` code, so no unit tests (hard rule 4). The proofs are command proofs in one script in the spec folder, plus the item 1 run proof.

## Risks

- The plan's copy of the design may miss a part the design doc has. Item 7 sends that to Son.
- The doc rots when a part lands (E3, E10, E13). Each "today" line says which epic changes it, so the task that lands it knows to update the doc.
- A rule with no backing becomes a convention later reviewers enforce. Item 1 checks each rule.
