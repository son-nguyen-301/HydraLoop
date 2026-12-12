# HL-2001 tests

Two new files: `test/cli/version-source.test.ts` (item 1) and `test/cli/registry-reserved.test.ts` (items 2 and 3). They test through the public API only: `runCli` with a fake io, and `Registry.register`, `group`, `get`, `list` and `groupSummary`. Both typecheck on today's code. No test builds a `CommandContext` by hand.

## Which test proves which item

| # | File | Test | Input | Expected |
| --- | --- | --- | --- | --- |
| 1 | version-source | given a string / a function: version prints it and a new line | `runCli(['version'])`, default registry, version `'1.2.3-x'` or `() => '1.2.3-x'` | exit 0, stderr empty, stdout `1.2.3-x\n` |
| 1 | version-source | given a string / a function: version prints the same as --version | `['version']` and `['--version']` | both print `1.2.3-x\n` |
| 1 | version-source | given a string / a function: `version --json` and `--json version` give it as data.version | `['version', '--json']`, `['--json', 'version']` | one JSON line: `ok` true, `text` `1.2.3-x`, `data` `{ version: '1.2.3-x' }` |
| 1 | version-source | the version command alone in a registry prints it too | `new Registry().register(versionCommand)`, `['version']` | stdout `1.2.3-x\n` |
| 1 | version-source | two runs with two versions print each its own | one registry, versions `1.0.0-a` then `2.0.0-b` | `1.0.0-a\n`, then `2.0.0-b\n` |
| 1 | version-source | any handler gets the version runCli resolved | a `probe` command, version `() => '1.2.3-x'` | the handler sees `ctx.version` `1.2.3-x` (spec in-scope point 1) |
| 2 | registry-reserved | register of "help", "help me", "config help" throws and names help | `register` of each name | throws `command name is reserved: help` |
| 2 | registry-reserved | "help", "help me", "config help" is not added after the throw | a registry with `alpha`, then the reserved name | `get(name)` is undefined, `list()` is `['alpha']` |
| 2 | registry-reserved | group("help", ...) throws and names help | `group('help', 'help things')` | throws `command name is reserved: help`; `groupSummary('help')` is undefined |
| 2 | registry-reserved | a reserved name gives the reserved message when a group of that name exists | `config check` registered, then `config help` | throws `command name is reserved: help` (spec in-scope point 8) |
| 2 | registry-reserved | register of "helper", "helpme", "config helper", "helper me" is fine | `register` of each | no throw; `get(name)` gives the command |
| 2 | registry-reserved | group("helper", ...) is fine | `group('helper', 'helper things')` | no throw; the summary is set |
| 3 | registry-reserved | an option "<flags>" throws and names <flag> | command `greet` with one option: `--json`, `--repo <x>`, `--verbose`, `--version`, `--help`, `-V`, `-h`, `-j, --json`, `-j\|--json`, `--no-json`, `--no-verbose` | throws `option is reserved: <flag> (command greet)`; the flag as written: `--json` for `-j, --json` and `-j\|--json`, `--repo` for `--repo <x>`, `--no-json` for `--no-json` |
| 3 | registry-reserved | a command with "<flags>" is not added after the throw | the same eleven flags, after `alpha` | `get('greet')` is undefined, `list()` is `['alpha']` |
| 3 | registry-reserved | the message names the full command name of a two-word command | `config check` with `--json` | throws `option is reserved: --json (command config check)` |
| 3 | registry-reserved | a reserved flag after a fine option still throws | `--limit <n>`, then `--repo <owner/name>` | throws `option is reserved: --repo (command greet)`; not added |
| 3 | registry-reserved | an option "<flags>" is fine | `--json-out`, `--repository <x>`, `-v`, `--JSON`, `--branch <name>` | no throw; `get('greet')` gives the command (`-v` and `--JSON`: flags match with case, spec in-scope point 9) |
| 3 | registry-reserved | a command named help with the option --json gives the name message | command `help` with option `--json` | throws `command name is reserved: help`; not added (spec in-scope point 8: name check before option check) |
| 3 | registry-reserved | an argument part like <json> or [help] is not a flag | `--format <json>`, `--topic [help]` | no throw; added |
| 4 | command | not a new test | `npm test` | every old test passes, the default registry still builds |
| 5 | command | not a test | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check` | all pass |
| 6 | run | not a test | `npm run build`, then `node dist/cli/main.js version` and `node dist/cli/main.js --version` | the same line, the `package.json` version |
| 7 | command | not a test | `git diff --name-only origin/main...HEAD` | only the files the spec lists |

Items 4 to 7 are proved by command or run, not by these tests.

## Failure run on today's code

Command:

~~~
npx vitest run test/cli/version-source.test.ts test/cli/registry-reserved.test.ts
~~~

Result: 2 files failed, 44 tests failed, 11 passed (55).

- `version-source.test.ts`: 11 failed, 0 passed (11). Every test fails: today `version` prints the `package.json` version (`0.0.0`), and the handler gets no `version`.
- `registry-reserved.test.ts`: 33 failed, 11 passed (44).

Failing tests in `registry-reserved.test.ts` (33): every reserved case. That is `register of "help"`, `"help me"` and `"config help"` throws and names help (3); each of the three is not added after the throw (3); `group("help", ...)` throws and names help (1); a reserved name gives the reserved message when a group of that name exists (1); an option throws and names its flag, for each of the eleven flags (11); a command with each of the eleven flags is not added after the throw (11); the message names the full command name of a two-word command (1); a reserved flag after a fine option still throws (1); a command named help with the option --json gives the name message (1).

Passing tests in `registry-reserved.test.ts` (11): the fine side of each edge. `helper`, `helpme`, `config helper`, `helper me` (4); `group("helper", ...)` (1); options `--json-out`, `--repository <x>`, `-v`, `--JSON`, `--branch <name>` (5); argument parts `<json>` and `[help]` (1). They pass today, as expected, and must keep passing.

## Approved test files

Approved by the test spec reviewer, round 1, at commit 418f7a4.

| File | git hash-object |
| --- | --- |
| `test/cli/version-source.test.ts` | `a3417aa9dc04556d22c721ddf5bb1c7feeb86c81` |
| `test/cli/registry-reserved.test.ts` | `69e69867e326741f7b0df72c15d1bd3384916d6d` |
