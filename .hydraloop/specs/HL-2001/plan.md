# HL-2001 plan

## Files

- `src/cli/registry.ts`: add `version: string` to `CommandContext`. Add `RESERVED_NAMES`, `RESERVED_FLAGS` and a helper `optionFlags(flags)` that splits a flags string into its flags. Call the guard at the top of `register` (after `commandWords`) and in `group`.
- `src/cli/run.ts`: pass `version` into the handler context.
- `src/cli/version.ts`: the handler reads `ctx.version`.
- `CONTRIBUTING.md`: one sentence in "Add a command": `help` and the global flags are reserved, and the handler gets the version as `ctx.version`.
- `docs/architecture.md` line 65: one clause on the reserved names and flags.

## Steps

1. Tester writes the acceptance tests (they fail on today's code).
2. Change `registry.ts`, then `run.ts`, then `version.ts`.
3. Update the two docs.
4. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`.

## Tests to add

- `test/cli/registry-reserved.test.ts`: items 2 and 3.
- `test/cli/version-source.test.ts`: item 1.

## Risks

- A new required field on `CommandContext` breaks any code that builds one. Only `run.ts` does.
- Commander's flag syntax also allows `-j|--json`; the split covers `|`.
