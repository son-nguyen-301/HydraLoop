---
type: pattern
scope: [.hydraloop/specs/, test/fixtures/]
anchor: []
captured: 2026-11-29
source: run 20261129-0517-fc97, PR #397
---
# A live check gets its own command, not a paste over an approved fixture
HL-205 first told Son to paste the design's example over the test fixture and run the tests. Those tests pin the fixture's own values, so a valid example would fail, and the step invites an edit to an approved file. Give the live check a one-line command that runs the built code on Son's input and names the exact pass output, and keep the spec, the evidence file and the PR body saying the same steps.
