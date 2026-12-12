---
type: pattern
scope: [.hydraloop/specs/, shape, investigate, planning/epics/]
anchor: [planning/scripts/render.mjs]
captured: 2026-12-12
source: run 20261212-0339-14dd, PR #464
---
# When an issue step reads [object Object], read the step from its planning file
A planning list item that holds `: ` outside quotes is a YAML map, and the issue sync prints it as `[object Object]`. In HL-217 that hid the rule for the three title forms. Find the task ID in `planning/epics/*.yaml` and read the item there; the key and value together are the step text. Name the line in investigation.md. #465 asks Son to quote these items, so this entry goes stale once it lands.
