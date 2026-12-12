# HL-2001 spec: one version source, and reserved command names and flags

## Goal

The `version` command prints the version `runCli` gets, the same as `--version`. A command cannot take a name or an option that commander or the global options own: `Registry` throws, and the message names the clash.

## In scope

All in `src/cli/registry.ts`, `src/cli/run.ts` and `src/cli/version.ts`, plus one line each in `CONTRIBUTING.md` and `docs/architecture.md`.

1. `CommandContext` gets `version: string`: the version `runCli` resolved. `runCli` sets it for every handler.
2. `versionCommand` prints `ctx.version` (text and `data.version`). It no longer reads `package.json`. `readVersion` stays exported and unchanged.
3. `registry.ts` exports `RESERVED_NAMES` (`['help']`) and `RESERVED_FLAGS` (`--json`, `--repo`, `--verbose`, `--version`, `--help`, `-V`, `-h`).
4. `Registry.register` throws when any word of the command name is in `RESERVED_NAMES`. Message: `command name is reserved: help` (the reserved word).
5. `Registry.group` throws on a reserved group name with the same message.
6. `Registry.register` throws when an option's flags hold a reserved flag. The flags string splits on spaces, commas and `|`; each part that starts with `-` is a flag, and a part like `<n>` or `[n]` is not. A long flag `--no-<x>` is reserved when `--<x>` is. Message: `option is reserved: <flag> (command <name>)`, with the flag as written.
7. A command that throws in `register` is not added: `get` gives `undefined` and `list` leaves it out.
8. The guard runs before the duplicate and group checks, so a reserved name gives the reserved message. The name check runs before the option check: a command with both a reserved name and a reserved option gives the name message.
9. Flags match exactly, with case: `-V` is reserved, `-v` and `--JSON` are not.

## Out of scope

- A clash between a command's own options (two options with one flag). Commander handles it.
- Any flag commander adds that HydraLoop does not use today.
- Changing `main.ts`: it already passes `readVersion`.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `runCli(['version'], { version: '1.2.3-x' })` prints `1.2.3-x\n`, the same as `runCli(['--version'], ...)`; with `--json`, `data.version` is `1.2.3-x`. A version given as a function gives the same. |
| 2 | test | `register` of a command named `help`, `help me`, or `config help` throws `command name is reserved: help`; `group('help', ...)` throws the same. The command is not in `list()` after. `helper` and `helpme` are fine. |
| 3 | test | `register` of a command with an option whose flags hold `--json`, `--repo <x>`, `--verbose`, `--version`, `--help`, `-V`, `-h`, `-j, --json`, `--no-json` or `--no-verbose` throws `option is reserved: <flag> (command <name>)`. `--json-out`, `--repository <x>`, `-v`, `--JSON` and `--branch <name>` are fine. A command named `help` with the option `--json` throws the name message. |
| 4 | test | The default registry still builds, and every old test still passes. |
| 5 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` pass. |
| 6 | run | `npm run build`, then `node dist/cli/main.js version` and `node dist/cli/main.js --version` print the same line, the `package.json` version. |
| 7 | command | `git diff --name-only origin/main...HEAD` lists only `src/cli/registry.ts`, `src/cli/run.ts`, `src/cli/version.ts`, files under `test/cli/`, `CONTRIBUTING.md`, `docs/architecture.md`, files under `.hydraloop/specs/HL-2001/`, files under `.hydraloop/memory/` (none under `archive/`), and `.hydraloop/DECISIONS.md`. |
