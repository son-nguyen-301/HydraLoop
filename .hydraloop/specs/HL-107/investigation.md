# Investigation: HL-107

Run 20261130-0941-359f. Issue #11, story #8 (1.3), epic #1 (E1), Sprint 1. Needs #10 (HL-106, closed). No blocked-by link is open.

## What exists today

- No logger. Nothing in `src/core/` writes to stdout or stderr. `loadConfig` takes a `log` callback (default `process.stderr.write`, `src/core/config/index.ts`), and `parseMarkers` takes a `debug` callback (default off, `src/core/markers/index.ts`). Both were left for HL-107 to plug into (HL-207 and HL-210 designs).
- `src/cli/run.ts` parses `--verbose` into `GlobalOptions.verbose` and passes it to the handler in `CommandContext.global` (`src/cli/registry.ts`). Nothing reads it yet (HL-105 spec: "nothing logs yet").
- `src/cli/output.ts`: a failure is one line on stderr, `hydraloop: <CODE>: <message>`, with line breaks folded to one space (D-009). The CLI writes through `CliIo`, so tests pass a fake stdout and stderr.
- `src/core/env.ts` (D-017): reads only the env it is given, default `process.env`; a key counts only as an own key.
- `src/core/markers/index.ts` line 52: the private run rule `RUN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/`. `writeMarker` throws on a run that breaks it.
- `src/core/markers/legacy.ts`: `LEGACY_RUN = 'legacy'` fills the run of an old marker. Its comment: "A real run ID starts with a date".
- `src/core/markers/kinds.ts` line 38: "run: a run ID, such as 20261130-0412-a3f9" (the LOOP.md format).
- No run ID code. LOOP.md section 0 makes RUN with `date -u +%Y%m%d-%H%M` plus 4 random hex characters. The plan (E1 HL-107, E5 HL-504, HL-505, HL-506) writes examples as `20261130-ab12`.
- Later users: E5 HL-505 "Put the run ID in HYDRALOOP_RUN_ID for child commands and print it"; E5 HL-506 finds claims "with the same run ID"; E8 HL-805 counts entries by run ID; E7 HL-704 records the tester's run ID.
- `docs/architecture.md` line 49: "Planned: the logger with a run ID (E1)".

## What the issue asks

1. `src/core/log.ts`: a small logger with debug, info, warn and error that writes to stderr, so stdout stays clean for `--json`. Debug only with `--verbose`.
2. `src/core/run-id.ts`: each process gets a run ID, the date plus a short random part, "like 20261130-ab12".
3. `HYDRALOOP_RUN_ID` sets the ID, so the agent and the core share one ID in a run.
4. Proof: `test/core/run-id.test.ts` checks the format and the env override.

## Depth

small, from the `size:small` label. One area (`src/core/`), no new command or file format, no decision change. It adds two APIs that E5 and E7 build on and picks the run ID format, so, as HL-212 did, this run writes a short design and has it reviewed. Spec and plan are short and self-checked.

## Open questions, with the pick

1. **The format.** The issue's example is `20261130-ab12`; LOOP.md and `kinds.ts` use `20261130-0412-a3f9`, and every run so far wrote that form. Pick: `YYYYMMDD-HHMM-xxxx` in UTC, with 4 lower-case hex characters from `node:crypto`. It is still "the date plus a short random part", it matches the IDs runs write today, and the time cuts the chance that two runs on one day share an ID (the lock and E8's count tell runs apart by ID). Draft decision.
2. **A bad override.** `HYDRALOOP_RUN_ID` goes into every marker, so it must pass the marker run rule, or `writeMarker` throws later, far from the cause. Pick: trim it; blank counts as unset (D-015); a value that breaks the run rule, or is `legacy` in any case (`LEGACY_RUN`), throws `HydraError('CONFIG_INVALID')` with a fixed message that does not echo the value. The run rule stays one rule: `markers/index.ts` exports `isRunId`, and `run-id.ts` uses it. That touches a guard path.
3. **One ID per process.** Pick: `runId()` reads `process.env` once, on its first call, and returns the same ID for the life of the process. Pure helpers (`newRunId`, `resolveRunId`) take the clock, the random bytes and the env, so tests need no module reset.
4. **The log line.** Pick: `hydraloop: <level>: <message>`, one line, line breaks folded to one space as `formatError` does. Level names are lower case, so a log line never looks like an error line (`hydraloop: INTERNAL: ...`).
5. **Linking `--verbose`.** The issue says debug shows only with `--verbose`. Pick: `runCli` builds a logger from `global.verbose` that writes to `io.stderr`, and passes it to the handler as `CommandContext.log`. No command logs yet. Plugging the logger into `loadConfig` and `parseMarkers` is left out: no caller needs it yet, and D-037 sends `config` log lines into the result.
6. **A write that throws.** Pick: the throw goes up, as with `loadConfig`'s `log` callback (HL-207). In `runCli` it ends in one line and exit 22 like any handler throw.
