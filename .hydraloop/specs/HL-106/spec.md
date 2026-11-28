# Spec: HL-106

## Goal

Every command result and every failure leaves the CLI in one known format, with an exit code from one fixed table. An agent or a trigger can tell an expected stop (lock held, nothing ready, limit, paused) from an error by the exit code alone.

## In scope

- `src/core/errors.ts`: the error codes, `HydraError(code, message)`, the exit code table, and a way to turn any thrown value into a `HydraError`.
- `src/cli/output.ts`: `printResult(result, { json })` and the error line, both as text or as one JSON line.
- `src/cli/run.ts`: the catch. Every failure prints one line to stderr and returns the mapped exit code. Commander parse errors use the new `USAGE` code.
- `src/cli/main.ts`: a broken `package.json` gives one stderr line, not a stack trace.
- Help text: command summaries start lower case, like commander's own option lines.

## Out of scope

- The logger and the run ID (HL-107).
- New commands. Real handlers that throw these codes come with their own tasks.
- `--verbose` output for errors (a stack trace). Not asked for.

## The exit code table

| Code | Exit | Kind |
| --- | --- | --- |
| (ok) | 0 | success |
| `LOCK_HELD` | 10 | expected stop |
| `NOTHING_READY` | 11 | expected stop |
| `LIMIT_HIT` | 12 | expected stop |
| `PAUSED` | 13 | expected stop |
| `CONFIG_INVALID` | 20 | error |
| `GITHUB_ERROR` | 21 | error |
| `INTERNAL` | 22 | error |
| `USAGE` | 23 | error |

## Formats

- Success, text: `<text>` and a new line on stdout.
- Success, `--json`: one line on stdout, `{"ok":true,"text":...,"data":...}` (`data` left out when the handler gave none), and a new line.
- A thrown error, text: one line on stderr, `hydraloop: <CODE>: <message>`. New lines inside the message become spaces.
- A thrown error, `--json`: one line on stderr, `{"ok":false,"text":"<message>","data":{"code":"<CODE>","exitCode":<n>}}`.
- A result with `ok: false`: its text (or its JSON with `--json`) on stderr. Exit code of `INTERNAL`.
- stdout is empty on every failure.
- Help and `--version` exit 0 as today. No command at all prints the help on stderr and exits with `USAGE`'s code.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/cli/output.test.ts`: the same result prints as text and as one JSON line with `--json`; an ok result goes to stdout, a failed one to stderr; `data` is kept in the JSON line and left out when not given. |
| 2 | test | `test/core/errors.test.ts`: each of the 8 codes maps to its exit code in the table; stops are 10 to 19 and errors are 20 or more; `HydraError` keeps its code and message and is an `Error`; any thrown value turns into a `HydraError` (`INTERNAL` unless it already is one). |
| 3 | test | `runCli`: a handler that throws a `HydraError` exits with that code's exit code and prints exactly one line on stderr, as text and with `--json`; stdout is empty. Checked for every code. |
| 4 | test | `runCli`: a plain `Error` or a non-Error throw exits with `INTERNAL` (22); a result with `ok: false` exits with 22; an unknown command, an unknown option and too many arguments exit with `USAGE` (23) and print exactly one line on stderr; no arguments exits 23; `--help`, `help` and `--version` still exit 0. |
| 5 | test | `runCli` with a `version` function that throws: one line on stderr with the message, exit 22, no stack trace. |
| 6 | test | Help text: in the default registry's `--help`, every command summary and every option description starts lower case. |
| 7 | command | After `npm run build`: `node dist/cli/main.js version` exits 0; `node dist/cli/main.js nosuch` exits 23 with one stderr line; a copy of `dist/` next to a `package.json` with no version exits 22 with one stderr line and no stack trace. |
| 8 | command | `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, then `cd planning && npm ci && npm run check` all exit 0. `npm run lint` is not added yet (HL-103). |

The HL-105 tests in `test/cli/` must keep passing. They check "not 0" for failures, so the new codes fit them.
