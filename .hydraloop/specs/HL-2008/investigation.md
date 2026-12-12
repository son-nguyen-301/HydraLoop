# HL-2008 investigation

Issue #422, found in PR #421. Sprint 2, P2, `size:small`, `area:config`.

## What exists today

- `CONTRIBUTING.md` lines 75 to 87, "Add a command": the register example shows `defaultRegistry()` with no argument, returning `new Registry().register(versionCommand).register(helloCommand)`. A reader who copies it drops the `config` group and `push`.
- `src/cli/commands.ts`: `defaultRegistry(deps: CommandDeps = {})` returns `registerConfigCommands(new Registry().register(versionCommand), deps).register(pushCommand(deps))`. `CommandDeps` is `PushDeps`.
- `src/cli/commands/config.ts`: `registerConfigCommands(registry, deps)` calls `registry.group('config', 'check and print the config')`, then registers `config check` and `config show`.
- `src/cli/registry.ts`: `commandWords` takes a name of one word or two, split on one space. `Registry.group(name, summary)` sets a group's help summary; a group name is one word. `register` throws on a clash with a group.
- D-036 (from HL-203, PR #421) backs the two-word names and `Registry.group`.
- The issue was written before HL-215 added `push` (PR #475 and on), so the real `defaultRegistry` now also registers `pushCommand(deps)`.
- `docs/architecture.md` line 65 already says a two-word name puts a command in a group and links to CONTRIBUTING. No change needed there.
- The hello test in CONTRIBUTING calls `defaultRegistry()` with no argument. That still type-checks, since `deps` has a default.

## What the issue asks

1. The `defaultRegistry` example keeps the `deps` argument and the config group, matching `src/cli/commands.ts`.
2. CONTRIBUTING names two-word command names and `Registry.group`, and cites the decision behind them (D-036).
3. lint, typecheck, test and build pass.

## Depth

small: the label says so. One file of docs, no `src/` code, no decision change.

## Open questions

None. The example will also keep `pushCommand(deps)`, since the issue asks it to match `src/cli/commands.ts`.
