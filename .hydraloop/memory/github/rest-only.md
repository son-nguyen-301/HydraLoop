---
type: pattern
scope: [src/core/github/, .github/, planning/scripts/]
anchor: []
captured: 2026-11-28
source: setup of the HydraLoop task runner
---
# Cloud sessions reach GitHub through REST only, and cannot delete branches

In a cloud session with this repo attached, `gh api` REST calls work for reads, labels, PRs, comments and milestones (tested 2026-11-28). GraphQL is blocked, so never use `gh issue`, `gh pr` or the GraphQL API. Deleting a branch is refused by the git proxy and by the REST API (403), so never plan a step that needs it; merged `hl/` branches stay until Son removes them. GitHub can also answer a write with "Something went wrong" and still apply it, so a retry must check whether the first try already worked.
