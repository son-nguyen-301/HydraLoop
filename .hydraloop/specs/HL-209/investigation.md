# Investigation: HL-209

Run 20261129-0633-9496. Issue #31, story #30 (2.4), epic #19 (E2), Sprint 1.

## What exists today

- No `src/core/markers/` folder and no `test/core/markers/` folder. This task starts the module.
- `src/core/index.ts` is the one barrel. It re-exports the config modules and `env.ts` one by one.
- `src/core/env.ts` (HL-207) shows the house style for a fixed table: a `readonly` array of deep-frozen objects, a doc comment on each export, pure functions.
- `.hydraloop/LOOP.md` sections 0 and 1 list the markers the hand-run loop writes today: `claim`, `investigated`, `design-approved`, `spec-approved`, `plan-approved`, `tests-approved`, `built`, `proved`, `review`, `fixed`, `needs-ask`, `parked`, `landed`, `verify-failed`, `stop` and `note`. Each one carries only `run=`. The phase table names the core command that will write each one later.
- `planning/epics/E02-config.yaml` story 2.4 and its four tasks. HL-210 writes and parses markers, HL-211 reads the old `runner:` markers, HL-212 finds the latest marker of a kind.
- The epics name who reads each kind: E04 `pr-state` (last approved stage, parked, asked), E05 claim and stale lock (HL-5xx), `ask` and `isAnswered` (HL-519, HL-521), review rounds (HL-525), land (HL-531), chain limits (HL-533), status (E04).

## What the issue asks

1. `src/core/markers/kinds.ts` with a `MarkerKind` union and a field table.
2. Every kind from the design, with its fields: claim (run, at), built, review (round), fixed (round), needs-ask (who: owner or approver), landed (pr, decisions), verify-failed, investigated, design-approved, spec-approved, plan-approved, tests-approved, proved, parked (approver). Every marker has run and at.
3. A doc comment for each kind that says which step writes it and which reads it.
4. Proof: `test/core/markers/kinds.test.ts` checks every kind named in the design is in the list.

## The design doc

The design lives in a Claude Docs document. This session cannot read it: the Artifact read gives only the viewer, and there is no Claude Docs connector. HL-201 and HL-205 hit the same wall. The issue and story 2.4 copy the design's list of 14 kinds and their fields, so this task takes the list from the issue. The story's own text agrees (it names the same 14 kinds, and run, at, round, stage as example fields).

## Depth

small, from the `size:small` label. One area (`src/core/markers/`), no new command, no change to a decision in force. It adds a new data model and API that HL-210 to HL-212 and E4, E5 build on, so this run writes a short design and has it reviewed (LOOP.md section 1, phase 7: "when data or an API changes"), as HL-207 did. Spec and plan are short and self-checked (section 8).

## Open questions

None that stop the task. Choices made in `design.md`:

- **`stop` and `note`.** LOOP.md writes them, but the design list in the issue does not name them. They stay out of this task. A later task adds them if the core needs them (the chain stop reason is E5's).
- **Required fields.** run and at are on every kind and required. The issue gives no rule for the others. Pick: round, who, pr and approver are required; decisions is optional, since a land can number no decisions.
- **Value checks.** How a value is written, quoted and checked (the run ID pattern, the time format, the list separator) is HL-210's. This task names each field's type in words and in TypeScript only.
- **Today's markers carry no `at`.** LOOP.md writes only `run=`. HL-210 and HL-211 decide how a marker with no `at` parses (E5's stale-lock task already says "use the server time of the comment when the marker time is missing"). This task only says the core writes `at` on every kind.
