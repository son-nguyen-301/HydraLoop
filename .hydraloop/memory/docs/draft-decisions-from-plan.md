---
type: pattern
scope: [.hydraloop/specs/, .hydraloop/DECISIONS.md, docs/]
anchor: [src/core/config/schema.ts]
captured: 2026-11-29
source: run 20261129-1447-6b31, PR #418
---
# A decision row copied from the plan must not state a planned default or a reason the plan does not give
HL-110 drafted 12 owner decisions from the plan's copy of the design. All three review rounds found the same kind of blocker: a row said more than its source. It named config defaults that `src/core/config/schema.ts` does not set (`approvers`, `approver_approves`), said "only" where LOOP.md opens other issues, and gave reasons no epic gives. Before you post a row, check each default against the schema, each "only" or "always" against LOOP.md and the epics, and cite the exact source of each reason. Mark anything not built as planned, with its task ID.
