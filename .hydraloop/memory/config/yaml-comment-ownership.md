---
type: pattern
scope: [src/core/config/, yaml, comments]
anchor: [package-lock.json]
captured: 2026-12-11
source: run 20261211-0516-3e9d, PR #432
---
# Before you remove a yaml node, find which node each comment belongs to
In yaml 2.9, a comment right above the first list item (no blank line) is that item's `commentBefore`, not the file's. When an item ends with an indented comment, every comment line after it up to the next item folds into that item's `comment`, even a column-0 line after a blank line. So a plain `items.splice` drops the file's header or the next item's comment. HL-208 design rounds 1 and 2 each found one of these. Probe the real `commentBefore` and `comment` of the nodes around a removed one, carry them to a node that stays, and test both cases. The same fold means an add after such an entry puts the file's end comment above the new entry; code review round 1 in PR #432 found it. `doc.toString()` can throw too (an alias whose anchor was removed), so build the text inside the error guard. `toString()` writes LF and no BOM, so put back the file's own line break.
