---
type: pattern
scope: [src/core/config/]
anchor: [src/core/config/kinds.ts]
captured: 2026-11-29
source: run 20261129-0517-fc97, PR #397
---
# A kind that leans on Intl or Node must not change with the Node version
The HL-205 time zone kind used `Intl.DateTimeFormat`, and Node 22 takes offsets such as `+05:00` that older Node rejects, so one file passed on one machine and failed on another. Review round 1 asked to reject offsets on purpose; round 2 found that the Unicode minus sign U+2212 still slipped through. When a kind asks Intl or Node, decide each case Node versions differ on, check it before the call, and test the look-alike characters too (U+2212 for minus).
