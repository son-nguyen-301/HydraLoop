# Draft decisions: HL-202

These get D-numbers when the task lands.

1. **A config problem is one line: `<file>: <path> <phrase>`, with the path in dots and list indexes in brackets (`checks[1]`), and kinds in plain words (text, a number, a list, a map of keys). A YAML syntax error is `<file>: line L, column C: <message>`. A bad config throws `ConfigError` (code `CONFIG_INVALID`), which carries the lines in `lines` and joins them with "; " in its message. An unknown key is a warning: `<file>: unknown key <path>; it is kept but not used`.** Why: the owner reads the field and the fix from one line, D-009 prints one line, and HL-203 and HL-205 reuse the same lines. From HL-202.

Draft 1 is D-013 in `.hydraloop/DECISIONS.md`, added at land.
