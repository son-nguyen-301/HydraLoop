# Tests: HL-203 Add the hydraloop config check command

Written by the tester before the build. The tests drive `runCli` with a fake io and `defaultRegistry(deps)`, `configCommands(deps)` or `registerConfigCommands(registry, deps)`. They check stdout, stderr, the exit code and the parsed JSON.

## How the tests are set up

- Each test makes a fresh temp folder (`fs.mkdtemp` under `os.tmpdir()`) with `repo/`, `home/` and `user/` in it, and removes it after.
- `repo/hydraloop.yaml` is a copy of a fixture from `test/fixtures/config/`, or a small text the test writes. The fixtures are never changed.
- The folder comes in through `deps.cwd`. Vitest workers cannot `process.chdir`.
- Every run passes its own env. A local run is `{ HYDRALOOP_LOCAL: 'true', HYDRALOOP_HOME: <temp home> }`. A cloud run is `{ CLAUDE_CODE_REMOTE: 'true', HYDRALOOP_HOME: <temp home> }`, so a read of the global file would find one. `deps.userHome` is the temp `user/` folder. No test reads `process.env`, the real home or `~/.hydraloop`. The sandbox has `CLAUDE_CODE_REMOTE=true`, so this matters.
- "Unknown keys" is the Homereel text plus `sound: loud` inside `notify` and `colour: blue` at the top. Its warnings are `hydraloop.yaml: unknown key notify.sound; ...` then `hydraloop.yaml: unknown key colour; ...`.
- The global file with warnings is `version: 1`, `shoe: 3`, `person: { name: Son, hat: red }`. The bad global file is `defaults: { daily_limit: -1 }` (daily_limit must be 1 or more).
- Expected data comes from `loadConfig(repo, { env, userHome, log: () => {} })` for the same folder and env. Expected error text is the thrown `ConfigError`'s `lines` joined with "; ".
- "Nothing on process.stderr" is a `vi.spyOn(process.stderr, 'write')` that must not be called.

## Which test proves which item

| # | Proof | Test file | Test | Input | Expected |
| --- | --- | --- | --- | --- | --- |
| 1 | command | proved by proofs.sh | | | |
| 2 | command | proved by proofs.sh | | | |
| 3 | test | config-check.test.ts | prints exactly ok for the Homereel file on a local run with no global file | homereel.yaml, local, empty home | exit 0, stdout `ok\n`, stderr empty |
| 3 | test | config-check.test.ts | prints one warning line per warning, in order, for a file with unknown keys | unknown keys, local, empty home | exit 0, stdout `ok`, then `warning: ...notify.sound...`, then `warning: ...colour...`; stderr empty |
| 3 | test | config-check.test.ts | prints the note line on a cloud run, and writes nothing to process.stderr | homereel.yaml, cloud, a global file with unknown keys | exit 0, stdout `ok\nnote: cloud run (CLAUDE_CODE_REMOTE=true): only hydraloop.yaml is read; the global config is skipped\n`, no global warnings, stderr empty, process.stderr not written |
| 3 | test | config-check.test.ts | puts the note before the warnings on a cloud run | unknown keys, cloud | exit 0, stdout `ok`, the note line, then the two repo warning lines |
| 3 | test | config-check.test.ts | puts the global warnings after the repo ones on a local run with a global file | unknown keys, local, a global file with unknown keys | exit 0, stdout `ok`, two repo warnings, then `<home>/config.yaml: unknown key shoe; ...` and `... person.hat; ...` |
| 3 | test | config-check.test.ts | reads the global file from deps.userHome when HYDRALOOP_HOME is not set | homereel.yaml, `{ HYDRALOOP_LOCAL: 'true' }`, global file at `<user>/.hydraloop/config.yaml` | exit 0, stdout `ok\nwarning: ~/.hydraloop/config.yaml: unknown key shoe; it is kept but not used\n` |
| 3 | test | config-check.test.ts | reads the global file from deps.home when it is given | homereel.yaml, `{ HYDRALOOP_LOCAL: 'true' }`, `deps.home` the temp home with a global file | exit 0, stdout `ok` and the global `shoe` warning |
| 4 | test | config-check.test.ts | broken.yaml exits 20 with the error lines joined on one stderr line | broken.yaml, local | exit 20, stdout empty, stderr `hydraloop: CONFIG_INVALID: <lines joined with "; ">\n` |
| 4 | test | config-check.test.ts | broken.yaml gives the same line on a cloud run | broken.yaml, cloud | the same as above |
| 4 | test | config-check.test.ts | `config check --json` and `--json config check` on broken.yaml print the D-009 JSON line on stderr (2 tests) | broken.yaml, local | exit 20, stdout empty, stderr one JSON line `{ ok: false, text: <joined lines>, data: { code: 'CONFIG_INVALID', exitCode: 20 } }` |
| 4 | test | config-check.test.ts | a folder with no hydraloop.yaml exits 20 with the not found line | empty repo folder, local | exit 20, stdout empty, stderr `hydraloop: CONFIG_INVALID: hydraloop.yaml: not found in <repo>\n` |
| 4 | test | config-check.test.ts | a bad global file on a local run exits 20 with its error line | homereel.yaml, local, bad global file | exit 20, stdout empty, stderr the `CONFIG_INVALID` line with the global error lines, naming `<home>/config.yaml` |
| 4 | test | config-check.test.ts | a bad global file on a cloud run is not read, so the check is ok | homereel.yaml, cloud, bad global file | exit 0, stdout `ok` and the note line |
| 5 | test | config-check.test.ts | prints one JSON line with the loadConfig data (4 cases) | homereel.yaml local no global; unknown keys local with global; homereel.yaml local with `global.yaml` fixture; unknown keys cloud with global | exit 0, one JSON line, `ok` true, `text` equal to the plain stdout without its last new line, `data.config`, `data.sources`, `data.warnings` equal to loadConfig's, `data.notes` equal to loadConfig's `lines`, `data.run` equal to loadConfig's `run`, `data.files` `{ repo: <repo>/hydraloop.yaml, global: <home>/config.yaml on a local run with a global file, else null }`; process.stderr not written |
| 5 | test | config-check.test.ts | gives run cloud true with its reason, and the cloud line as a note | homereel.yaml, cloud, `--json` before the command | `run` `{ cloud: true, reason: 'CLAUDE_CODE_REMOTE' }`, `notes` the cloud line, `files.global` null, `text` `ok\nnote: ...` |
| 5 | test | config-check.test.ts | gives run cloud false with reason HYDRALOOP_LOCAL, and no notes, on a local run | homereel.yaml, local | `run` `{ cloud: false, reason: 'HYDRALOOP_LOCAL' }`, `notes` and `warnings` empty, `text` `ok` |
| 5 | test | config-check.test.ts | shows a global value in config and marks its source global | repo file without limits, global `defaults.daily_limit: 7` | `config.limits.daily` 7, `sources` has a `global` value, both equal to loadConfig's |
| 6 | test | config-show.test.ts | prints YAML that parses back to the merged config, for the Homereel file | homereel.yaml, local | exit 0, stderr empty, no `#` line, stdout parses to loadConfig's `config`, `repo` is `son-nguyen-301/homereel` |
| 6 | test | config-show.test.ts | prints the warnings as # warning: lines, repo first, then the global ones | unknown keys, local, a global file with unknown keys | stdout starts with one `# warning: <line>` per warning in loadConfig's order, then YAML with no `#` line that parses to the merged config |
| 6 | test | config-show.test.ts | prints the cloud note as a # note: line, and writes nothing to process.stderr | unknown keys, cloud, a global file | stdout starts `# note: <cloud line>`, then the two repo `# warning:` lines, then the YAML; process.stderr not written |
| 6 | test | config-show.test.ts | shows a value from the global file in the YAML | repo file without limits, global `daily_limit: 7` | the YAML parses to the merged config with `limits.daily` 7 |
| 6 | test | config-show.test.ts | gives the same data as config check --json (3 cases) | homereel.yaml local; unknown keys local with global; unknown keys cloud | `config show --json` exit 0, `ok` true, `text` equal to the plain `config show` stdout without its last new line, `data` equal to `config check --json`'s `data` |
| 6 | test | config-show.test.ts | broken.yaml exits 20 with the same stderr line as config check | broken.yaml, local | exit 20, stdout empty, stderr the joined `CONFIG_INVALID` line, the same as `config check` |
| 6 | test | config-show.test.ts | broken.yaml with --json prints the D-009 JSON line on stderr | broken.yaml, local | exit 20, stdout empty, the D-009 JSON line |
| 6 | test | config-show.test.ts | a folder with no hydraloop.yaml exits 20 with the not found line | empty repo folder | exit 20, the `not found` line |
| 6 | test | config-show.test.ts | a bad global file on a local run exits 20 with the same line as config check | homereel.yaml, bad global file | exit 20, the same stderr line as `config check` |
| 7 | test | groups.test.ts | config alone exits 23 with empty stdout and a help on stderr that lists check and show | `config`, default registry | exit 23, stdout empty, stderr lists `check` and `show` |
| 7 | test | groups.test.ts | config junk exits 23 with one hydraloop: USAGE: line | `config junk` | exit 23, stdout empty, stderr one `hydraloop: USAGE: ...` line |
| 7 | test | groups.test.ts | config --help exits 0 and lists check and show with their summaries | `config --help` | exit 0, stdout has `check ... check hydraloop.yaml and the global config` and `show ... print the merged config` |
| 7 | test | groups.test.ts | --help lists config with its summary, and version too | `--help` | exit 0, stdout has `config ... check and print the config` and `version` |
| 7 | test | groups.test.ts | version still works | `version` | exit 0, stdout the package.json version |
| 7 | test | groups.test.ts | config check runs from the default registry | homereel.yaml, local | exit 0, stdout `ok\n` |
| 7 | test | groups.test.ts | configCommands gives config check and config show | `configCommands(deps)` | names `['config check', 'config show']` |
| 7 | test | groups.test.ts | registerConfigCommands adds the group with its summary and both commands | a new `Registry` | `--help` shows the group summary, `config --help` the two summaries, `config check` prints `ok` |
| 7 | test | groups.test.ts | runs only the named command of a group, with its options and the global ones | fake `team list` and `team add`; `--repo a/b team list --limit 3 --json` | exit 0, only `team list` runs once, `limit` 3, `json` true, `repo` a/b |
| 7 | test | groups.test.ts | runs the other command of the same group on its own name | `team add` | only `team add` runs |
| 7 | test | groups.test.ts | an unknown command in a group runs no handler and exits 23 | `team junk` | exit 23, one `hydraloop: USAGE:` line, no handler ran |
| 7 | test | groups.test.ts | a group alone runs no handler, exits 23 and prints its help on stderr | `team` | exit 23, stdout empty, stderr lists `list` with its summary |
| 7 | test | groups.test.ts | a group set with Registry.group shows its summary in the help | `group('team', 'work with the team')`, `--help` | stdout has `team ... work with the team` |
| 7 | test | groups.test.ts | a one-word command and a group live side by side | `solo` and `team list` | each runs on its own name |
| 7 | test | groups.test.ts | throws on a name with an empty word (3 tests) | `' config'`, `'config '`, `'config  check'` | `register` throws, the registry stays empty |
| 7 | test | groups.test.ts | throws on a group name after a one-word command of that name | `config`, then `config check` | the second `register` throws; only `config` is kept |
| 7 | test | groups.test.ts | throws on a one-word command after a group of that name | `config check`, then `config` | the second `register` throws; only `config check` is kept |
| 7 | test | groups.test.ts | still throws on the same two-word name twice | `config check` twice | the second `register` throws |
| 8 | run | proved by proofs.sh | | | |
| 9 | command | proved by proofs.sh | | | |
| 10 | command | proved by proofs.sh | | | |

Counts: config-check.test.ts 21 tests, config-show.test.ts 11, groups.test.ts 20. 52 in all.

## Fails before the build

Run on the code at commit cefdd08 (before the build):

~~~
npx vitest run test/cli/config-check.test.ts test/cli/config-show.test.ts test/cli/groups.test.ts
Test Files  3 failed (3)
     Tests  32 failed (32)
~~~

- `config-check.test.ts`: 21 of 21 fail. `config` is not a command yet, so each run exits 23 (USAGE) where the test wants 0 or 20.
- `config-show.test.ts`: 11 of 11 fail, the same way.
- `groups.test.ts`: the file does not load: `Cannot find module '../../src/cli/commands/config.js'`. Its 20 tests do not run.

`npm test`: 3 files failed, 36 passed; 32 tests failed, 2345 passed. The 32 failures are all in the new files. Every older test passes.

`npx eslint` on the three files: 8 errors, all in `groups.test.ts`, all `no-unsafe-*` from the missing module and the missing `Registry.group`. `npx tsc -p tsconfig.test.json`: errors only for the missing module, `defaultRegistry` taking no argument yet, and the missing `group`. These go away with the build.

The tester also checked the tests against a throwaway build in a scratch copy, not in this worktree: all 52 passed, and lint and typecheck on the three files were clean.

## Approved test files

Recorded by run 20261129-1532-afcd at tests-approved (small depth: the code reviewer checks the test spec in review, LOOP.md section 8).

| File | git hash-object |
| --- | --- |
| `test/cli/config-check.test.ts` | `ca18b5f41d7a8034abff9d3c2035f57735bde28a` |
| `test/cli/config-show.test.ts` | `a0d94d97ac796aba6edcdb2de43b91f6b3a82fe5` |
| `test/cli/groups.test.ts` | `39a76a072453044aa66f0d64681afacd0fe0bc10` |
