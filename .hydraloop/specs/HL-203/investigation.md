# Investigation: HL-203 Add the hydraloop config check command

Run 20261129-1532-afcd. Issue #23, story #20 (2.1 Repo config hydraloop.yaml with schema, loader and validation), epic #19.

## What exists today

- `src/core/config/index.ts`: `loadConfig(dir, options)` reads `<dir>/hydraloop.yaml`, and on a local run the global file too, merges them (D-016) and returns `{ config, sources, warnings, run, repo, global, lines }`. On a cloud run it calls `options.log` with one line (default: `hydraloop: <line>` on `process.stderr`) and never reads the global file (D-017). Any problem throws `ConfigError` (code `CONFIG_INVALID`, exit 20), whose message joins its lines with "; " (D-013).
- `src/core/config/load-global.ts`: `LoadedGlobalConfig` has `path`, `home`, `warnings`, `style`, `stylePath`.
- `src/cli/registry.ts`: `Command` is `{ name, summary, options?, handler(ctx) }`, held by name in `Registry`. `CommandContext` is `{ options, global }`; it has no cwd, env or io.
- `src/cli/run.ts`: `runCli` builds one commander program and calls `program.command(command.name)` for each command. A thrown `HydraError` prints one stderr line, `hydraloop: <CODE>: <message>`, or one JSON line with `--json`, and exits with its code (D-008, D-009). Printing sits inside the try (memory `cli/catch-everything.md`).
- `src/cli/commands.ts`: `defaultRegistry()` registers only `versionCommand`.
- `test/fixtures/config/homereel.yaml` (a good file, every block) and `test/fixtures/config/broken.yaml` (a bad file, 7 error lines, owner left out). `test/fixtures/config/global.yaml` is a good global file.
- `docs/architecture.md` says the CLI "Today it has one command, `version`". That line goes stale with this task.

## A gap found by probing

`program.command('config check')` in commander 14 does not make a nested command. It makes a command `config` with a required argument named `check`. A probe ran `config check` and `config junk`: both called the same action. So a two-word name needs `runCli` to build a `config` group with `check` and `show` under it. Then `config junk` is an unknown command (USAGE), and `config` alone prints the group's help on stderr and exits with USAGE, as D-009 says for no command.

## What the issue asks

1. Register `config check` in the CLI registry.
2. `config check` prints ok plus any warnings, or the error lines and exits with `CONFIG_INVALID`.
3. `config show` prints the merged config as YAML, or JSON with `--json`.

The "What to do" text adds: it loads the repo config, and the global config on a local run, and with `--json` it prints the merged config. Acceptance: `config check` in a folder with the Homereel example prints ok; with `broken.yaml` it exits with the `CONFIG_INVALID` code. The story's last criterion is the same: exit 0 for a good file, `CONFIG_INVALID` for a bad one.

## Depth

small, from the `size:small` label. One new command file, a small change in `run.ts` and `registry.ts` for two-word names. No change to the config or marker format. The command group is a new CLI convention, so it gets a draft decision; it changes no D-row.

## Open questions

- Which folder: the issue says "inside a folder", so the command reads `hydraloop.yaml` from the current folder. `--repo` is a GitHub `owner/name`, not a path, so it is not used here. No new `--dir` option (not asked).
- Where the error lines go: D-009 and D-013 already say it. The thrown `ConfigError` prints one stderr line with the lines joined by "; ". No new error shape.
