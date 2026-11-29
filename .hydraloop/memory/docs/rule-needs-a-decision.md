---
type: pattern
scope: [README.md, CONTRIBUTING.md, docs/]
anchor: [CONTRIBUTING.md]
captured: 2026-11-29
source: run 20261129-1146-472d, PR #412
---
# A rule written in a doc needs a decision or the code behind it
HL-108 first wrote "pin a new dependency with `~`" in CONTRIBUTING. No D-row says that, and `@types/node` uses `^`, so review round 1 called it a blocker. `hydraloop.yaml` lists CONTRIBUTING.md under `rules.conventions`, so every line there becomes a rule later reviewers enforce. Before you write a rule in a doc, find the decision, the hard rule or the code that backs it. If none does, drop the rule or add a draft decision in the same PR.
