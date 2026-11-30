# Design: HL-107 - Logger with a run ID

Run 20261130-0941-359f. Depth small; a short design because this picks the run ID format and adds two APIs that E5, E7 and E8 build on.

## The parts

- New `src/core/run-id.ts`: makes a run ID, reads `HYDRALOOP_RUN_ID`, and keeps one ID per process. It uses `node:crypto` for the random part and the clock for the date. `runId()` reads `process.env` once, through `resolveRunId()`.
- New `src/core/log.ts`: a logger with `debug`, `info`, `warn` and `error`. It writes one line per call to stderr, or to a `write` function it is given. `debug` writes only when `verbose` is true.
- `src/core/markers/index.ts`: export the run rule it already has as `isRunId(value: unknown): value is string` (true only for a string that passes `RUN`). The `run` field rule (`run: textRule(...)`) and the old-marker run check in the parser call it, so the marker rule and the override check are one rule. No other change there. This is a guard path: the code review gets a second, security-only reviewer.
- `src/cli/registry.ts`: `CommandContext` gets `log: Logger`.
- `src/cli/run.ts`: `runCli` builds `createLogger({ verbose: global.verbose, write: (text) => io.stderr(text) })` for each handler call. The arrow keeps `io` bound, as `writeErr` does today, and passes `@typescript-eslint/unbound-method`.
- `src/core/index.ts`: `export * from './log.js'` and `export * from './run-id.js'`.
- `docs/architecture.md`: move the logger and the run ID from "Planned" to the list of what the core has today.

## The run ID

Format: `YYYYMMDD-HHMM-xxxx`. The date and the time are UTC. `xxxx` is 4 lower-case hex characters from 2 random bytes. Example: `20261130-0941-359f`. This is the LOOP.md section 0 format, which every run writes today. Every ID passes the marker run rule.

~~~ts
/** The env key that sets the run ID, so the agent and the core share one ID in a run. */
export const RUN_ID_ENV = 'HYDRALOOP_RUN_ID'

export interface NewRunIdOptions {
  /** The clock. Default: () => new Date(). */
  readonly now?: () => Date
  /** The random source. Default: randomBytes from node:crypto. Must return at least size bytes. */
  readonly randomBytes?: (size: number) => Uint8Array
}

/** A new run ID, YYYYMMDD-HHMM-xxxx in UTC with 4 random lower-case hex characters. */
export function newRunId(options?: NewRunIdOptions): string

/**
 * The run ID for this env: HYDRALOOP_RUN_ID when it is set, else a new one.
 * env defaults to process.env, as in env.ts (D-017).
 * Throws HydraError CONFIG_INVALID when the value cannot be a run ID.
 */
export function resolveRunId(env: Env = process.env, options?: NewRunIdOptions): string

/** This process's run ID. The first call resolves it from process.env; every later call returns the same ID. */
export function runId(): string
~~~

`Env` is the type from `src/core/env.ts`.

Rules:

1. `newRunId` reads the clock once. A clock that gives a value that is not a valid `Date` throws a `TypeError` with the fixed message `run ID clock gave no valid date`. A year outside 1000 to 9999 throws the same way, so the date part is always 8 digits.
2. `newRunId` asks for 2 random bytes and takes the first 2. A source that gives fewer than 2, or not a `Uint8Array`, throws a `TypeError` with the fixed message `run ID random source gave too few bytes`.
3. `resolveRunId` reads `env[RUN_ID_ENV]` only as an own key that holds a string, as `env.ts` does. It trims the value (JS `trim`). An empty result counts as unset: it returns `newRunId(options)`.
4. A set value must pass `isRunId` and must not be `legacy` in any case (`LEGACY_RUN`, D-038). Else it throws `HydraError('CONFIG_INVALID', 'HYDRALOOP_RUN_ID is not a valid run ID: use 1 to 64 of A-Z a-z 0-9 . _ -, starting with a letter or digit, and not "legacy"')`. The message never holds the value: env text can be any length and any character.
5. A set value that passes is returned trimmed, as is. The override does not have to look like a generated ID: an agent may share an ID in the plan's short form (`20261130-ab12`) or LOOP.md's form, and both pass the marker rule.
6. `runId` keeps the first result in the module. If the first call throws, nothing is kept, and the next call tries again. It never writes `process.env`; putting the ID in `HYDRALOOP_RUN_ID` for child commands is E5's (HL-505).

## The logger

~~~ts
/** The log levels, lowest first. Frozen. */
export const LOG_LEVELS: readonly ['debug', 'info', 'warn', 'error']
export type LogLevel = (typeof LOG_LEVELS)[number]

export interface LoggerOptions {
  /** True writes debug lines. Default false. */
  readonly verbose?: boolean
  /** Where a line goes, with its line end. Default: process.stderr.write. */
  readonly write?: (text: string) => void
}

export interface Logger {
  readonly verbose: boolean
  /** Function properties, not methods: they need no this, so a caller may pass log.info on. */
  readonly debug: (message: string) => void
  readonly info: (message: string) => void
  readonly warn: (message: string) => void
  readonly error: (message: string) => void
}

/** A logger that writes one line per call, to stderr unless write is given. */
export function createLogger(options?: LoggerOptions): Logger

/** One log line, with its line end: "hydraloop: <level>: <message>\n". */
export function formatLogLine(level: LogLevel, message: string): string
~~~

Rules:

1. A line is `hydraloop: <level>: <message>\n`. The level is lower case. A run of CR and LF in the message, with the spaces around it, becomes one space, and the message is trimmed, as `formatError` does. So one call always writes exactly one line. An empty message after that (empty, only spaces, only line breaks) writes `hydraloop: <level>:\n`, with no space after the colon.
2. A value that is not a string (a caller outside TypeScript) is written as `String(value)`; if that throws, the message is `unknown message`. The logger never throws on its own.
3. `verbose` is `options.verbose === true`. `debug` writes nothing unless it is true. `info`, `warn` and `error` always write.
4. `write` is called once per line, at the call. A throw from `write` goes up to the caller (as `loadConfig`'s `log`). The default calls `process.stderr.write` at the call, not at `createLogger`, so a test that swaps `process.stderr.write` sees the line.
5. Nothing goes to stdout, ever.
6. The returned object is frozen. Its methods need no `this`, so `const { warn } = log` works.

## What changes for other modules

- Handlers get `ctx.log`. A handler that does not use it is unchanged. A test that builds a `CommandContext` by hand must add `log`; today no test does (they all go through `runCli`).
- In `runCli`, a throw from `ctx.log` goes up like any handler throw. When `io.stderr` throws only for the log line, the result is one error line and exit 22. When `io.stderr` always throws, the error line cannot be printed either, and `runCli` rejects, as it does today for any error on a broken stderr. This task does not change that.
- `loadConfig`'s `log` and `parseMarkers`'s `debug` stay as they are. A later caller can pass `log.info` or `log.debug` to them.

## Options

1. **Run ID format `YYYYMMDD-HHMM-xxxx` (picked).** Matches LOOP.md and `kinds.ts`, so the IDs the hand-run loop writes and the core's look the same. The time part makes a clash between two runs on one day unlikely (the lock and E8's count tell runs apart by ID).
2. **`YYYYMMDD-xxxx`, the issue's example.** Shorter, but only 65,536 IDs per day, and different from every ID written so far. Not picked. The override still accepts it.
3. **A bad override is dropped and a new ID is made.** The agent and the core would then write different IDs with no sign of it. Not picked: it throws.
4. **A logger that swallows a throw from `write`.** Hides a broken stream. Not picked, to match `loadConfig`.

## Draft decisions

Go in `decisions.md`:

1. A run ID is `YYYYMMDD-HHMM-xxxx` in UTC, 4 random lower-case hex characters from `node:crypto`. `HYDRALOOP_RUN_ID`, trimmed, sets it when not blank; it must pass the marker run rule and must not be `legacy`, else `CONFIG_INVALID` with a fixed message. `runId()` gives one ID per process.
2. A log line is `hydraloop: <level>: <message>` on stderr, one line per call, level lower case; `debug` only with `--verbose`. Handlers get the logger as `ctx.log`.
