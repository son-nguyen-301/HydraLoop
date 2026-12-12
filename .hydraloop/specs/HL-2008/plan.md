# HL-2008 plan

## Files

- `CONTRIBUTING.md`, "Add a command": a new lead-in sentence, the new register block, and a paragraph on groups.
- `.hydraloop/specs/HL-2008/`: investigation, rules pack, spec, plan, tests, evidence, and the proof script if the tester writes one.

## Steps

1. A tester agent writes `tests.md` with the exact command for each proof, runs them on the current branch, and records that items 1 to 3 fail.
2. Build: edit `CONTRIBUTING.md`. Format the register block with Prettier in a scratch `.ts` file first, so the doc shows what Prettier gives.
3. Run every check and every proof. Save the evidence.
4. Review: one code reviewer. No guard path is touched.

## Tests to add

None in `test/`: the task has no `src/` code (hard rule 4). The proofs are commands and one run, listed in `tests.md`.

## Risks

- The example can drift from `src/cli/commands.ts` again when a later task adds a command. Item 2 checks it today only. A later task may add a test; not in this task.
