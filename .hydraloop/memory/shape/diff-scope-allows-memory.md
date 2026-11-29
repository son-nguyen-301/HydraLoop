---
type: pattern
scope: [.hydraloop/specs/, shape]
anchor: []
captured: 2026-11-29
source: run 20261129-1146-472d, PR #412; run 20261129-1114-cbeb, PR #411
---
# A "diff touches only" proof item must also allow .hydraloop/memory/
HL-104 and HL-108 each had an approved proof that the diff touches only the task files and the spec folder. LOOP.md section 14 puts a lesson from the task's own work in the task PR, but a memory file there would fail that item, so both runs used a memory-only PR instead. When you write a diff-scope item in a spec or a test, allow files under `.hydraloop/memory/` (never `archive/`), so Learn can save entries where the reviewer sees them.
