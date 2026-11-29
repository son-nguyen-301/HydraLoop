---
type: pattern
scope: [review, .hydraloop/specs/]
anchor: []
captured: 2026-11-29
source: run 20261129-0958-a566, PR #406
---
# Two reviewers in one worktree must not both run npm ci
In HL-210 review round 1, the code reviewer and the security reviewer ran at the same time in the same worktree, and each ran `npm ci`. One `npm test` run then failed with 3 errors and 31 of 34 files, and never failed again in later runs. `npm ci` deletes and rebuilds `node_modules`, so a parallel test run sees half a tree. Tell each parallel reviewer that `node_modules` is installed and not to run `npm ci`, or give each one its own worktree.
