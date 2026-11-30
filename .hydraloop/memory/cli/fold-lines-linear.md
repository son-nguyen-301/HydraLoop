---
type: pattern
scope: [src/core/log.ts, src/cli/output.ts, src/core/]
anchor: [src/core/log.ts]
captured: 2026-11-30
source: run 20261130-1011-4943, PR #429
---
# Fold a one-line message by splitting on line breaks, and blank control characters
HL-107 copied the fold `/\s*[\r\n]+\s*/g` from `formatError`, and both review round 1 reviewers found it quadratic on a long run of spaces (14 s at 100,000) and blind to ESC, VT, FF, U+0085, U+2028 and U+2029. Any text the core writes as one line can come from GitHub. Split on a run of line breaks, trim each part, drop empty parts and join with one space, and make any other control character but a tab a space, as `formatLogLine` in `src/core/log.ts` does. Test a long run of spaces with a time limit, each line break and ESC.
