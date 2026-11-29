# Spec: HL-203 Add the hydraloop config check command

## Goal

The owner and the agent run `hydraloop config check` to learn whether the config a run will use is good, and `hydraloop config show` to see the exact merged values. Both read `hydraloop.yaml` from the current folder, and on a local run the global file too, through `loadConfig` (D-016, D-017).

## In scope

- Two-word command names in the CLI: a name `<group> <command>` (one space) makes a commander group `<group>` with `<command>` under it. `Registry.group(name, summary)` sets the group's help summary.
  - `hydraloop <group>` alone prints the group's help on stderr and exits with `USAGE` (23), as D-009 says for no command.
  - `hydraloop <group> <unknown>` prints one `hydraloop: USAGE: ...` line on stderr and exits 23.
  - `hydraloop <group> --help` exits 0 and lists the group's commands with their summaries.
  - `Registry.register` throws when a name has an empty word (a leading, trailing or double space) or more than two words, and when a name clashes with a group (a one-word `config` and a `config check`, in either order). `Registry.group` takes one word only. Added during the build to match draft decision 1; covered by `test/cli/registry-words.test.ts`.
- `src/cli/commands/config.ts` with `config check` and `config show`, registered in `defaultRegistry()` with the group `config`.
  - Summaries (lower case, D-010): group `config`: "check and print the config"; `check`: "check hydraloop.yaml and the global config"; `show`: "print the merged config".
  - Folder: the current folder (`process.cwd()`). Env: `process.env`. Both can be passed in for tests (`defaultRegistry(deps)` and `configCommands(deps)`, with `cwd`, `env`, `home`, `userHome`).
  - The loader's log lines (the cloud line, D-017) go into the result as notes. The command passes its own `log`, so nothing is written to `process.stderr` outside the CLI's io.
  - `config check`, good config: exit 0. stdout is `ok`, then one `note: <line>` per log line, then one `warning: <line>` per warning (repo file first, then the global file), each on its own line. stderr is empty.
  - `config show`, good config: exit 0. stdout is one `# note: <line>` per log line, then one `# warning: <line>` per warning, then the merged config as YAML (`yaml` `stringify`). The text parses back with `yaml` `parse` to a value equal to the merged config.
  - `--json`, both commands: one JSON line `{"ok":true,"text":<the plain text>,"data":{...}}`, where `data` is `{ config, sources, warnings, notes, run, files }`: `config`, `sources` and `warnings` as `loadConfig` gives them, `notes` the log lines, `run` `{ cloud, reason }`, and `files` `{ repo: <absolute path of hydraloop.yaml>, global: <absolute path of the global file, or null when it was not read or is missing> }`.
  - A bad config, both commands: the `ConfigError` from `loadConfig` is thrown, so the CLI prints `hydraloop: CONFIG_INVALID: <the error lines joined with "; ">` on stderr, or with `--json` the D-009 JSON line, and exits 20. stdout is empty. A missing `hydraloop.yaml` is the same, with the loader's `not found` line.
- `docs/architecture.md`: the line that says the CLI has one command names the config commands too.
- The spec folder for HL-203, with draft decisions for the command groups and the config command output.

## Out of scope

- A `--dir` option or a search up the folder tree for `hydraloop.yaml`.
- Any change to `src/core/` (the loader, the schema, the error format).
- The JSON Schema for editors (HL-204) and `repos.yaml` (HL-208).
- A change to the D-009 error shape (no error lines in the JSON error data).

## Acceptance items

| # | Proof | Item |
| --- | --- | --- |
| 1 | command | The issue's check 1. After `npm run build`, in a temp folder that holds `test/fixtures/config/homereel.yaml` as `hydraloop.yaml`: `HYDRALOOP_LOCAL=true HYDRALOOP_HOME=<empty temp folder> node <worktree>/dist/cli/main.js config check` prints exactly `ok` on stdout, nothing on stderr, and exits 0. With `CLAUDE_CODE_REMOTE=true` and no `HYDRALOOP_LOCAL`, the first line is `ok`, the next is the `note: cloud run (CLAUDE_CODE_REMOTE=true): ...` line, stderr is empty and it exits 0. |
| 2 | command | The issue's check 2. The same with `test/fixtures/config/broken.yaml` as `hydraloop.yaml`: stdout is empty, stderr is one line that starts `hydraloop: CONFIG_INVALID: hydraloop.yaml: `, and the exit code is 20. |
| 3 | test | `config check` on a good config, through `runCli` and `defaultRegistry(deps)`: exact stdout `ok\n` for the Homereel file on a local run with no global file; one `warning:` line per warning, in order, for a file with unknown keys; the `note:` line on a cloud run, with nothing written to `process.stderr`; on a local run with a global file, the global warnings follow the repo ones. stderr is empty and the exit code is 0 in each case. |
| 4 | test | `config check` on a bad config: `broken.yaml` gives exit 20, empty stdout and stderr exactly `hydraloop: CONFIG_INVALID: ` plus its error lines joined with "; ", and a new line. With `--json` the stderr line is the D-009 JSON with `code` `CONFIG_INVALID` and `exitCode` 20. A folder with no `hydraloop.yaml` gives exit 20 and the `not found` line. A bad global file on a local run gives exit 20 too. |
| 5 | test | `config check --json` prints one JSON line with `ok` true, `text` equal to the plain text, and `data` with `config`, `sources` and `warnings` equal to what `loadConfig` gives for the same folder and env, `notes`, `run`, and `files` (`repo` the absolute `hydraloop.yaml` path; `global` the global file path on a local run with a global file, else null). |
| 6 | test | `config show` prints the notes and warnings as `# note:` and `# warning:` lines, then YAML that parses back to the merged config, and exits 0. `config show --json` gives the same `data` as `config check --json`. A bad config exits 20 with the same stderr line as `config check`. |
| 7 | test | The command group: `config` alone exits 23 with empty stdout and a help text on stderr that lists `check` and `show`; `config junk` exits 23 with one `hydraloop: USAGE: ` line; `config --help` exits 0 and lists `check` and `show` with their summaries; `--help` lists `config` with its summary; `version` still works. `Registry.register` throws on an empty word and on a group clash in either order; a group set with `Registry.group` shows its summary in the help. |
| 8 | run | The bin as users get it (memory `cli/bin-proofs.md`): after `npm install -g --prefix <tmp> --offline --install-links=false .`, `<tmp>/bin/hydraloop config show` in the Homereel temp folder exits 0 and its stdout parses as YAML with `repo: son-nguyen-301/homereel`, and `<tmp>/bin/hydraloop config check --json` prints one JSON line with `ok` true. |
| 9 | command | The checks pass: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `cd planning && npm ci && npm run check`. |
| 10 | command | The PR diff touches only `src/cli/`, `test/cli/`, `docs/architecture.md`, files under `.hydraloop/specs/HL-203/`, and files under `.hydraloop/memory/` (not `archive/`). No approved test file changes after `tests-approved` unless the PR says why. |
