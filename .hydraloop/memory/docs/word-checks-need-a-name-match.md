---
type: pattern
scope: [.hydraloop/specs/, docs/, README.md]
anchor: []
captured: 2026-11-29
source: run 20261129-1235-d50a, PR #414
---
# A doc proof that checks a name must match it as a name, not as a word anywhere
The HL-109 checker looked for the `local` trigger with `\blocal\b`, so "a local run" passed with no `local` trigger named. Round 1 caught it, and round 2 found the same gap again in list form ("- Local runs ..."). The README line limit was also one line too loose. When a proof checks that a doc names a thing, match it the way the doc must name it (backticked, as a list item's name, or beside its siblings, case-sensitive), and add a bad case where the word appears with another meaning. Count allowed lines exactly as the spec says.
