# Investigation: HL-105

Task HL-105 (issue #9), story 1.3 (#8), epic E01 (#1), Sprint 1. Run 20261128-1708-3b97.

## What exists today

- `package.json`: ES module package `hydraloop` 0.0.0, `engines.node` `>=20`. Scripts `build` (`tsc -p .`), `typecheck` (`tsc -p tsconfig.test.json`), `test` (`vitest run`), `test:watch`, `clean`. Dev dependencies only: `typescript ~6.0.3` (D-004), `vitest` and `@vitest/coverage-v8` `~4.1.12` (D-005), `@types/node ^20.19.43`. No `bin`, no runtime dependency.
- `src/cli/index.ts`: `export {};` with the comment "The hydraloop command." `src/core/index.ts`, `src/mcp/index.ts`, `src/adapters/index.ts` are the same kind of stub.
- `tsconfig.json`: strict, `NodeNext`, `ES2022`, `rootDir: src`, `outDir: dist`. So `src/cli/main.ts` builds to `dist/cli/main.js`.
- `tsconfig.test.json` (D-006): type-checks `src/`, `test/` and `vitest.config.ts` with `noEmit`.
- `vitest.config.ts`: runs `test/**/*.test.ts`, v8 coverage of `src/**/*.ts`.
- `test/sample.test.ts`: one test that imports `src/core`.
- `hydraloop.yaml` smoke already runs `node dist/cli/main.js --version` once that file exists.
- No lint yet (HL-103, #5) and no CI yet (HL-104, #7).

## What the issue asks

1. `bin` in `package.json`: `{ "hydraloop": "dist/cli/main.js" }`, with a node shebang in `main.ts`.
2. `src/cli/registry.ts` with a `Command` type: name, summary, options, handler. The handler returns a result object.
3. `src/cli/main.ts` builds the parser from the registry. Use a small parser: commander or cac.
4. Global options `--json`, `--repo <owner/name>`, `--verbose`.
5. A stub command `version`, plus `--version` and `--help`.

Acceptance: `test/cli/registry.test.ts` checks that a registered command is called with parsed options (test). `node dist/cli/main.js --version` prints the version from `package.json` (command).

The story (#8) also says `hydraloop --help` lists the commands and `hydraloop <cmd> --help` shows its options.

## Limits from the sibling tasks

- HL-106 (#10) owns the shared output (`src/cli/output.ts`, `printResult`), the `{ ok, text, data }` result shape, the error codes (`src/core/errors.ts`) and the exit code table. So this task prints in the simplest way that works (text, or one JSON line with `--json`) and uses exit code 1 for any failure. HL-106 replaces both. The result type here uses the same `{ ok, text, data }` shape, so HL-106 does not have to change handlers.
- HL-107 (#11) owns the logger and the run ID. `--verbose` is parsed and passed to handlers here; nothing logs yet.

## Findings

- Parser: commander 15.1.0 (latest) needs Node `>=22.12.0`. Commander 14.0.3 needs Node `>=20`, has no dependencies and ships its own types. cac 7.1.1 needs Node `>=20.19.0`. The package supports Node 20 (hard rule 6), so the pick is commander `~14.0.3`. It is the first runtime dependency. This is a new choice, so it goes in `decisions.md` as a draft.
- The version must come from `package.json` at run time. `dist/cli/main.js` and `src/cli/main.ts` both sit two folders below the package root, so `new URL("../../package.json", import.meta.url)` finds it from both.
- Tests should not spawn the built CLI for every case. Keep the bin entry `main.ts` tiny (shebang, call `runCli`, set the exit code), and put the parser in a module the tests import with a fake stdout and stderr.

## Depth

feature. The issue has the `size:feature` label: new behaviour, no decision change.

No design stage. No data or API changes: the issue names the parts, and there is no command API yet to change. The new `Command` type is set out in `plan.md`, and the plan reviewer checks it.

## Open questions

None. The commander pin is a new draft decision, not a change to one in force.
