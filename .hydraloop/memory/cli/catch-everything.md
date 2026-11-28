---
type: pattern
scope: [src/cli/, src/core/errors.ts]
anchor: [src/cli/run.ts, src/core/errors.ts]
captured: 2026-11-28
source: run 20261128-1734-0df4, PR #390
---
# Keep printing inside the catch, and never trust a thrown value
In `runCli`, the result is formatted and printed inside the same try as the handler. `JSON.stringify` throws on a BigInt or a circular `data`, and a throw after the catch gives a stack trace and exit 1. `toHydraError` reads `message` and `String(err)` through a guard, because a thrown value can be `Object.create(null)` or an Error whose `message` getter throws. Two review rounds on HL-106 found these. Add a test for each new path a failure can take.
