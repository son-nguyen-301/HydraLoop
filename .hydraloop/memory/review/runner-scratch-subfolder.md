---
type: pattern
scope: [review, shape, .hydraloop/specs/]
anchor: []
captured: 2026-12-12
source: run 20261212-1011-36ed, PR #492
---
# Keep the run's own scratch files in a subfolder no agent is told to use
In HL-2011 the run kept its run ID in `scratchpad/run.txt`. The tester or the test spec reviewer wrote its own `run.txt` in the same scratchpad, and the next marker comment came out 670 KB long; GitHub refused it (body over 65 536 characters), so nothing wrong was posted. Keep the run ID, comment drafts and the PR body in `scratchpad/runner/`, and give every agent its own named subfolder. Check `wc -c` on a comment file before you post it.
