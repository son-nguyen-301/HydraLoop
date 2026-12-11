---
type: pattern
scope: [src/core/never/, CLAUDE.md, never-rules]
anchor: [src/core/never/builtin.ts, CLAUDE.md]
captured: 2026-12-11
source: run 20261211-0643-84df, PR #436
---
# Compare a never-rule list from the plan with CLAUDE.md hard rules 1 and 5 before the spec
Story 2.3 lists 7 never-rules, and `CLAUDE.md` hard rules 1 and 5 say more: the default branch, branch protection, any file, and npm publish. HL-213 widened three rules to the `CLAUDE.md` wording, since a wider rule is never weaker, and left npm out; both reviewers flagged it, and #437 asks Son. Before a task builds or checks never-rules (HL-214, HL-215, HL-216, HL-902), read both lists side by side, take the wider wording, and check #437's answer for npm.
