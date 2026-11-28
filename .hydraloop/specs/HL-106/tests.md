# Tests: HL-106

Items 1 to 6 are Vitest tests. Items 7 and 8 are command proofs in one shell script, `proofs.sh`.

~~~
npm test
bash .hydraloop/specs/HL-106/proofs.sh
~~~

The tests import only what plan.md's Interfaces section names: `ERROR_CODES`, `ErrorCode`, `EXIT_OK`, `EXIT_CODES`, `exitCodeFor`, `isExpectedStop`, `HydraError` and `toHydraError` from `src/core/errors.js`; `CliIo`, `formatResult`, `printResult`, `formatError` and `printError` from `src/cli/output.js`; `runCli` and `CliIo` from `src/cli/run.js`. They also use what HL-105 made: `Registry` and the `Command` types, `defaultRegistry()` and `readVersion()`. Two tests check the index files re-export the new modules, as the plan says.

The exit code table is written out in the tests, not read from the code under test. Each `runCli` test uses a fake `CliIo` that collects stdout and stderr as strings. No test starts a process or calls a real service.

"One line" means: the text ends with `\n` and has no other `\n`. "No stack trace" means: no line that starts with spaces and `at `, and no `file.js:<n>` or `file.ts:<n>`.

## Tests (items 1 to 6)

### `test/core/errors.test.ts` (item 2)

| Test | Input | Expected |
| --- | --- | --- |
| the 8 codes, in table order | `ERROR_CODES` | Equals `LOCK_HELD`, `NOTHING_READY`, `LIMIT_HIT`, `PAUSED`, `CONFIG_INVALID`, `GITHUB_ERROR`, `INTERNAL`, `USAGE`. |
| `EXIT_CODES` has exactly the 8 codes | `Object.keys(EXIT_CODES)` | The same 8 codes, no more. |
| ok is 0 | `EXIT_OK` | `0`. |
| `<CODE>` maps to `<n>`, one test per row | Each row of the spec table. | `EXIT_CODES[code]`, `exitCodeFor(code)` and `new HydraError(code, "x").exitCode` are the table number. `isExpectedStop(code)` is true for the 4 stops and false for the 4 errors. |
| stops are 10 to 19, errors 20 or more | Every code. | An expected stop is in 10..19. Any other code is 20 or more. |
| no two codes share an exit code | Every code. | 8 different numbers, none 0. |
| every exit code fits a process exit status | Every code. | An integer from 1 to 255. |
| keeps its code and message and is an Error | `new HydraError("LOCK_HELD", "another run holds the lock")` | `instanceof Error` and `HydraError`. `code`, `message` as given. `name` is `"HydraError"`. `exitCode` is 10. |
| keeps a cause | `new HydraError("GITHUB_ERROR", "...", { cause })` | `err.cause` is the cause. |
| can be thrown and caught | `throw new HydraError("PAUSED", ...)` | Caught value is an `Error` with code `PAUSED`. |
| the core index re-exports it | `src/core/index.js` | `HydraError` and `toHydraError` are the same functions. |
| gives back a HydraError as it is | A `HydraError` | The same object (`toBe`). |
| keeps the code of every HydraError | One per code. | Code and message unchanged. |
| a plain Error becomes INTERNAL | `new Error("boom went wrong")` | A `HydraError`, code `INTERNAL`, exit code 22, same message, `cause` is the error. |
| an Error subclass becomes INTERNAL | `new TypeError("x is not a function")` | Code `INTERNAL`, same message. |
| any other value becomes INTERNAL with `String(value)` | `"just a string"`, `42`, `undefined`, `null`, `{ a: 1 }` | Code `INTERNAL`. Message `just a string`, `42`, `undefined`, `null`, `[object Object]`. |

### `test/cli/output.test.ts` (item 1, plus the error line)

Each test calls `printResult(result, { json, io })` with a fake `io`, unless it says otherwise.

| Test | Input | Expected |
| --- | --- | --- |
| an ok result as text | `{ ok: true, text: "3 tasks ready", data: {...} }`, json false | stdout is `3 tasks ready\n`. stderr empty. |
| an ok result as JSON, data kept | Same, json true | stdout is exactly `{"ok":true,"text":"3 tasks ready","data":{"ready":3,"ids":["HL-1","HL-2"]}}\n`. stderr empty. |
| text and JSON print the same result | Same result both ways | The text line is the JSON `text` and `\n`. `ok` and `data` match. |
| no data: left out | `{ ok: true, text: "done" }`, json true | stdout is `{"ok":true,"text":"done"}\n`. The keys are only `ok`, `text`. |
| data set to undefined: left out | `{ ok: true, text: "done", data: undefined }` | Same as above. |
| key order is ok, text, data | `{ data, text, ok }` built in another order | stdout is `{"ok":true,"text":"t","data":{"n":1}}\n`, as spec.md "Formats" writes it. |
| text with new lines | `text: "line one\nline two"` | Text: `line one\nline two\n`. JSON: one line that parses back to the result. |
| a failed result as text | `{ ok: false, text: "nope did not work", data }` | stderr is `nope did not work\n`. stdout empty. |
| a failed result as JSON | Same, json true | stderr is `{"ok":false,"text":"nope did not work","data":{"tried":2}}\n`. stdout empty. |
| a failed result as JSON, no data | `{ ok: false, text: "nope" }` | stderr is `{"ok":false,"text":"nope"}\n`. |
| `formatResult` matches `printResult` | 4 cases: ok and failed, text and JSON | `formatResult` gives the same string `printResult` writes. |
| no `io` writes to the process | `printResult` with no `io`, `process.stdout.write` and `process.stderr.write` spied | The ok result goes to `process.stdout`, the failed one to `process.stderr`. |
| error line, text | `formatError(new HydraError("LOCK_HELD", "another run holds the lock"), { json: false })` | `hydraloop: LOCK_HELD: another run holds the lock\n`. |
| error line, JSON | `GITHUB_ERROR`, `"GitHub said 502"`, json true | `{"ok":false,"text":"GitHub said 502","data":{"code":"GITHUB_ERROR","exitCode":21}}\n`. |
| error line, new lines become spaces | Message `"bad config\nline 3: no repo"` | `hydraloop: CONFIG_INVALID: bad config line 3: no repo\n`. |
| error line, JSON with new lines | Message `"a\nb\nc"`, json true | One line. `ok` false, `data` is `{ code: "INTERNAL", exitCode: 22 }`. |
| `printError` writes to stderr | json false, then true | stdout empty. stderr is the `formatError` line. |
| the cli index re-exports | `src/cli/index.js` | `printResult` and `printError` are the same functions. |

### `test/cli/errors-run.test.ts` (items 3, 4, 5 and 6)

Most tests use a registry with one command, `fail`, whose handler does what the test says. Usage and help tests use `defaultRegistry()` and `readVersion()`.

Item 3 runs once for every row of the spec table: the handler throws `new HydraError(<CODE>, "stopped with <CODE>")`.

| Test | Input | Expected |
| --- | --- | --- |
| `<CODE>`: text | Argv `fail` | Exit code is the table number. stdout empty. stderr is exactly `hydraloop: <CODE>: stopped with <CODE>\n`. |
| `<CODE>`: JSON | Argv `fail --json`, then `--json fail` | Same exit code. stdout empty. stderr is exactly `{"ok":false,"text":"stopped with <CODE>","data":{"code":"<CODE>","exitCode":<n>}}\n`. |
| `<CODE>`: async handler | The handler awaits, then throws. Argv `fail`. | Same exit code and line. |
| a message with new lines, text | `GITHUB_ERROR`, `"GitHub said 502\nretry later"` | Exit 21. stderr is `hydraloop: GITHUB_ERROR: GitHub said 502 retry later\n`. |
| a message with new lines, JSON | Same, `fail --json` | Exit 21. One JSON line with code `GITHUB_ERROR` and exit code 21. |

Item 4:

| Test | Input | Expected |
| --- | --- | --- |
| a non-HydraError throw, text | The handler throws `new Error("boom went wrong")`, `new TypeError(...)`, `"just a string"`, `42` | Exit 22. stdout empty. stderr is exactly `hydraloop: INTERNAL: <message>\n` (`42` for the number). No stack trace. |
| a non-HydraError throw, JSON | Same, `fail --json` | Exit 22. stderr is exactly `{"ok":false,"text":"<message>","data":{"code":"INTERNAL","exitCode":22}}\n`. |
| `ok: false`, text | The handler returns `{ ok: false, text: "nope did not work" }` | Exit 22. stdout empty. stderr is `nope did not work\n`. |
| `ok: false`, JSON | `{ ok: false, text: "nope did not work", data: { tried: 2 } }`, `fail --json` | Exit 22. stdout empty. stderr is `{"ok":false,"text":"nope did not work","data":{"tried":2}}\n`. |
| unknown command | `nosuch` | Exit 23. stdout empty. stderr is exactly `hydraloop: USAGE: unknown command 'nosuch'\n`. |
| unknown option | `version --no-such-option` | Exit 23. stderr is `hydraloop: USAGE: unknown option '--no-such-option'\n`. |
| too many arguments | `version extra` | Exit 23. stderr is `hydraloop: USAGE: too many arguments for 'version'. Expected 0 arguments but got 1.\n`. |
| a misspelt command | `verison` | Exit 23. Commander's two-line message becomes `hydraloop: USAGE: unknown command 'verison' (Did you mean version?)\n`. |
| an option with no value | `version --repo` | Exit 23. stderr is `hydraloop: USAGE: option '--repo <owner/name>' argument missing\n`. |
| a usage error with `--json` | `nosuch --json`, `--json nosuch`, `--json version --no-such-option` | Exit 23. stdout empty. stderr is one JSON line: `ok` false, `data` is `{ code: "USAGE", exitCode: 23 }`, `text` names the bad word. |
| no command | No arguments, then `--json` alone | Exit 23. stdout empty. stderr has `Usage: hydraloop` and a `version` line. |
| help still exits 0 | `--help`, `-h`, `help`, `help version`, `version --help` | Exit 0. stderr empty. stdout has `Usage: hydraloop`. |
| version still exits 0 | `--version`, `-V`, version `4.5.6-test` | Exit 0. stdout is `4.5.6-test\n`. stderr empty. |
| success still exits 0 | The handler returns `{ ok: true, text: "all good" }` | Exit 0. stdout is `all good\n`. stderr empty. |

The commander messages are fixed for commander 14.0.x (D-007 pins it). They were read from this worktree's commander before the tests were written.

Item 5: `runCli` gets a `version` function in place of a string.

| Test | Input | Expected |
| --- | --- | --- |
| a version function that throws | `() => { throw new Error("package.json has no version") }`, argv `--version` | Exit 22. stdout empty. stderr is exactly `hydraloop: INTERNAL: package.json has no version\n`. No stack trace. |
| the same with `--json` | Argv `--json --version` | Exit 22. stderr is exactly `{"ok":false,"text":"package.json has no version","data":{"code":"INTERNAL","exitCode":22}}\n`. |
| a SyntaxError with a new line in it | The function throws a `SyntaxError` like `JSON.parse` gives, with a `\n` in it | Exit 22. One stderr line that starts with `hydraloop: INTERNAL: Unexpected token`. No stack trace. |
| a version function that works | `() => "7.8.9-fn"`, argv `--version` | Exit 0. stdout is `7.8.9-fn\n`. The function was called. |

Item 6: the help is parsed into entries. An entry is a line in an `Options:`, `Commands:`, `Global Options:` or `Arguments:` block, with the term two spaces in and the description after two or more spaces.

| Test | Input | Expected |
| --- | --- | --- |
| the top `--help` | `defaultRegistry()`, argv `--help` | The parser finds every registered command, `help [command]`, `-V, --version`, `-h, --help`, `--json`, `--repo <owner/name>` and `--verbose`. Every description starts with a lower-case letter. This takes in commander's own help and version lines. |
| each command's own `--help` | `<name> --help` for every command in the default registry | Exit 0. The parser finds `-h, --help`. Every description starts lower case. The paragraph after the usage line is the command's summary. |
| the registry | `defaultRegistry().list()` | At least one command. Every summary and every option description starts lower case. |

## Proofs (items 7 and 8)

`proofs.sh` prints `item <n>: PASS` or `item <n>: FAIL - <reason>` for each item, then one `tree:` line. It saves each item's full output to `evidence/7-command.txt` and `evidence/8-command.txt`, with stdout and stderr apart and the exit code. It exits 0 only when both items and the tree line pass. It unsets every token variable, turns off npm audit, fund and update checks, and sets `NO_COLOR=1`. The only network call is `npm ci` (item 8, and item 7 only when `node_modules/.bin/tsc` is missing).

| Item | What runs | Expected |
| --- | --- | --- |
| 7 | `rm -rf dist`, `npm run build`. Then `node dist/cli/main.js version`, `node dist/cli/main.js nosuch` and `node dist/cli/main.js nosuch --json`. Then a copy of `dist/` in a temp folder, next to a scratch `package.json` with the `version` field deleted and a link to `node_modules`, runs `version`, `--version` and `--json version`. | Build exits 0. `version` exits 0 and stdout is byte for byte the `package.json` version and `\n`, with stderr empty. `nosuch` exits 23, stdout empty, stderr one line that starts with `hydraloop: USAGE: `. `nosuch --json` exits 23 with one stderr line that starts with `{"ok":false,`. On the copy, each run exits 22, stdout empty, stderr one line with no stack trace, that starts with `hydraloop: INTERNAL: ` (or `{"ok":false,` with `--json`). The worktree's `package.json` is never touched. |
| 8 | `npm ci`, `npm run lint` if `package.json` has it, `npm run typecheck`, `npm test`, `npm run build`, then `cd planning && npm ci && npm run check`. | All exit 0. With no `lint` script, the evidence says `npm run lint: not added yet` (HL-103 adds it). |

The cleanup removes the copy's `node_modules` link first, then the temp folder, so `rm -rf` never follows the link into the worktree. A trap on exit, `INT` and `TERM` removes the temp folder. At the end the script compares `git status --porcelain --untracked-files=all` (without `evidence/`) with the state it found. Any change fails the `tree:` line.

## Before the build

Run on 2026-11-28 in the worktree at commit `3ad0c28` (spec and plan; no `src/core/errors.ts`, no `src/cli/output.ts`, `runCli` returns 1 for every failure). Node v22.23.5, npm 10.9.9.

`npm test` exited 1:

~~~
 FAIL  test/cli/errors-run.test.ts [ test/cli/errors-run.test.ts ]
Error: Cannot find module '../../src/core/errors.js' imported from .../test/cli/errors-run.test.ts
 FAIL  test/cli/output.test.ts [ test/cli/output.test.ts ]
Error: Cannot find module '../../src/cli/output.js' imported from .../test/cli/output.test.ts
 FAIL  test/core/errors.test.ts [ test/core/errors.test.ts ]
Error: Cannot find module '../../src/core/errors.js' imported from .../test/core/errors.test.ts
 Test Files  3 failed | 3 passed (6)
      Tests  35 passed (35)
~~~

The 3 new files fail on import, so none of their tests run. The 35 HL-105 and sample tests pass.

`npm run typecheck` exited 2 with 14 errors. 7 are `TS2307 Cannot find module` for `src/core/errors.js` and `src/cli/output.js`. The rest follow from the plan not being built yet: `version` is still only a `string` in `RunOptions` (1, TS2322), the two index files do not export the new names yet (4, TS2339), and two follow-on errors from the missing types (TS2353, TS7006).

`bash .hydraloop/specs/HL-106/proofs.sh` exited 1 in about 8 seconds:

~~~
item 7: FAIL - nosuch exited 1, want 23, stderr does not start with "hydraloop: USAGE: "; nosuch --json exited 1, want 23, stderr does not start with "{\"ok\":false,"; version on the copy with no version exited 1, want 22, stderr is not exactly one line (12 new lines); --version on the copy with no version exited 1, want 22, stderr is not exactly one line (12 new lines); --json version on the copy with no version exited 1, want 22, stderr is not exactly one line (12 new lines)
item 8: FAIL - npm run typecheck failed; npm test failed
tree: PASS (unchanged apart from evidence/)
~~~

Item 7: the build and `version` pass. `nosuch` exits 1 with commander's own line. The copy with no version prints a 12-line stack trace and exits 1. Item 8: `npm ci`, the build and the planning check pass; typecheck and `npm test` fail for the reasons above. The evidence from this run was not committed.

The tests and the script were also run in a throwaway copy with a build that follows plan.md. `npm test` passed 153 tests (27 in `errors.test.ts`, 22 in `output.test.ts`, 69 in `errors-run.test.ts`, 35 from before), `npm run typecheck` passed, and the script printed PASS for items 7, 8 and the tree line and exited 0. Then one fault at a time was put in that build. Each one failed tests:

- New lines kept in the text error line (4 tests). The `error: ` prefix kept in usage messages (5). Commander's own error output left on, so stderr has two lines (8). `ok: false` exits 1 (2). A capital command summary (2). JSON keys in the result's own order (1). No command exits 1 (2). `PAUSED` at 14 (5). `--json` ignored for usage errors (4). A thrown string mapped to `GITHUB_ERROR` (9). A failed result printed on stdout (10).
- `main.ts` calling `readVersion()` before `runCli`: the tests pass, since they call `runCli` directly, but item 7 fails: the copy with no version prints a stack trace and exits 1.

The copy is not part of this PR.

## Memory

`cli/bin-proofs.md` (scope `src/cli/`, `package.json`): applied. Item 7 runs the built bin with `node dist/cli/main.js`, which needs no exec bit, so no npm link is needed.

## Approved test files

At small depth the code reviewer checks this test spec (LOOP.md section 8). A change to one of these files needs a reason in the PR.

| File | git hash-object |
| --- | --- |
| `test/core/errors.test.ts` | `168e88b41ee9fc7f1cb8691afc09b79ade2aa2fc` |
| `test/cli/output.test.ts` | `195c1c2c4fb886063e922438c6f3d2fb3f68e313` |
| `test/cli/errors-run.test.ts` | `bb57e40466eb407c6b8edbe42393f10c5cc4ee1a` |
| `.hydraloop/specs/HL-106/proofs.sh` | `8e2108c0e820451d4d431f275bd356faf2c7d3bb` |

## Added in review round 1

The round 1 reviewer found two failures, and the round 2 reviewer one more, that got past the catch in `runCli`. `test/cli/errors-escape.test.ts` is new and was written by the builder, not the tester. It changes none of the approved files above.

| Item | Test | Input | Expected |
| --- | --- | --- | --- |
| 3, 4 | a BigInt or a circular object in data with `--json` | A handler returns `ok: true` with `data` that JSON cannot hold. Argv `odd --json`. | Exit 22. stdout empty. One JSON line on stderr with `ok: false`, `data.code` `INTERNAL`, `data.exitCode` 22. |
| 1 | the same data without `--json` | Argv `odd`. | Exit 0. stdout is the text and a new line. |
| 2 | `toHydraError` on a value with no string form | `Object.create(null)`. | `INTERNAL`, message `unknown error`. |
| 2 | `toHydraError` on an Error whose `message` getter throws (round 2) | A subclass of `Error` with a throwing getter. | `INTERNAL`, message `unknown error`. |
| 4 | `runCli` when a handler throws that Error (round 2) | Argv `bad`. | Exit 22. stderr is exactly `hydraloop: INTERNAL: unknown error\n`. |
| 4 | `runCli` when a handler throws that value | Argv `bare`. | Exit 22. stderr is exactly `hydraloop: INTERNAL: unknown error\n`. |

| File | git hash-object |
| --- | --- |
| `test/cli/errors-escape.test.ts` | `193dd0ed854d8be96ab1617306035621e55fccf9` |
