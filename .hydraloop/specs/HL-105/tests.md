# Tests: HL-105

Items 1 to 7 are Vitest tests in `test/cli/`. Items 8 to 11 are command and run proofs in one shell script, `proofs.sh`.

~~~
npm test
bash .hydraloop/specs/HL-105/proofs.sh
~~~

The tests import only what plan.md's Interfaces section names: `Registry` and the `Command` types from `src/cli/registry.js`, `runCli` and `CliIo` from `src/cli/run.js`, `defaultRegistry()` from `src/cli/commands.js` and `readVersion()` from `src/cli/version.js`. Each test runs `runCli` on an argument list with a fake `CliIo` that collects stdout and stderr as strings, and checks the exit code, the text and what the handler got. They never start a process and never call a real service. Items 4 and 5 read the `version` field of `package.json` in the test with `readFileSync`, not through the code under test.

## Tests (items 1 to 7)

`test/cli/registry.test.ts` covers items 1, 2 and 7. Its fake commands record each `CommandContext` they get and return `{ ok: true }`. `runCli` gets version `9.9.9`.

| Item | Test | Input | Expected |
| --- | --- | --- | --- |
| 1 | calls the handler once with its own option and the global options | Command `greet` with option `--name <name>`. Argv `greet --name Ann --json --repo a/b --verbose`. | Exit 0, stderr empty. Handler called once. `options.name` is `"Ann"`. `global` has `json: true`, `repo: "a/b"`, `verbose: true`. |
| 1 | uses an option's default when the flag is not given | Command `list` with option `--limit <n>`, default `"10"`. Argv `list`. | Exit 0. Handler called once with `options.limit` `"10"`. |
| 1 | does not call the handler of a command that was not named | Commands `first` and `second`. Argv `second`. | Exit 0. `second` called once, `first` never. |
| 2 | six cases, one per argv | A recording command named `version`. Argv `--json version`, `version --json`, `--repo a/b version`, `version --repo a/b`, `--verbose version`, `version --verbose`. | Exit 0, handler called once. `global` has `json: true`, `repo: "a/b"` or `verbose: true`, as the flag says. |
| 2 | with no flags, json and verbose are false and repo is not set | Argv `version`. | `global.json` and `global.verbose` are `false` (not just falsy). `global.repo` is `undefined`. |
| 2 | does not carry options from one run to the next | The same registry, run twice: `--json --verbose --repo a/b version`, then `version`. | The second call has `json: false`, `verbose: false` and no `repo`. |
| 7 | throws when a second command has the same name | Register `dup` twice. | The second `register` throws. |
| 7 | keeps the first command when a duplicate is refused | As above. | `get("dup")` is the first command. `list()` has one entry. |
| 7 | lists commands in the order they were registered | Register `charlie`, `alpha`, `bravo`. | `list()` names are `charlie`, `alpha`, `bravo`. |
| 7 | finds a command by name | Register `alpha` and `bravo`. | `get("bravo")` is that command. `get("nope")` is `undefined`. |

`test/cli/run.test.ts` covers items 3, 4, 5 and 6, plus `help`.

| Item | Test | Input | Expected |
| --- | --- | --- | --- |
| 3 | `--help` and `-h` list every command and the global options | Fake registry: `alpha` ("Show the alpha list", option `--limit <n>` "How many alpha rows to show") and `beta` ("Run the beta step"). Argv `--help`, then `-h`. | Exit 0. stdout has a line with `alpha` then its summary, and a line with `beta` then its summary. stdout has `--json`, `--repo` and `--verbose`. |
| 3 | `<cmd> --help` prints that command's own options | Argv `alpha --help`. | Exit 0. stdout has `--limit` and its description. |
| 3 | `help` exits 0 and lists every command | Argv `help`. | Exit 0. stdout has both command lines. |
| 3 | never runs a handler when help is asked for | Argv `--help`, `-h`, `alpha --help`, `help`. | No handler is called. |
| 3 | the default registry's help lists the version command | `defaultRegistry()`, argv `--help`. | Exit 0. A stdout line starts with `version`. |
| 4 | readVersion gives the package.json version | `readVersion()`. | Equals the `version` field of `package.json`. |
| 4 | `--version` and `-V` print the version and a new line | `defaultRegistry()` and `readVersion()`. Argv `--version`, then `-V`. | Exit 0. stdout is exactly the `package.json` version and `\n`. |
| 4 | `--version` prints the version runCli is given | Empty registry, version `1.2.3-test`, argv `--version`. | Exit 0. stdout is exactly `1.2.3-test\n`. This stops a fixed version string in `runCli`. |
| 5 | `version` prints the version and a new line | Default registry, argv `version`. | Exit 0. stdout is exactly the `package.json` version and `\n`. |
| 5 | `version --json` and `--json version` print one JSON line | Default registry. | Exit 0. stdout ends with `\n` and has no other new line. It parses as JSON with `ok: true` and `data.version` equal to the `package.json` version. |
| 6 | an unknown command fails | Default registry, argv `no-such-command`. | Exit code not 0. stdout empty. stderr not empty. |
| 6 | an unknown option fails | Default registry, argv `version --no-such-option`. | Same. |
| 6 | a handler that throws fails | Command `boom` throws `Error("boom went wrong")`. Argv `boom`. | Same, and stderr has `boom went wrong`. |
| 6 | a handler that rejects fails | Command `later` is async and throws `Error("later went wrong")`. Argv `later`. | Same, and stderr has `later went wrong`. |
| 6 | a handler that returns ok false fails | Command `nope` returns `{ ok: false, text: "nope did not work" }`. Argv `nope`, then `nope --json`. | Same, and stderr has `nope did not work`. With `--json`, stdout is still empty. |

Item 6 checks "not 0", as the item says, not exit code 1. HL-106 owns the exit code table. The unknown option case is a parse error, which spec.md's in-scope list names.

## Proofs (items 8 to 11)

`proofs.sh` prints `item <n>: PASS` or `item <n>: FAIL - <reason>` for each item, then one `tree:` line. It saves each item's full output to `evidence/<n>-<proof>.txt`: `8-command.txt`, `9-command.txt`, `10-run.txt`, `11-command.txt`. For each command it saves stdout and stderr apart, and the exit code. It exits 0 only when all four items pass and the tree line passes. It unsets every token variable, turns off npm audit, fund and update checks, and sets `NO_COLOR=1`. The only network call is `npm ci` (item 11, and item 8 only when `node_modules/.bin/tsc` is missing). Item 10 runs npm with `--offline`.

| Item | Proof | What runs | Expected |
| --- | --- | --- | --- |
| 8 | command | `rm -rf dist`, `npm run build`, then `node dist/cli/main.js --version` and `node dist/cli/main.js -V`. Then a copy of `dist/` in a temp folder, next to a scratch `package.json` with version `7.7.7-hl105-probe` and a link to `node_modules`, runs `--version` and `version`. | Build exits 0. Each command exits 0 and its stdout is byte for byte the `version` field of `package.json` and `\n` (compared with `cmp`). The copy prints `7.7.7-hl105-probe\n` for both, so the version is read from `package.json` at run time, not fixed in the code. The worktree's `package.json` is not touched. |
| 9 | command | `node -p` on `require('./package.json').bin?.hydraloop`, `require('./package.json').dependencies?.commander` and `require('./package-lock.json').packages['node_modules/commander']?.version`. `head -1 dist/cli/main.js`. | The outputs are exactly `dist/cli/main.js`, `~14.0.3`, a `14.0.<n>` version and `#!/usr/bin/env node`. Each mismatch is named in the FAIL reason. |
| 10 | run | `npm install -g --prefix <temp> --offline --install-links=false .`, then `<temp>/bin/hydraloop --version`, `--help` and `version --json`. Before and after, the script notes whether `$(npm prefix -g)/lib/node_modules/hydraloop` exists. | Install exits 0 and `<temp>/bin/hydraloop` is there and runs. `--version` prints exactly the version and `\n`. `--help` exits 0 and has a line that starts with `version`. `version --json` exits 0 and prints one line that parses as JSON with `ok: true` and `data.version` equal to the version. The real global folder is the same before and after. |
| 11 | command | `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, then `cd planning && npm ci && npm run check`. | All exit 0. |

Items 8, 9 and 10 share state: item 8 builds `dist/`, and items 9 and 10 use it. If `dist/cli/main.js` is missing, they fail and say so. `dist/` is ignored by git.

Item 10 links the worktree into the temp prefix, so npm needs no registry. `--install-links=false` makes sure npm links the folder and never packs it or fetches its dependencies, whatever the user's npm config says. The cleanup removes the link in the temp prefix first, then the prefix, so `rm -rf` never follows the link into the worktree. A trap on exit, `INT` and `TERM` removes every temp folder. At the end the script compares `git status --porcelain --untracked-files=all` (without `evidence/`) with the state it found. Any change fails the `tree:` line.

## Before the build

Run on 2026-11-28 in the worktree at commit `bf7e7d9` (spec, plan and the commander dependency; no new `src/cli` files). Node v22.23.5, npm 10.9.9.

`npm test` exited 1:

~~~
 FAIL  test/cli/registry.test.ts [ test/cli/registry.test.ts ]
Error: Cannot find module '../../src/cli/registry.js' imported from .../test/cli/registry.test.ts
 FAIL  test/cli/run.test.ts [ test/cli/run.test.ts ]
Error: Cannot find module '../../src/cli/commands.js' imported from .../test/cli/run.test.ts
 Test Files  2 failed | 1 passed (3)
      Tests  1 passed (1)
~~~

Both new files fail on import, because `src/cli/registry.ts`, `run.ts`, `commands.ts` and `version.ts` do not exist yet. `npm run typecheck` exited 2 with 14 errors: `TS2307 Cannot find module` for each of those imports, and follow-on errors from the missing types.

`bash .hydraloop/specs/HL-105/proofs.sh` exited 1:

~~~
item 8: FAIL - dist/cli/main.js not written
item 9: FAIL - bin.hydraloop is "undefined", want dist/cli/main\.js; dist/cli/main.js not found (item 8 builds it)
item 10: FAIL - dist/cli/main.js not found (item 8 builds it)
item 11: FAIL - npm run typecheck failed; npm test failed
tree: PASS (unchanged apart from evidence/)
~~~

Item 8: the build passes but writes no `dist/cli/main.js`, since `src/cli/main.ts` does not exist. Item 9: `package.json` has no `bin` yet. The commander pin and the lock checks pass, because commander was added in the plan commits. Item 10 cannot run without the bin. Item 11: `npm ci`, `npm run build` and the planning check pass; typecheck and `npm test` fail for the reasons above. The evidence from this run was not committed.

The tests and the script were also run in a throwaway clone with a build that follows plan.md: the `Registry` class, `runCli` with commander 14.0.3, `readVersion`, `defaultRegistry`, `main.ts` with the shebang, and `bin` in `package.json`. `npm test` passed 35 tests, `npm run typecheck` passed, and the script printed PASS for items 8 to 11 and the tree line and exited 0. Then one fault at a time was put in that build:

- `list()` sorted by name; a duplicate name that replaces the first; `repo` dropped from the global options; `ok: false` text written on stdout; `--json` ignored; a thrown message not printed; command summaries left out of help; exit 0 on `ok: false`; the handler given no options. Each one failed one to three tests.
- `readVersion()` that returns a fixed `"0.0.0"`. The tests pass, since `package.json` is at 0.0.0, but item 8 fails: the copy with version `7.7.7-hl105-probe` printed `0.0.0`.
- No shebang in `main.ts`: item 9 names the first line, and item 10 fails because the linked bin cannot run.
- No `bin` in `package.json`: item 9 fails, and item 10 fails with "npm did not link bin/hydraloop".

Each time `/tmp` held no temp folder after the run. The clone is not part of this PR.

## Memory

`npm/install-edgesout-crash.md` (scope `package.json`, `package-lock.json`): not applied. The tests and the script change neither file. Item 10's `npm install -g --prefix` links a folder and does not touch the lockfile.

## Approved test files

Approved by the test spec reviewer in run 20261128-1708-3b97. The build must not change these files. `git hash-object` of each:

| File | Hash |
| --- | --- |
| `test/cli/registry.test.ts` | `b50d5f953c2e5f4d471cf49a0cf7c30b0f8c0a4c` |
| `test/cli/run.test.ts` | `4c79f590f547cb8aafe3626f79c79495c01bbc4d` |
| `.hydraloop/specs/HL-105/proofs.sh` | `eb0d0aee4eb99538918600f1deda66e2f357c7e9` |
