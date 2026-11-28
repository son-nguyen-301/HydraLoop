# Draft decisions: HL-106

These get D-numbers when the task lands.

1. **Exit codes come from one table in `src/core/errors.ts`.** 0 is ok. 10 to 19 are expected stops: `LOCK_HELD` 10, `NOTHING_READY` 11, `LIMIT_HIT` 12, `PAUSED` 13. 20 and up are errors: `CONFIG_INVALID` 20, `GITHUB_ERROR` 21, `INTERNAL` 22, `USAGE` 23. A new code gets the next free number in its range; a number never changes. Why: the agent and the trigger tell a stop from a crash by the exit code alone. `USAGE` covers commander parse errors, which exited 1, outside the table.
2. **A failure prints one line on stderr and nothing on stdout.** Text: `hydraloop: <CODE>: <message>`. With `--json`: `{"ok":false,"text":"<message>","data":{"code":"<CODE>","exitCode":<n>}}`, the same shape as a result. A handler throws a `HydraError` to pick a code; a result with `ok: false` exits with `INTERNAL` and prints its own text (or its JSON), with no `hydraloop: INTERNAL:` prefix. Two cases print commander's full help on stderr instead of one line, also with `--json`: no command at all, and `help <unknown command>`. Both exit with `USAGE`. Why: an agent reads one shape for success and failure, and stdout never holds half an answer.
3. **Help text is lower case.** Command summaries and option descriptions start lower case, like commander's own lines. Why: the help mixed both (HL-105 note on #10).
