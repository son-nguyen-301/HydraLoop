---
type: pattern
scope: [README.md, .hydraloop/specs/]
anchor: []
captured: 2026-11-29
source: run 20261129-1146-472d, PR #412
---
# Run the fresh reader agent after the last README change, not before review
HL-108 proves "a new reader can follow README" with a fresh agent whose report names a commit, and the proof fails when README changes after that commit. The reader ran four times: after the build, after its own wording notes, and after review rounds 1 and 2 changed README. Run the scripted proofs during build and review, and run the reader once the README text is settled. Each reader run takes about a minute; skip none, but plan for the rerun.
