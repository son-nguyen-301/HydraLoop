# Investigation: HL-106

## What exists today

- `src/cli/registry.ts`: `CommandResult` is `{ ok, text, data? }`. `Command.handler` returns one. The comment says HL-106 prints it.
- `src/cli/run.ts`: `runCli(argv, { registry, version, io })` builds the commander program, runs it and returns an exit code. Every failure returns 1. A thrown error prints `hydraloop: <message>`. A result with `ok: false` prints its `text` on stderr. A success prints `text`, or the whole result as JSON with `--json`. Commander parse errors print commander's own `error: ...` line and return its exit code (1). Help and `--version` return 0.
- `src/cli/main.ts`: calls `readVersion()` and then `runCli`. A broken `package.json` throws before `runCli`, so it prints a stack trace.
- `src/cli/version.ts`: `readVersion()` and the `version` command (summary "Print the HydraLoop version").
- `src/core/index.ts`: empty. There is no `src/core/errors.ts`.
- Tests: `test/cli/registry.test.ts` and `test/cli/run.test.ts` (HL-105). Item 6 there checks every failure exits non-zero with an empty stdout and the message on stderr. They must keep passing.
- Commander 14 (checked in this run): no arguments prints help on stderr and exits 1 (`commander.help`). Unknown command, unknown option and too many arguments print one `error: ...` line and exit 1. `help`, `--help` and `--version` exit 0.

## What the issue asks

1. `src/cli/output.ts` with `printResult(result, { json })`: text by default, JSON with `--json`.
2. `src/core/errors.ts` with `HydraError(code, message)` and the codes `LOCK_HELD`, `NOTHING_READY`, `LIMIT_HIT`, `PAUSED`, `CONFIG_INVALID`, `GITHUB_ERROR`, `INTERNAL`.
3. One table from code to exit code: 0 ok, 10 to 19 expected stops, 20 and up errors.
4. Catch errors, print one line to stderr, exit with the mapped code. The note on #10 says the catch lives in `runCli` now.

Story 1.3 adds: "Errors print one line to stderr and exit with a non-zero code from a fixed list."

## Depth

small. The issue has the `size:small` label. One area (`src/cli/`, plus one new file in `src/core/`), no new command, no config or marker change.

## Open questions, with the pick

- Commander parse errors (unknown command or option) exit 1 today, which is outside the table. Pick: add one code, `USAGE`, in the 20+ range, so every non-zero exit comes from the table. Draft decision.
- A handler that returns `ok: false` has no code. Pick: it exits with `INTERNAL`'s code; a handler throws a `HydraError` to pick another code. Its text still goes to stderr.
- `--json` on a failure. Pick: stderr gets one JSON line with the same shape as a result (`ok: false`, `text`, `data.code`, `data.exitCode`), so an agent reads one shape. stdout stays empty, as HL-105 item 6 checks.
- `readVersion()` in `main.ts`. Pick: `runCli` takes `version` as a string or a function, and calls the function inside its catch. `main.ts` passes `readVersion`.
- Help text case. Pick: lower case, like commander's own lines (`output the version number`). Change the `version` summary to "print the HydraLoop version".
