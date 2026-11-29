---
type: pattern
scope: [src/core/config/, .hydraloop/specs/]
anchor: [src/core/config/issue-lines.ts]
captured: 2026-11-29
source: run 20261129-0435-140c, PR #397
---
# A design that adds a value kind names its exact message and its one line per bad value
Both HL-205 design rounds found the same gap: new kinds (a GitHub login, a time zone) with no exact phrase, and a time zone kind built as `line` plus a refine that gave two lines for one empty value. For each new kind, write the exact phrase in the design, and the one line it gives for an empty value, a value of only spaces, spaces at the ends and two lines. Make a refine pass any value an earlier check already rejects. A `refine` gives a `custom` issue, which `issue-lines.ts` prints with a colon; the HL-205 design adds `params: { phrase: true }` to drop it.
