---
type: pattern
scope: [src/core/github/, labels]
anchor: [src/core/github/rest-client.ts, src/core/github/labels.ts]
captured: 2026-12-11
source: run 20261211-1628-9d21, PR #452
---
# Adding a label the repo does not have creates it with a default color, so ensureLabels runs first
On GitHub, a POST to `/issues/<n>/labels` with a name the repo does not have creates that label with a default color. `ensureLabels` never changes a label that is there, so a label made that way keeps the wrong color for good. The HL-307 security review found it. Any command that sets up a repo (init, setup, doctor) must call `ensureLabels(HYDRALOOP_LABELS)` before the first `addLabels`.
