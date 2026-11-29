---
type: pattern
scope: [.hydraloop/specs/, review]
anchor: []
captured: 2026-11-29
source: run 20261129-1036-eb19, PR #407
---
# In the rules pack, say "read, not applied" when a memory scope matches
The HL-103 rules pack said the `cli/*`, `config/*` and `markers/*` entries did not match, but the reformat touched their scope and anchor files. Both reviewers flagged it. Check the scope and anchor of each entry against every file the diff touches, including files that only get a mechanical change. When an entry matches but does not apply, list it as "read, not applied" with the reason, and name any guard it holds that the review must still check.
