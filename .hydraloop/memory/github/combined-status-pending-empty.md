---
type: pattern
scope: [src/core/github/, src/core/land/, CI, land]
anchor: [src/core/github/ci.ts]
captured: 2026-12-12
source: run 20261212-0626-4390, PR #472
---
# GitHub's combined status says pending for a commit with no statuses, and none can mean "CI not started yet"
`GET /commits/<sha>/status` answered `state: "pending"`, `statuses: []`, `total_count: 0` for a commit whose only CI was check runs (read 2026-12-12). So HL-311 never reads the top-level `state`; it judges each status in the list. The review also found that right after a push GitHub may not have made any check runs yet, so `getCiState` gives `none` on a repo that has CI. A caller that polls CI (land, HL-528) must not take a first `none` as "no CI, go on"; a note with this is on #122.
