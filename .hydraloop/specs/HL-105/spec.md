# Spec: HL-105

## Goal

The `hydraloop` bin exists. Each later command is one entry in a registry: a name, a summary, its options and a handler that returns a result object. The CLI builds its parser from that registry.

## In scope

- `package.json`: `"bin": { "hydraloop": "dist/cli/main.js" }` and the runtime dependency `commander` pinned to `~14.0.3` (draft decision in `decisions.md`).
- `src/cli/registry.ts`: the `Command` type (name, summary, options, handler), the option and result types, and a registry that holds commands by name.
- `src/cli/main.ts`: the bin entry, with a `#!/usr/bin/env node` shebang. It only calls the runner and sets the exit code.
- A runner module that builds the commander program from a registry and runs it on an argument list, writing to a given stdout and stderr. Tests import it.
- Global options on every command: `--json`, `--repo <owner/name>`, `--verbose`. They are allowed before or after the command name.
- A stub command `version`, plus `--version`, `-V`, `--help` and `-h` at the top level and `--help` on each command.
- Simple printing until HL-106: a result prints its `text` and a new line on stdout; with `--json` it prints the whole result as one JSON line. Exit code 0 when `ok` is true, 1 for any failure.

## Out of scope

- `src/cli/output.ts`, `printResult`, `src/core/errors.ts`, the error codes and the exit code table (HL-106).
- The logger and the run ID (HL-107). `--verbose` is parsed and passed on; nothing logs yet.
- Real commands other than `version`, positional arguments, and command groups such as `pr open`.
- Reading `hydraloop.yaml` (HL-202).

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/cli/registry.test.ts`: a command registered with its own option is called once with its parsed option value and the parsed global options (`json`, `repo`, `verbose`), when run through the runner with an argument list. |
| 2 | test | Global options work before and after the command name: `--json version` and `version --json` both give `json: true`; `--repo a/b` gives `repo: "a/b"`; with no flags, `json` and `verbose` are `false` and `repo` is not set. |
| 3 | test | `--repo` with a value that is not `owner/name` (for example `nope`) exits non-zero, writes one error line to stderr, writes nothing to stdout, and does not call the handler. |
| 4 | test | `--help` exits 0 and prints on stdout every registered command name with its summary, and the global options. `<cmd> --help` exits 0 and prints that command's own options. |
| 5 | test | `version` prints the `package.json` version and a new line on stdout and exits 0. `version --json` prints exactly one line that parses as JSON with `ok: true` and `data.version` equal to the `package.json` version. |
| 6 | test | Failures exit 1 and print nothing on stdout: an unknown command (error on stderr); a handler that throws (exactly one line on stderr, with the error message); a handler that returns `ok: false` (its text on stderr). |
| 7 | test | The registry throws when a second command with the same name is registered, and lists commands in the order they were registered. |
| 8 | command | After `npm run build`, `node dist/cli/main.js --version` prints exactly the `version` field of `package.json` and exits 0. |
| 9 | command | `package.json` has `bin.hydraloop` = `dist/cli/main.js` and `dependencies.commander` = `~14.0.3`; `package-lock.json` resolves commander to 14.0.x; `dist/cli/main.js` starts with `#!/usr/bin/env node`. |
| 10 | run | The built bin runs through a symlink, the way npm installs it: `<tmp>/hydraloop --version` prints the version, `<tmp>/hydraloop --help` lists `version`, and `<tmp>/hydraloop version --json` prints the JSON line, all exit 0. |
| 11 | command | `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` exit 0. `npm run lint` is "not added yet" (HL-103). |
