---
type: pattern
scope: [src/core/markers/, .hydraloop/specs/]
anchor: []
captured: 2026-11-29
source: run 20261129-0633-9496, PR #403
---
# A marker design needs a read rule per field and a grep of every epic for that marker
Both HL-209 design rounds came back with gaps. Round 1: every field was required, but the hand-run loop and the old runner write only `run=`, so no open PR would parse. Round 2: the fields came from the issue alone, but HL-610 puts `stage` on `review` and HL-405 must tell an ask from an owner-merge. For any marker work, split what the core writes from what a read marker must carry, give each field its rule when missing, and run `grep -n "hydraloop:<kind>\|<kind> marker" planning/epics/*.yaml` for every kind before the design names its fields.
