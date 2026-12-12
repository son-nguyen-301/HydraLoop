---
type: pattern
scope: [src/core/never/, src/cli/, error lines]
anchor: [src/cli/commands/push.ts]
captured: 2026-12-12
source: run 20261212-0806-446b, PR #480
---
# A refusal that names a file must check the name with the same rule first
HL-216 said "a finding never shows the token", but the refusal printed the path, and the path was never scanned, so a token-shaped file name reached the error line. The fix scans every diff header line first and refuses with a line that holds no name. When an error line echoes any outside text (a path, a branch, a title), run that text through the same check before you print it, or leave it out.
