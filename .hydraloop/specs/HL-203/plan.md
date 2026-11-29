# Plan: HL-203 Add the hydraloop config check command

Small depth: self-checked, no stage reviewer (LOOP.md section 8).

## Files

| File | Change |
| --- | --- |
| `src/cli/registry.ts` | Check each name: words split on one space, no empty word. Throw on a clash between a name and a group path. Add `group(name, summary)` and `groupSummary(name)`. |
| `src/cli/run.ts` | For a name with more than one word, find or make the commander group for each leading word (description from `registry.groupSummary`), then add the last word as the command under it. Keep one map of groups by path. |
| `src/cli/commands/config.ts` | New. `ConfigDeps` (`cwd`, `env`, `home`, `userHome`), `configCommands(deps)` that returns the `config check` and `config show` commands, `registerConfigCommands(registry, deps)` that adds the group and both commands. Each handler calls `loadConfig(cwd(), { env, home, userHome, log })` with a no-op `log` and takes the notes from `loaded.lines`. |
| `src/cli/commands.ts` | `defaultRegistry(deps: CommandDeps = {})`; registers `version`, then the config group. |
| `src/cli/index.ts` | Export the config commands. |
| `test/cli/config-check.test.ts`, `test/cli/config-show.test.ts`, `test/cli/groups.test.ts` | New acceptance tests (written by the tester). Temp folders with the fixtures copied in, `HYDRALOOP_HOME` and env passed in, never the real home. |
| `docs/architecture.md` | The CLI line names `version`, `config check` and `config show`. |
| `.hydraloop/specs/HL-203/` | Stage files, `decisions.md`, evidence, proof script. |

## Steps

1. Registry: name check, clash check, groups. Unit-covered by `groups.test.ts`.
2. `runCli`: nested groups. Commander gives `commander.help` for a group with no command (already mapped to USAGE) and `commander.unknownCommand` for a bad one (already mapped to a USAGE line).
3. `config.ts`: the two handlers and the shared data builder. Output exactly as `spec.md` says. `files.global` is `loaded.global?.path ?? null`.
4. Register in `defaultRegistry`, export from `src/cli/index.ts`.
5. Update `docs/architecture.md`.
6. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (memory `tooling/format-and-lint-before-commit.md`).
7. Proofs: `proofs.sh` runs items 1, 2, 8, 9 and 10 and writes the evidence files.

## Tests to add

- `test/cli/config-check.test.ts`: items 3, 4 and 5.
- `test/cli/config-show.test.ts`: item 6.
- `test/cli/groups.test.ts`: item 7.

## Risks

- The sandbox sets `CLAUDE_CODE_REMOTE=true`. Tests must pass their own env, or a test meant as local runs as cloud.
- The global file must never be the real `~/.hydraloop`: tests pass `home` and `userHome` or `HYDRALOOP_HOME` in the env they give.
- Vitest workers cannot `process.chdir`, so the folder comes in through `deps.cwd`.
- `JSON.stringify` and `yaml` `stringify` run inside the try in `runCli` already (memory `cli/catch-everything.md`).

## Changes during the build

- `test/cli/errors-run.test.ts` (HL-106, not an HL-203 approved file): two tests passed each command name as one argv word and looked for the whole name in the top-level help. A two-word name broke both. They now split the name into words and look for its first word. The checks they make (lower case help, the summary paragraph) are unchanged.
- `test/cli/registry-words.test.ts`: new. A name of more than two words and a two-word group name throw, as draft decision 1 says. The first run of this test found that `Registry.group` took a two-word name; the build fixed it.
