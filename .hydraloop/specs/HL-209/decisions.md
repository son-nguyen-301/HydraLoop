# Draft decisions: HL-209

Each draft gets the next D-number at Land. Landed as D-018 by run 20261129-0941-0357.

| Decision | Why |
| --- | --- |
| The marker kinds and their fields live in one table, `MARKER_TABLE` in `src/core/markers/kinds.ts`. Every kind carries `run` and `at`; `review` may carry `stage`, and `needs-ask` may carry `for=merge` for an owner-path merge. The core writes every required field; a marker read from GitHub needs only `run`, so the markers of the hand-run loop still parse. The 14 kinds are the design's: claim, investigated, design-approved, spec-approved, plan-approved, tests-approved, built, proved, review, fixed, needs-ask, parked, landed, verify-failed. A new kind or field is added to the table; a field never changes its meaning. LOOP.md's `stop` and `note` are not core kinds yet. | The writer, the parser, the queries and status all read one list, so a kind cannot be known in one place and missing in another. From HL-209 (PR #403). |
