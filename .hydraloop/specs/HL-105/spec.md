# Spec: HL-105

## Goal

The `hydraloop` bin exists. Each later command is one entry in a registry: a name, a summary, its options and a handler that returns a result object. The CLI builds its parser from that registry.

## In scope

- `package.json`: `"bin": { "hydraloop": "dist/cli/main.js" }` and the runtime dependency `commander` pinned to `~14.0.3` (draft decision in `decisions.md`).
- `src/cli/registry.ts`: the `Command` type (name, summary, options, handler), the option and result types, and a registry that holds commands by name. The result type is `{ ok: boolean; text: string; data?: unknown }`, the shape HL-106 names, so HL-106 does not have to change handlers.
- `src/cli/run.ts` (a file the issue does not list): exports `runCli`, which builds the commander program from a registry and runs it on an argument list, writing to a given stdout and stderr, and returns the exit code. It is kept apart from `main.ts` so tests can import it without starting the CLI.
- `src/cli/main.ts`: the bin entry, with a `#!/usr/bin/env node` shebang. It only calls `runCli` with the default registry and `process.argv`, and sets `process.exitCode`.
- Global options on every command: `--json`, `--repo <owner/name>`, `--verbose`. They are allowed before or after the command name. `--repo` takes any string for now; checking its form comes with the commands that use it.
- A stub command `version`, plus `--version`, `-V`, `--help` and `-h` at the top level and `--help` on each command.
- A stop-gap for output and errors, which HL-106 replaces: a result prints its `text` and a new line on stdout; with `--json` it prints the whole result as one JSON line. Exit code 0 when `ok` is true. Any failure exits 1 and prints nothing on stdout. A parse error or a handler that throws writes the error message on stderr; a result with `ok: false` writes its `text` on stderr.

## Out of scope

- `src/cli/output.ts`, `printResult`, `src/core/errors.ts`, the error codes, the exit code table and the one-line error format (HL-106).
- The logger and the run ID (HL-107). `--verbose` is parsed and passed on; nothing logs yet.
- Checking the form of `--repo`.
- Real commands other than `version`, positional arguments, and command groups such as `pr open`.
- Reading `hydraloop.yaml` (HL-202).

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/cli/registry.test.ts`: a command registered with its own option is called once with its parsed option value and the parsed global options (`json`, `repo`, `verbose`), when run through `runCli` with an argument list. |
| 2 | test | Global options work before and after the command name: `--json version` and `version --json` both give `json: true`; `--repo a/b` gives `repo: "a/b"`; `--verbose` gives `verbose: true`; with no flags, `json` and `verbose` are `false` and `repo` is not set. |
| 3 | test | `--help` and `-h` exit 0 and print on stdout every registered command name with its summary, and the global options. `<cmd> --help` exits 0 and prints that command's own options. |
| 4 | test | `--version` and `-V` exit 0 and print the `package.json` version and a new line on stdout. |
| 5 | test | `version` prints the `package.json` version and a new line on stdout and exits 0. `version --json` prints exactly one line that parses as JSON with `ok: true` and `data.version` equal to the `package.json` version. |
| 6 | test | Failures exit non-zero and print nothing on stdout, and stderr is not empty: an unknown command; a handler that throws; a handler that returns `ok: false`. |
| 7 | test | The registry throws when a second command with the same name is registered, and lists commands in the order they were registered. |
| 8 | command | After `npm run build`, `node dist/cli/main.js --version` and `node dist/cli/main.js -V` each print exactly the `version` field of `package.json` and exit 0. |
| 9 | command | `node -p "require('./package.json').bin.hydraloop"` prints `dist/cli/main.js`; `node -p "require('./package.json').dependencies.commander"` prints `~14.0.3`; `node -p "require('./package-lock.json').packages['node_modules/commander'].version"` prints 14.0.x; `head -1 dist/cli/main.js` prints `#!/usr/bin/env node`. |
| 10 | run | The built bin runs through a real npm bin link: `tmp=$(mktemp -d) && npm install -g --prefix "$tmp" .`, then `"$tmp/bin/hydraloop" --version` prints the version, `"$tmp/bin/hydraloop" --help` lists `version`, and `"$tmp/bin/hydraloop" version --json` prints the JSON line, all exit 0. No real global folder is touched. |
| 11 | command | `npm ci`, then `npm run typecheck`, `npm test` and `npm run build` exit 0; `cd planning && npm ci && npm run check` exits 0. |

`npm run lint` has no script yet (HL-103), so it is "not added yet" and not a check here.
