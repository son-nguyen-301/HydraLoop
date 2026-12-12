---
type: pattern
scope: [review, .hydraloop/specs/]
anchor: []
captured: 2026-12-12
source: run 20261212-0702-477e, PR #474
---
# Give each parallel reviewer its own worktree and its own scratch folder
In HL-314 review round 1 the security reviewer wrote its check output to the shared scratchpad, and the code reviewer's run overwrote the same files, so it had to run every check again. A separate worktree is not enough when both write to one scratch path. In the brief, name a worktree and a scratch folder for each reviewer (for example `scratchpad/review-code/` and `scratchpad/review-sec/`). Round 2 did this and both runs stayed clean.
