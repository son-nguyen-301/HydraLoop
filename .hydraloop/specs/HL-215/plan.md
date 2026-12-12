# Plan: HL-215

## Files

- `src/cli/commands/push.ts` (new): `PushDeps`, `GitRun`, `GitResult`, `pushCommand(deps)`, the default runner and sleep, the network list, `isNetworkError`, `maskDetail`, `plainPart`.
- `src/cli/commands.ts`: `CommandDeps = PushDeps`; `defaultRegistry` registers `pushCommand(deps)` after the config commands.
- `docs/architecture.md`: lines 51 and 62.
- `test/cli/push.test.ts` (new, by the tester): items 1 to 10.
- `.hydraloop/specs/HL-215/`: spec, plan, tests, decisions, evidence.

## Steps

1. The tester writes `tests.md` and `test/cli/push.test.ts` from the spec. They fail (no `push.ts`).
2. Write `push.ts`:
   - load the config the way `config.ts` does (a small local `load`, same options);
   - read the branch, check it in spec order, call `checkCommand`;
   - push with the retry loop; build the result or the error.
   - The default runner: `execFile('git', args, { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, maxBuffer: 10 MB })`; resolve `{ code, stdout, stderr }` when the error has a numeric `code`, else reject.
3. Register it in `commands.ts`.
4. Update `docs/architecture.md`.
5. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, planning check. Commit and push after each step.
6. Run the proofs and save the evidence.

## Tests to add

`test/cli/push.test.ts`: fake runner tests for items 1 to 8 and 10, and one real-git test (item 9) in a temp folder with a bare remote. The run proof (item 11) is a script in the evidence.

## Risks

- git's own messages differ by version; the tests use the fake runner for every message and real git only for success, upstream and the refusal.
- CI must have git (GitHub's runners do). The real-git test sets `user.name`, `user.email` and `init.defaultBranch` in the temp repo, and passes `HOME` and `GIT_CONFIG_NOSYSTEM` so the user's git config does not leak in. It uses no network.
