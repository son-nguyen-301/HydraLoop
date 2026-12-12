---
type: pattern
scope: [.hydraloop/specs/, shape, test/, src/core/github/types.ts]
anchor: [src/core/github/types.ts]
captured: 2026-12-12
source: run 20261212-0644-a89c, PR #473
---
# When a task adds a field to a shared type, give the tester the names of the old tests it breaks
HL-313 added `total_blocked_by` to `Issue`. A trial run in Investigate broke 51 old tests, but investigation.md named only the files, and the tester cannot run tests against code that does not exist yet. It updated 49 and missed two whole-object compares in `fake-github.test.ts`; one new fake test also got `blocked_by` wrong because its own scene had an open PR as a blocker. The builder had to change three approved expected values. Put the full list of failing test names from the trial run in investigation.md, and tell the tester to count every open item, PRs too, when it works out a fake count by hand.
