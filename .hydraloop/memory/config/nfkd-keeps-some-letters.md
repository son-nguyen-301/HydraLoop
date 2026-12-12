---
type: pattern
scope: [src/core/ids.ts, src/core/, slugs, accents]
anchor: [src/core/ids.ts]
captured: 2026-12-12
source: run 20261212-0355-bb89, PR #466
---
# NFKD strips most accents, but some letters stay whole and need a table
HL-218 made ASCII slugs with NFKD and a drop of `\p{M}` marks. That splits `ê`, `ơ` and `ó`, but leaves `đ`, `ø`, `ł`, `ß`, `æ`, `ħ`, `ŧ` and `ŋ` whole, so they fall out of the slug. Vietnamese `đ` is the common case. Keep a fold table in a `Map` for these, and test a letter from each group. NFKD also turns `™` into `TM`, which joins the word before it (`Café™` gives `cafetm`), so check compatibility symbols too (backlog #467).
