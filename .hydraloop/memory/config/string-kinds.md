---
type: pattern
scope: [src/core/config/]
anchor: [src/core/config/schema.ts]
captured: 2026-11-29
source: run 20261129-0252-96d0, PR #391
---
# Give every string field a kind, and test the empty, blank and dot-only cases
Review round 1 of HL-201 found `runbook: ""`, `owner: "  son  "` and `repo: "../.."` all passing, because those fields were a bare string or a loose pattern. Use the kinds in `schema.ts` (line, command, model, duration) for every string field, never `z.string()` alone. For a value that goes into a REST path, reject a part made only of dots. Test each new string field with an empty value, a value of only spaces, spaces at the ends, and a two-line value.
