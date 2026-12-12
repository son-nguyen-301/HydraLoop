---
type: pattern
scope: [.hydraloop/specs/, evidence, shape, review]
anchor: []
captured: 2026-12-12
source: run 20261212-0950-fe15, PR #487
---
# In a diff-scope grep, leave out memory archive/ by name, not with a character class
HL-2005 proved its diff scope with `grep -vE '...|\.hydraloop/memory/[^a].*'` to keep `archive/` out. The code reviewer saw it rejects every memory path that starts with "a", such as `memory/a11y/`. It erred on the strict side, so the proof held, but it would fail a valid memory file. Use `\.hydraloop/memory/(?!archive/)` with `grep -P`, or allow `\.hydraloop/memory/.*` and then check `grep -c '^\.hydraloop/memory/archive/'` is 0.
