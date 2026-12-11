---
type: pattern
scope: [.hydraloop/specs/, shape]
anchor: []
captured: 2026-12-11
source: run 20261211-1116-4b94, PR #443
---
# A spec for retries and waits needs exact sequences, edges and error fields, or review takes 5 rounds
The HL-302 spec took 5 review rounds, all on gaps of one kind: "under" or "over" 5 minutes at exactly 300 s, whether the skew second counts toward the cap, a header that is not digits, how a fractional wait rounds in the log, the `status` and `tries` of each error, and one shared retry budget with no example. For any spec with retries, waits or limits, write from the start: one exact answer sequence with its waits and final error, both sides of each edge, which rule wins when two apply, the fields of every error, and each log line in full.
