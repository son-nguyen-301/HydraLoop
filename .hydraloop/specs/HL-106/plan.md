# Plan: HL-106

## Interfaces

`src/core/errors.ts` (new):

- `ERROR_CODES`: the 8 codes, as a `const` array, in table order.
- `type ErrorCode = (typeof ERROR_CODES)[number]`.
- `EXIT_OK = 0`.
- `EXIT_CODES: Readonly<Record<ErrorCode, number>>`: the table in spec.md. The one place the numbers live.
- `exitCodeFor(code: ErrorCode): number`.
- `isExpectedStop(code: ErrorCode): boolean`: true when the exit code is 10 to 19.
- `class HydraError extends Error`: `constructor(code: ErrorCode, message: string, options?: { cause?: unknown })`, `readonly code`, `name = "HydraError"`, getter `exitCode`.
- `toHydraError(err: unknown): HydraError`: a `HydraError` as is; an `Error` becomes `INTERNAL` with its message and the error as `cause`; any other value becomes `INTERNAL` with `String(value)`.

`src/cli/output.ts` (new):

- `CliIo` moves here from `run.ts`. `run.ts` re-exports it, so `import type { CliIo } from "src/cli/run.js"` still works.
- `interface OutputOptions { json: boolean; io?: CliIo }`. With no `io`, it writes to `process.stdout` and `process.stderr`.
- `formatResult(result: CommandResult, { json }): string`: the text and a new line, or one JSON line.
- `printResult(result, options): void`: `formatResult`, to stdout when `ok`, else to stderr.
- `formatError(error: HydraError, { json }): string`: the error line from spec.md "Formats".
- `printError(error, options): void`: `formatError`, always to stderr.

`src/cli/run.ts` (change):

- `RunOptions.version: string | (() => string)`.
- Everything runs inside one try. The version function is called inside it.
- Commander's own error output is turned off (`configureOutput({ outputError: () => {} })`), and its help and version output still go to `io`.
- A `CommanderError` with exit code 0 returns 0. `commander.help` (no command; commander already wrote the help on stderr) returns `USAGE`'s code. Any other `CommanderError` prints `printError(new HydraError("USAGE", <message without "error: ">))` and returns 23.
- Any other throw: `toHydraError`, `printError`, return `exitCodeFor`.
- The JSON flag for an error line: the parsed `--json` when a handler ran, else whether argv holds `--json` before any `--`.
- A result with `ok: false`: `printResult` (stderr), return `EXIT_CODES.INTERNAL`.
- Success: `printResult`, return 0.

Other changes:

- `src/cli/main.ts`: pass `version: readVersion` (the function).
- `src/cli/version.ts`: summary "print the HydraLoop version".
- `src/cli/registry.ts`: fix the `CommandResult` comment.
- `src/core/index.ts`: `export * from "./errors.js"`.
- `src/cli/index.ts`: `export * from "./output.js"`.

## Steps

1. Tester agent writes `tests.md`, `test/core/errors.test.ts`, `test/cli/output.test.ts`, `test/cli/errors-run.test.ts` and `proofs.sh` (items 7 and 8). They fail first.
2. Write `src/core/errors.ts`.
3. Write `src/cli/output.ts` and move `CliIo`.
4. Change `src/cli/run.ts`, `main.ts`, `version.ts`, `registry.ts`, the two index files.
5. Run every check and `proofs.sh`.

## Tests to add

- `test/core/errors.test.ts`: item 2.
- `test/cli/output.test.ts`: item 1.
- `test/cli/errors-run.test.ts`: items 3, 4, 5 and 6, through `runCli` with a fake `CliIo`.
- `.hydraloop/specs/HL-106/proofs.sh`: items 7 and 8.

## Risks

- Commander might write a parse error before we can silence it. `configureOutput({ outputError })` covers every `this.error` call in commander 14; the tests check stderr has exactly one line.
- Moving `CliIo` could break the HL-105 tests' type import. The re-export keeps it.
