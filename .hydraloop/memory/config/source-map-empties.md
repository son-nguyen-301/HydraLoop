---
type: pattern
scope: [src/core/config/]
anchor: [src/core/config/merge.ts]
captured: 2026-11-29
source: run 20261129-0544-8487, PR #400
---
# A source map needs a rule for every empty and undefined value
HL-206 gave each merged value a source, and review round 1 found three holes the design did not name: a key that holds `undefined` got a source for a value the config does not hold, an empty `models: {}` block got no entry, and an empty never list from the global file was called `repo`. When a design maps each value to something (a source, a comment, a path), write the rule for an empty list, an empty block, a key that holds `undefined`, and each file that can hold the empty value, and test each one.
