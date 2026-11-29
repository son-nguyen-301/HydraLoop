---
type: pattern
scope: [src/core/markers/]
anchor: [src/core/markers/index.ts]
captured: 2026-11-29
source: run 20261129-0958-a566, PR #406
---
# A value inside an HTML comment must hold no < or >, and the frame must stop at <!--, --> and --!>
HL-210 design round 1 found that writing `<` as `\<` still leaves the `<`, so `<!--` survived in an encoded value and the marker no longer parsed back. Code review round 1 found that a browser also ends a comment at `--!>`, which the frame did not stop at. Write `<` and `>` as `\u003c` and `\u003e`, so no escape sequence can rebuild a comment opener or ender. Exclude all three of `<!--`, `-->` and `--!>` in the frame's fields part, and test each one through the parser, not only through the value encoder.
