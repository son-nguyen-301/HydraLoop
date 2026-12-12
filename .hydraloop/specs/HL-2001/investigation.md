# HL-2001 investigation

Issue #389, found in PR #388 (HL-105). Labels: `task`, `P3`, `size:small`, `found-by-loop`, `area:infra`. Needs #9 (closed). No open blocked-by link.

## What exists today

- `src/cli/version.ts`: `readVersion()` reads `package.json`. `versionCommand.handler` calls `readVersion()` itself and ignores the version `runCli` gets.
- `src/cli/run.ts`: `runCli(argv, { registry, version, io })` resolves `version` (a string or a function) and passes it to commander's `.version()`, which makes `--version` and `-V`. It adds the global options `--json`, `--repo <owner/name>` and `--verbose`. Each command's action builds a `CommandContext` of `{ options, global, log }`.
- `src/cli/registry.ts`: `CommandContext`, `Command`, `commandWords` and `Registry`. `Registry.register` throws on a bad name, a second command of the same name and a group clash (D-036). It does not look at the options, and does not stop the name `help`.
- `src/cli/main.ts` passes `readVersion` as the version, so the real bin prints the same value both ways today. The gap shows only when a caller passes another version, as tests do.
- Commands today: `version`, `config check`, `config show`, `push` (`--branch <name>`). None clashes.
- `CommandContext` is built only in `src/cli/run.ts`. No test builds one by hand (`grep -rn "global: {" test/cli` finds none).
- `CONTRIBUTING.md` "Add a command" and `docs/architecture.md` line 65 describe the registry.

## What the issue asks

1. `runCli(["version"], { version: "1.2.3-x" })` prints `1.2.3-x`, the same as `--version`.
2. Registering a command named `help`, or with an option `--json`, `--repo`, `--verbose`, `-V` or `-h`, throws an error that names the clash.

## Depth

Small: the `size:small` label. One area (`src/cli/`), no new command, module or file format, no decision change. One draft decision adds a rule next to D-036; it changes none.

## Choices

- The version reaches handlers as a new field `version: string` on `CommandContext`. `versionCommand` prints `ctx.version`. `readVersion` stays for `main.ts`.
- The guard sits in `Registry.register` and `Registry.group`, as the issue suggests. The reserved lists are exported constants in `registry.ts`. `run.ts` still writes the global options out, so a new global option must be added to `RESERVED_FLAGS` by hand.
- Reserved names: `help` as any word of a command name, and as a group name. Commander adds an implicit `help` command to the program and to each group.
- Reserved flags: `--json`, `--repo`, `--verbose`, `--version`, `-V`, `-h`, `--help`, and the `--no-` forms of the long ones (`--no-json` and so on), since commander stores those under the same key as the global option.

## Trial

The tests in `run.test.ts` and `errors-run.test.ts` that read the version run through `runReal`, which passes `readVersion()`, so they keep passing. No old test registers `help` or a reserved flag.

Correction after the build: one old test breaks. `test/cli/groups.test.ts` "item 7: the config group in the default registry > version still works" runs `version` with `runCli` given `9.9.9` and expected the `package.json` version. That is the two-source bug this task fixes. The build changes its expected value to `9.9.9`; the code reviewer must OK it (LOOP.md section 10).

## Open questions

None.
