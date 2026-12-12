---
type: pattern
scope: [src/cli/, src/core/never/, git push, branch names]
anchor: [src/cli/commands/push.ts]
captured: 2026-12-12
source: run 20261212-0310-e43f, PR #462
---
# Name a branch to git by its full ref, never by its short name
In HL-215 `git push -u origin <B>` passed every check, but with no local branch `<B>` and a tag `<B>`, git pushed the tag to `refs/tags/<B>`. Review round 1 found it with the built CLI. The fix pushes `refs/heads/<B>:refs/heads/<B>`, which fails when the branch is missing. The same trap reads the other way: `git symbolic-ref --short HEAD` prints `heads/<B>` when a tag has the same name (#463). Any code that builds a git command or reads a ref should use `refs/heads/` in full, and a test should add a same-name tag.
