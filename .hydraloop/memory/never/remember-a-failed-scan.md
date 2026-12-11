---
type: pattern
scope: [src/core/never/shell.ts, src/core/, linear time]
anchor: [src/core/never/shell.ts]
captured: 2026-12-11
source: run 20261211-0703-67f0, PR #439
---
# A scan that looks ahead for a close must be bounded, or it goes quadratic
In HL-214 three look-ahead scans went superlinear: a search for `))` at each `((` (25 s on 200,000 characters), a cut of a substitution inside arithmetic that ran past the arithmetic and was copied again at each depth (26 s on 2,000 characters), and a heredoc search per line. The fixes: find every paren match in one pass with a stack, give each inner scan an end bound, and stop searching after a miss. Bound every look-ahead by the region it belongs to, and test long runs of unmatched openers (`((`, `$(`, a quote, a backtick, `<<EOF`) with a time limit.
