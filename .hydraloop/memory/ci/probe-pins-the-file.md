---
type: pattern
scope: [.github/workflows/, .hydraloop/specs/]
anchor: [.github/workflows/ci.yml]
captured: 2026-11-29
source: run 20261129-1114-cbeb, PR #409
---
# After a CI fail probe, do not touch the workflow file, and post a proof result only once the rerun is done
HL-104 proved that CI fails by pushing a lint error and then taking it out. The proof checks that `ci.yml` at the probe commit equals HEAD, so the probe tested the file that lands. A later comment-only change to `ci.yml` broke that proof, and the run put the old line back. Make every change to a workflow file before the probe, or push a new probe after it. The same run posted "proofs pass" in the same command as the rerun, before it read the result, and had to correct it: run the proofs, read the per-item lines, then post.
