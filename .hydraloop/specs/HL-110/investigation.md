# Investigation: HL-110 Seed DECISIONS.md, CLAUDE.md and AGENTS.md

Run 20261129-1447-6b31. Issue #15, story #12 (1.5 Project docs and agent files), epic #1.

## What exists today

- `.hydraloop/DECISIONS.md` has D-001 to D-022. The issue says the drafts "get D-004 onward", but D-004 to D-022 were taken by tasks since the issue was written. The next free number is D-023.
- `CLAUDE.md` has the sections "Hard rules" (8 rules) and "Who may merge". It names no AGENTS.md.
- `AGENTS.md` does not exist.
- `docs/architecture.md` (HL-109) lines 81 and 90 say the "no queue file" and "no STATUS.md" owner decisions are planned and that HL-110 adds them. Those lines go stale when this task lands.
- No test reads a repo doc today. `vitest.config.ts` runs `test/**/*.test.ts`, and typecheck and lint cover `test/` (D-006, D-020).
- `.hydraloop/principles.md` holds P-001 (source owner).

## The design doc

The design lives in a Claude Docs document. This session cannot read it: the Artifact read gives only the viewer, and there is no Claude Docs connector. HL-108, HL-109, HL-201, HL-205 and HL-209 hit the same wall. The plan in `planning/` copies the design's owner decisions, so each draft takes its text and reason from there:

| # | Owner decision | Plan source |
| --- | --- | --- |
| 1 | TypeScript on Node 20 | E1 why ("The owner decided the core is TypeScript on Node 20"), story 1.4 (`npx hydraloop@1`) |
| 2 | Global config for local runs only | story 2.2 details, D-017 |
| 3 | `.hydraloop/` folder | E11 (setup PR, moves `head/` files into `.hydraloop/`), E12 why, E6, E8 |
| 4 | Cross-agent review | E13 why ("The owner decided on cross-agent review"), HL-1303, E9 why |
| 5 | Own memory | E8 goal and why |
| 6 | Design approval | E6 why, story "Approvers and park", the fresh-reviewer story |
| 7 | No scouting | E4 scope_out ("HydraLoop does not scout"), HL-518 |
| 8 | No queue file | E4 why |
| 9 | No STATUS.md | E4 status story ("There is no STATUS.md") |
| 10 | Per-repo principles | E9 why, story 9.3 |
| 11 | Checking results | E7 goal and why |
| 12 | Model routing | E14 goal and why ("The owner decided that the core picks the model for each step") |

So a live check stays: Son compares the 12 rows with the design doc's "Decisions from the owner" section.

## What the issue asks

1. The 12 owner decisions as drafts in `.hydraloop/specs/HL-110/decisions.md`, dated 2026-11-27, with the design's reason.
2. `AGENTS.md` with the "Hard rules" and "Who may merge" sections copied from `CLAUDE.md`, and a line that says `CLAUDE.md` is the source.
3. D-001 to D-003 unchanged. (All 22 rows stay unchanged.)

Story 1.5 adds: "CLAUDE.md and AGENTS.md hold the same hard rules."

## Depth

small, from the `size:small` label. Two new files, no `src/` code. The drafts are new rows; no row in force changes.

## Open questions

None that stop the task. Choices:

- **Keeping the copy the same.** A copy drifts the first time someone edits `CLAUDE.md`. A test, `test/docs/agent-files.test.ts`, compares the two sections in both files, so `npm test` and CI catch drift. It reads only repo files. That rule (AGENTS.md copies the two sections, CLAUDE.md is the source) is a new convention, so per memory `docs/rule-needs-a-decision.md` it is a 13th draft decision.
- **Planned parts.** Most owner decisions describe parts that are not built yet (E4, E6 to E9, E13, E14). Each row says the decision in the present tense, as the owner made it, and names the epic that builds it. It does not claim code that is not there.
- **Model routing and hard rule 3.** The core picks a model name from config; the agent makes the call. The row says it this way, as `docs/architecture.md` does.
- **`docs/architecture.md`.** Lines 81 and 90 say HL-110 adds the two decisions. At Land, once the numbers are known, the run changes those two lines to name the D-numbers. Without that the doc is wrong after the merge, so it is a blocker fix in this PR.
