---
type: pattern
scope: [src/core/, trusted authors, logins]
anchor: [src/core/markers/query.ts]
captured: 2026-11-30
source: run 20261130-0905-3af3, PR #427
---
# Compare GitHub logins by folding only A-Z, never with toLowerCase
HL-212 code review round 1 found that `toLowerCase()` folds U+212A KELVIN SIGN to `k`, so the author `Kate` with that sign matched the trusted login `kate`. GitHub logins are ASCII, so fold only A-Z (`foldLogin` in `src/core/markers/query.ts`) and test the Kelvin sign and a dotted capital I. Read a list that decides trust by index, not with `for...of`, so a caller's own `Symbol.iterator` cannot add entries.
