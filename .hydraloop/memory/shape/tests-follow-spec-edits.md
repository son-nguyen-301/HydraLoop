---
type: pattern
scope: [.hydraloop/specs/, shape, test/]
anchor: []
captured: 2026-11-30
source: run 20261130-0838-9708, PR #424
---
# When the tester's notes change the spec, send the tests back before the review
In HL-211 the tester listed five gaps in the spec. The builder settled them in the spec, then sent the old tests to the test spec reviewer, and round 1 came back with six items: three new spec rules had no test, and two old tests still clashed with the spec. After you edit the spec from the tester's notes, give the tester the changed lines first, so the review sees tests that match. Name any older approved test that the task must change in the spec, with the reason.
