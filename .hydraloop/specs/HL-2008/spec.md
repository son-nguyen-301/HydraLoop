# HL-2008 spec

## Goal

The "Add a command" section of `CONTRIBUTING.md` shows how to add a command to the real `defaultRegistry`, and says how command groups work, so a reader who copies it keeps every built-in command.

## In scope

1. Replace the register example in "Add a command" with the real `src/cli/commands.ts` plus the hello import and one `.register(helloCommand)` in the chain. It keeps `deps: CommandDeps = {}`, `registerConfigCommands(..., deps)` and `pushCommand(deps)`.
2. One sentence before the example: add the import and one `.register` call to the chain, and keep the rest.
3. A short paragraph after it: a command name is one word or two; a two-word name such as `config check` puts the command in a group named by its first word; `Registry.group(name, summary)` sets the group's help summary, and a group name is one word; `hydraloop <group>` alone prints the group's help and exits with `USAGE`; see `registerConfigCommands` in `src/cli/commands/config.ts`; cite D-036.

## Out of scope

- No change to `src/` or `test/`.
- The hello command file, its test and its path (`src/cli/hello.ts`) stay as they are.
- No change to `docs/architecture.md`.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | run | The hello example from `CONTRIBUTING.md` works on the real code: copy `src/cli/hello.ts`, the new `src/cli/commands.ts` and `test/cli/hello.test.ts` from the doc's code blocks into a scratch copy of the branch, then `npm run typecheck`, `npx vitest run test/cli/hello.test.ts` and `npm run build` pass, and `node dist/cli/main.js --help` lists `version`, `config`, `push` and `hello`. |
| 2 | command | The register code block in `CONTRIBUTING.md` holds every line of `src/cli/commands.ts`, in order, plus only the hello import and the hello `.register` call. |
| 3 | command | `CONTRIBUTING.md` names `` `Registry.group` ``, `` `config check` `` and `D-036` in "Add a command", and no longer holds `export function defaultRegistry(): Registry`. |
| 4 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` pass. |
| 5 | command | `git diff --name-only origin/main...HEAD` lists only `CONTRIBUTING.md`, files under `.hydraloop/specs/HL-2008/` and files under `.hydraloop/memory/`, none under `.hydraloop/memory/archive/`. |
