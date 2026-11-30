# Spec: HL-107 - Logger with a run ID

Run 20261130-1011-4943. Depth small (label `size:small`), so this spec and the plan are self-checked. Son approved the design (`design.md`) as is in PR #429 (option a).

## Goal

The core has a logger that writes one line per call to stderr, so stdout stays clean for `--json`, and each process has one run ID that `HYDRALOOP_RUN_ID` can set, so the agent and the core share one ID in a run.

## In scope

1. `src/core/run-id.ts`: `RUN_ID_ENV`, `NewRunIdOptions`, `newRunId`, `resolveRunId` and `runId`, as `design.md` ("The run ID", rules 1 to 6) says.
2. `src/core/log.ts`: `LOG_LEVELS`, `LogLevel`, `LoggerOptions`, `Logger`, `createLogger` and `formatLogLine`, as `design.md` ("The logger", rules 1 to 6) says.
3. `src/core/markers/index.ts` exports its run rule as `isRunId(value: unknown): value is string`. The `run` field rule and the old-marker run check call it. The rule itself does not change.
4. `src/cli/registry.ts`: `CommandContext` gets `log: Logger`. `src/cli/run.ts`: `runCli` builds `createLogger({ verbose: global.verbose, write: (text) => io.stderr(text) })` and gives it to each handler as `ctx.log`.
5. `src/core/index.ts` exports both new modules.
6. `docs/architecture.md`: the logger and the run ID move from "Planned" to the list of what the core has today.
7. The two draft decisions in `decisions.md`.

## Out of scope

- Putting the ID in `HYDRALOOP_RUN_ID` for child commands, or printing it (HL-505).
- Writing the run ID into markers (the commands that write markers, E5).
- Plugging the logger into `loadConfig`'s `log` or `parseMarkers`'s `debug`.
- A new error code, a new dependency, any change to the marker run rule.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/run-id.test.ts`: the format. `newRunId` with a fixed clock and fixed bytes gives the exact ID (`YYYYMMDD-HHMM-xxxx`, UTC, lower-case hex, zero padded); with the real clock and random source it matches `^\d{8}-\d{4}-[0-9a-f]{4}$` and passes `isRunId`. A bad clock (invalid `Date`, not a `Date`, year 999 or 10000) and a bad random source (too few bytes, not a `Uint8Array`) throw a `TypeError` with the fixed message. |
| 2 | test | The same file: the env override. `resolveRunId` returns the trimmed `HYDRALOOP_RUN_ID` when set (both `20261130-ab12` and `20261130-0941-359f` forms); a missing, empty, blank or non-string value, or one that is only an inherited key, gives a new ID; a value that breaks the run rule (two lines, 65 characters, a space inside, starts with `.`, `<`, a non-ASCII letter) or is `legacy` in any case throws `HydraError` `CONFIG_INVALID` with the fixed message, which never holds the value. |
| 3 | test | The same file: `runId()` gives the same ID on every call in one process; with `HYDRALOOP_RUN_ID` set before the first call it gives that value; a first call that throws keeps nothing, and a later call with a good env works. |
| 4 | test | `test/core/log.test.ts`: a line is `hydraloop: <level>: <message>\n`; line breaks and the spaces around them fold to one space; an empty or blank message gives `hydraloop: <level>:\n`; a non-string message is `String(value)`, and one whose `String` throws is `unknown message`. `debug` writes only with `verbose: true`; `info`, `warn` and `error` always write. One `write` call per line. A throw from `write` goes up. The default writes to `process.stderr` at the call and never to `process.stdout`. The logger and `LOG_LEVELS` are frozen, and destructured methods work. |
| 5 | test | `test/core/markers/` (a new file): `isRunId` is exported, true for a valid run and false for a non-string, an empty string, 65 characters, a leading `.` or `-`, a space; `writeMarker` and `parseMarkers` keep the same run rule (existing marker tests still pass). |
| 6 | test | `test/cli/log.test.ts`: through `runCli` with a fake `CliIo`, a handler gets `ctx.log`; its `debug` line shows on stderr only with `--verbose`; `info` shows always; with `--json` stdout holds only the one JSON result line. A handler whose `ctx.log` write throws (the fake stderr throws only for log lines) ends in one error line and exit 22. |
| 7 | test | `src/core/index.ts` gives the same `createLogger`, `formatLogLine`, `LOG_LEVELS`, `newRunId`, `resolveRunId`, `runId`, `RUN_ID_ENV` and `isRunId` as their modules. |
| 8 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` all pass. |
| 9 | command | `grep -n "logger\|run ID" docs/architecture.md`: the logger and the run ID are in the "Today the core has" list and no longer in the "Planned" line. |
| 10 | run | After `npm run build`, `node --input-type=module -e` imports `dist/core/index.js`: `runId()` with `HYDRALOOP_RUN_ID=20261130-ab12` prints that ID; with it unset it prints an ID of the format; with `HYDRALOOP_RUN_ID=legacy` it throws `CONFIG_INVALID`; `createLogger().info("hi")` writes `hydraloop: info: hi` on stderr and nothing on stdout. |
| 11 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/log.ts`, `src/core/run-id.ts`, `src/core/markers/index.ts`, `src/core/index.ts`, `src/cli/registry.ts`, `src/cli/run.ts`, `docs/architecture.md`, files under `test/`, `.hydraloop/specs/HL-107/` and `.hydraloop/memory/` (never `archive/`). |
| 12 | test | `test/core/log-safe.test.ts` (added after review round 1): VT, FF, U+0085, U+2028 and U+2029 fold like CR and LF; any other control character but a tab (ESC, NUL, DEL, U+009B) becomes a space, so a message cannot move the cursor or fake a line; a tab inside stays; 200,000 spaces format in under 1 s (linear time). |
