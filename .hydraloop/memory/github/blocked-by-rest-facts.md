---
type: pattern
scope: [src/core/github/, test/fakes/, dependencies, blocked-by]
anchor: [src/core/github/dependencies.ts]
captured: 2026-12-11
source: run 20261211-1749-5a90, PR #457
---
# Blocked-by links go by internal id, a repeat is told by a read back, and blockers may sit in another repo
GitHub links issues by internal id, not number: `POST .../issues/<n>/dependencies/blocked_by` takes `{ issue_id }`, and a real add from this repo (issue #458 blocked by #60) answered 201 with the blocked issue (#458), not the blocker. `request` keeps only GitHub's top-level `message`, so the "already exists" text of a repeat 422 is lost; HL-312 tells a repeat by reading the list back (422 on add, 404 on remove). A blocker may be in another repo and comes back with that repo's number (backlog #458). The fake GitHub (HL-316) must answer a repeat add with 422 and a missing link with 404, or the read back paths go untested.
