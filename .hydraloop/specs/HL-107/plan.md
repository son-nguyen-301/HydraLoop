# Plan: HL-107

Run 20261130-1011-4943. Self-checked (depth small).

## Files

| File | Change |
| --- | --- |
| `src/core/run-id.ts` | New. `RUN_ID_ENV`, `NewRunIdOptions`, `newRunId`, `resolveRunId`, `runId`. |
| `src/core/log.ts` | New. `LOG_LEVELS`, `LogLevel`, `LoggerOptions`, `Logger`, `createLogger`, `formatLogLine`. |
| `src/core/markers/index.ts` | Export `isRunId(value: unknown): value is string`. The `run` rule and the old-marker run check call it. |
| `src/core/index.ts` | Add `export * from './log.js'` and `export * from './run-id.js'`. |
| `src/cli/registry.ts` | `CommandContext` gets `log: Logger` (type import from `../core/log.js`). |
| `src/cli/run.ts` | Build the logger in the action and pass `{ options, global, log }`. |
| `docs/architecture.md` | Move the logger and the run ID to "Today the core has". |
| `test/core/run-id.test.ts` | New, by the tester. Items 1 to 3. |
| `test/core/log.test.ts` | New, by the tester. Item 4. |
| `test/core/markers/run-rule.test.ts` | New, by the tester. Item 5. |
| `test/cli/log.test.ts` | New, by the tester. Item 6. |
| `test/core/log-exports.test.ts` | New, by the tester. Item 7. |
| `.hydraloop/specs/HL-107/` | Stage files, `tests.md`, `evidence/`. |

## Steps

1. Tester writes `tests.md` and the test files; they fail on the code as it is (no `log.ts`, no `run-id.ts`, no `isRunId`, no `ctx.log`).
2. `markers/index.ts`: add `isRunId`, use it in `RULES.run` and in the old-marker check.
3. `run-id.ts`:
   - `newRunId`: read the clock once; check `instanceof Date`, a finite time, year 1000 to 9999; ask for 2 bytes; check `instanceof Uint8Array` and length at least 2; format with `getUTC*` and `padStart`.
   - `resolveRunId`: own-key check with `Object.prototype.hasOwnProperty.call`; string only; trim; blank gives `newRunId(options)`; `isRunId` and not `legacy` (lower-cased compare) else `HydraError('CONFIG_INVALID', <fixed message>)`.
   - `runId`: a module `let cached: string | undefined`; set only after `resolveRunId(process.env)` returns.
4. `log.ts`: `formatLogLine` folds `/\s*[\r\n]+\s*/g` to one space and trims; an empty message drops the space. A safe `toText` for non-strings. `createLogger` builds four arrow functions on one `emit(level, message)`; the default `write` calls `process.stderr.write(text)` at the call. Freeze the object.
5. `registry.ts` and `run.ts`: add `log`.
6. `index.ts` barrel lines, `docs/architecture.md`.
7. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`.

## Tests to add

The five files above. Inputs are built in the test: a fixed `Date`, fixed `Uint8Array` bytes, plain env objects, a fake `CliIo`, a spy on `process.stderr.write` and `process.stdout.write`. `runId()` keeps state per module, so its tests use `vi.resetModules()` and a fresh dynamic import, with `process.env` set and restored in each test. No GitHub, npm or model call.

## Risks

- `runId` state leaks between test files if a file imports it statically; vitest isolates each file, and `vi.resetModules()` covers tests in one file.
- `process.env` values are always strings, so the non-string checks only run through `resolveRunId` with a plain object.
- `@typescript-eslint/unbound-method`: the logger uses function properties, and `runCli` passes an arrow to `write` (design round 2).
