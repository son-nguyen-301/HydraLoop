---
type: pattern
scope: [src/core/never/, src/cli/commands/push.ts, git diff, scans]
anchor: [src/core/never/secrets.ts, src/cli/commands/push.ts]
captured: 2026-12-12
source: run 20261212-0806-446b, PR #480
---
# A scan of git diff output must read it the way git writes it, quoting and config included
In HL-216 three review findings came from git's output, not the scan rules. With `diff.suppressBlankEmpty` git prints a blank context line as an empty line, which ended the hunk and hid later added lines. With `core.quotePath` git writes `é` as `\303\251` and a tab as `\t`, so a letter or digit sat before a token in a file name. And `git diff` follows `refs/replace/` while `git push` sends the real objects. Before a scan reads git output, list each config and env value that changes it (quoting, blank lines, context, replace refs, binary), test each with real git, and scan names as well as lines.
