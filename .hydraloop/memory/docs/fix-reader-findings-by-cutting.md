---
type: pattern
scope: [docs/, README.md, CONTRIBUTING.md, .hydraloop/specs/]
anchor: []
captured: 2026-11-29
source: run 20261129-1341-58f0, PR #414
---
# Fix a fresh reader's doc finding by cutting or marking planned, not by adding a new claim
HL-109's item 1 reader ran seven times, one fresh agent after each doc change. Each run found something new, and twice the new finding was a line added to fix the last one: "It names an agent only as a value from config" was wrong against `src/core/env.ts`. A line the plan holds but no rule backs passed only once it said "planned" and the doc said a planned line is not a rule in force. When a reader flags a line, first try to drop it or mark it planned. Add a new claim only after you check it against the code and every source the reader names.
