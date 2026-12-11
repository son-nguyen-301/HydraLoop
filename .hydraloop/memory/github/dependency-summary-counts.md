---
type: pattern
scope: [src/core/github/, test/support/, queue, blocked-by]
anchor: [src/core/github/dependencies.ts, test/support/fake-github.ts]
captured: 2026-12-11
source: run 20261211-1816-330c, PR #459
---
# GitHub's total_blocked_by counts closed blockers too; only blocked_by drops when a blocker closes
`issue_dependencies_summary` has `blocked_by` (open blockers) and `total_blocked_by` (every blocker). Read on 2026-12-11: #65, with two closed blockers, gave `blocked_by` 0 and `total_blocked_by` 2. HL-313 asks to map `total_blocked_by` as `totalBlockedBy`; that number cannot say "ready". The queue needs `blocked_by` or the list, and `FakeGitHub.blockedBySummary` gives both as GitHub does. A note with this fact is on #61.
