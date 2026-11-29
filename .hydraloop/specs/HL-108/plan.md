# Plan: HL-108 Write README and CONTRIBUTING

## Files

- `README.md` (change): add The parts, Install, Build and test, Quick start, Contributing. Keep the intro, the links and "The loop".
- `CONTRIBUTING.md` (new): Set up, Scripts, Add a command, Tests, Code style, PR rules.
- `.hydraloop/specs/HL-108/`: investigation, rules pack, spec, plan, tests, the proof script the tester writes, evidence.

## Steps

1. Tester writes `tests.md` and the proof script, runs it before the build, records the failures.
2. Write `README.md`. Every command in a fenced `sh` block is one a reader runs as is. Quick start shows the real output of `--help`, `--version` and `version --json` from this branch's build.
3. Write `CONTRIBUTING.md`. "Add a command" uses a `hello` example: `src/cli/hello.ts`, the line in `src/cli/commands.ts`, `test/cli/hello.test.ts` with `runCli` and a fake io, as in `test/cli/registry.test.ts`. Format the example the Prettier way (single quotes, no semicolons).
4. Run the proof script. Fix the docs until every item passes.
5. Run the item 1 reader check with a fresh agent that reads only README.

## Tests to add

No `src/` code, so no unit tests (hard rule 4). The proofs are command and run proofs in one script in the spec folder. The script must not leave the example command in the worktree: items 1 and 5 run in temp clones.

## Risks

- The docs drift from the code (a script renamed, a file moved). Items 3 and 4 check names and paths.
- The "add a command" example rots when `Command` changes. Item 5 runs it; later tasks that change `Command` must update CONTRIBUTING.
- Saying what does not exist yet. The rules pack lists what is a stub or not built.
