# Plan: HL-110 Seed DECISIONS.md, CLAUDE.md and AGENTS.md

Depth small: short and self-checked.

## Files

| File | Change |
| --- | --- |
| `.hydraloop/specs/HL-110/decisions.md` | new: 13 draft rows (done in Investigate) |
| `AGENTS.md` | new |
| `test/docs/agent-files.test.ts` | new (written by the tester) |
| `.hydraloop/DECISIONS.md` | at Land only: 13 rows, D-023 to D-035 |
| `docs/architecture.md` | at Land only: lines 81 and 90 name the D-numbers |
| `.hydraloop/specs/HL-110/` | spec, plan, tests, rules pack, `proofs.sh`, evidence |

## Steps

1. The tester writes `tests.md` and `test/docs/agent-files.test.ts`. It fails first: `AGENTS.md` does not exist.
2. Write `AGENTS.md`: title, two lines on what the file is (the rules every agent follows here; Claude Code reads `CLAUDE.md`, other agents read this file), the line "`CLAUDE.md` is the source. When its Hard rules or Who may merge section changes, this file changes the same way in the same PR.", then the two sections copied byte for byte from `CLAUDE.md` with `awk`, so no hand copy slips. Then a short pointer to `CLAUDE.md` for build, test and memory.
3. Write `proofs.sh` for items 3, 4, 5, 8 and 9 now, and items 1, 2 and 7 for after Land. Each prints pass or fail per item and exits non-zero on a fail.
4. Run the checks and the proofs. Post `built`, then the proof table.
5. Review.
6. Land: add the 13 rows to `DECISIONS.md` with a script that reads `decisions.md` and writes `| D-0NN | <date> | ... |` rows, so the text is the same. Edit `docs/architecture.md` lines 81 and 90. Rerun `proofs.sh` (all items), commit the evidence, then merge.

## Tests to add

- `test/docs/agent-files.test.ts`: reads `CLAUDE.md` and `AGENTS.md` from the repo root (path from `import.meta.url`), takes each `## Hard rules` and `## Who may merge` section up to the next `## ` heading, and checks they are equal. It also checks the section reader on inline strings: a changed line, a missing section, and a section at the end of a file. It reads only repo files; no network. It sits in `test/docs/` because there is no `src/` folder for docs.

## Risks

- Copy drift by hand: avoided by copying with `awk` and by the test.
- A draft that claims code that is not there: each row names its epic as planned (memory `docs/fix-reader-findings-by-cutting.md`).
- The design doc may say a decision differently than the plan's copy: the live item sends it to Son.
- `docs/architecture.md` goes stale at merge: fixed at Land, item 7.
