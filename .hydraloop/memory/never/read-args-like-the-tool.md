---
type: pattern
scope: [src/core/never/, src/cli/, command parsing]
anchor: [src/core/never/check.ts]
captured: 2026-12-11
source: run 20261211-0703-67f0, PR #439
---
# A checker that reads git or gh arguments must read them the way the tool does
In HL-214 the security reviewer let through `git push --tag` (git takes a unique prefix of a long option), `gh issue edit 5 -bnew` (pflag takes a joined short value), `gh api -f=body=x`, and `gh api -F body=@file` (the code dropped the key with the file value). Each is how the real tool reads it, checked offline. When code judges a command line, list each option form the tool takes: unique long prefixes, `--opt=value`, joined short values, `-x=value`, and values from files, which keep their key. A value the checker cannot see counts as the refusing value.
