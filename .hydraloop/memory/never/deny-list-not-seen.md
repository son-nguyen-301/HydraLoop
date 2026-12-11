---
type: pattern
scope: [src/core/never/, .hydraloop/specs/, review]
anchor: [src/core/never/check.ts]
captured: 2026-12-11
source: run 20261211-0703-67f0, PR #439
---
# Give a deny-list checker a "does not see" list and tell each reviewer to skip its kinds
The HL-214 command checker took 5 design rounds and 3 code rounds, and every round found new shell forms. What closed each round was a written "What it does not see" list in the design and the module comment, and a brief that says: do not report a case of a kind already on the list. For HL-215, HL-216 and HL-1013, start from that list, check every LOOP.md call is still allowed (spec item 11 of HL-214), and give reviewers the same brief.
