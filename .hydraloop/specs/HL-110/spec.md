# Spec: HL-110 Seed DECISIONS.md, CLAUDE.md and AGENTS.md

Depth small: short and self-checked.

## Goal

`.hydraloop/DECISIONS.md` lists the owner's decisions from the design with D-numbers, and `AGENTS.md` gives Codex and other agents the same hard rules and merge rule as `CLAUDE.md`, kept the same by a test.

## In scope

- `.hydraloop/specs/HL-110/decisions.md`: the 12 owner decisions as drafts, dated 2026-11-27, and one convention draft for the AGENTS.md copy.
- `AGENTS.md`, new: a short intro, a line that says `CLAUDE.md` is the source, then the "Hard rules" and "Who may merge" sections copied word for word.
- `test/docs/agent-files.test.ts`, new: fails when either section differs between the two files.
- At Land: the 13 rows added to `.hydraloop/DECISIONS.md` as D-023 to D-035, and `docs/architecture.md` lines 81 and 90 changed to name the D-numbers of "no queue file" and "no STATUS.md" instead of "HL-110 adds them".
- The spec folder for HL-110.

## Out of scope

- Any change to `src/`, `CLAUDE.md`, `README.md`, `CONTRIBUTING.md` or an owner path.
- Any change to rows D-001 to D-022.
- Building any part the decisions describe.

## Acceptance items

| # | Proof | Item |
| --- | --- | --- |
| 1 | command | The issue's check: after Land, `grep -c '^\| D-' .hydraloop/DECISIONS.md` prints 15 or more. It prints 35: D-001 to D-035, each number once, in order. |
| 2 | command | After Land, rows D-001 to D-022 are unchanged: `git diff origin/main -- .hydraloop/DECISIONS.md` has no removed line, and its 13 added lines are D-023 to D-035. |
| 3 | command | `decisions.md` has 13 draft rows. Rows 1 to 12 are dated 2026-11-27 and are, in order, the issue's list: TypeScript on Node 20, global config for local runs only, the `.hydraloop/` folder, cross-agent review, own memory, design approval, no scouting, no queue file, no STATUS.md, per-repo principles, checking results, model routing. Each has a non-empty Why. After Land, D-023 to D-035 hold the same Decision and Why text as the 13 drafts, in order. |
| 4 | command | The issue's check: the "Hard rules" section of `AGENTS.md` and of `CLAUDE.md` are the same (the diff of the two sections, from the `## Hard rules` line to the next `## ` line, is empty). The same holds for "Who may merge". |
| 5 | command | `AGENTS.md` has a line before its first copied section that names `CLAUDE.md` as the source. `AGENTS.md` holds no emoji. |
| 6 | test | `test/docs/agent-files.test.ts` passes on the branch, and fails when a copied section in `AGENTS.md` differs from `CLAUDE.md` or is missing. |
| 7 | command | After Land, `docs/architecture.md` no longer says HL-110 adds the decisions or that they are planned; lines 81 and 90 name the D-numbers for "no queue file" and "no STATUS.md", and those rows say that. |
| 8 | command | The checks pass: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `cd planning && npm ci && npm run check`. |
| 9 | command | The PR diff touches only `AGENTS.md`, `test/docs/agent-files.test.ts`, `.hydraloop/DECISIONS.md`, `docs/architecture.md`, files under `.hydraloop/specs/HL-110/`, and files under `.hydraloop/memory/` (not `archive/`). |
| 10 | live | Son opens the design doc's "Decisions from the owner" section beside `.hydraloop/DECISIONS.md` rows D-023 to D-034 and finds each owner decision there, with the same meaning and reason. This session cannot read the design doc (Claude Docs, no connector). |
