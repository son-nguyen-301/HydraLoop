---
type: pattern
scope: [.hydraloop/specs/, review, rules pack]
anchor: []
captured: 2026-12-11
source: run 20261211-1053-ce59, PR #441
---
# Every task diff touches .hydraloop/specs/, so every entry scoped there goes in the rules pack
In HL-301 the code reviewer flagged the rules pack in round 1 and again in round 2: first for entries scoped to `src/`, `test/` and `docs/`, then for ten entries scoped to `.hydraloop/specs/`. The spec folder is in every task diff, so each entry with that scope matches every task. When you build the pack, grep the `scope` line of every entry (not `archive/`) against every path the diff will touch, the spec folder included, and list each match as applied or "read, not applied" with a reason, before the first review.
