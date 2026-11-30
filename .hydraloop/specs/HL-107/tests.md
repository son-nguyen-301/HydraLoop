# Tests: HL-107

Written by the tester for run 20261130-1011-4943. The tests cover the "test" acceptance items 1 to 7 in `spec.md`. The rules come from `design.md`. No test calls GitHub, npm or a model.

379 tests in 5 files:

| File | Tests |
| --- | --- |
| `test/core/run-id.test.ts` | 122 |
| `test/core/log.test.ts` | 62 |
| `test/core/markers/run-rule.test.ts` | 175 |
| `test/cli/log.test.ts` | 14 |
| `test/core/log-exports.test.ts` | 6 |

## Items

| Item | Test file | Test names | Inputs | Expected |
| --- | --- | --- | --- | --- |
| 1 | `test/core/run-id.test.ts` | `item 1: the format` > "a fixed clock and fixed bytes give the exact ID", "zero padded", "lower-case hex", "all ones", "all zeros", "year 1000", "year 9999" | `now` gives a fixed UTC `Date`, `randomBytes` gives fixed bytes | `20261130-0941-359f`, `20260102-0304-000a`, `20261231-2359-abcd`, `20260615-1200-ffff`, `20260615-0000-0000`, `10000101-0000-0102`, `99991231-2359-1020` |
| 1 | same | "the date and the time are UTC", "the ID is UTC when the local time zone is %s" | `2026-11-30T23:30:00-05:00`; `2026-11-30T23:30:00Z` with `process.env.TZ` set to New York, Kolkata, Kiritimati (restored after) | `20261201-0430-0102`; `20261130-2330-0102` in every zone |
| 1 | same | "takes the first 2 bytes when the source gives more", "a Buffer counts as bytes", "reads the clock once and asks for 2 random bytes" | 4 bytes; a `Buffer`; counting fakes | `...-1234`; `...-359f`; clock called once, `randomBytes` called once with `2` |
| 1 | same | "the real clock and random source give an ID of the format that passes isRunId", "the real random source gives different IDs", "a fixed clock with the real random source, and the reverse, both work" | no options; only `now`; only `randomBytes` | matches `^\d{8}-\d{4}-[0-9a-f]{4}$`, `isRunId` true, date part is the UTC minute of the call; 20 calls give more than one ID |
| 1 | same | "a clock that gives %s throws TypeError(run ID clock gave no valid date)" | invalid `Date`, a string, a number, `null`, `undefined`, `{}`, a Date-like object, years 999, 10000, 0, -1, 99 | `TypeError`, message `run ID clock gave no valid date` |
| 1 | same | "a random source that gives %s throws TypeError(run ID random source gave too few bytes)" | 0 bytes, 1 byte, a plain array, a string, `null`, `undefined`, `ArrayBuffer`, `Uint16Array`, `Int8Array`, `Uint8ClampedArray` | `TypeError`, message `run ID random source gave too few bytes` |
| 2 | `test/core/run-id.test.ts` | `item 2: the env override` > "RUN_ID_ENV is HYDRALOOP_RUN_ID", "%s is returned as is", "%j is returned trimmed" | `20261130-ab12`, `20261130-0941-359f`, `a`, 64 characters, `MixedCase.Run`, `legacy2`, `legacy-1`; values with spaces, tabs, CR LF, NBSP at the ends | the value; the value trimmed with JS `trim` |
| 2 | same | "%s gives a new ID", "a value that is %s is not a string and gives a new ID", "an inherited key %j does not count and gives a new ID", "an env with no prototype works", "a new ID with no options has the format" | no key, `undefined`, empty, blank, only line breaks, other keys, a lower-case key; a number, `true`, `null`, objects, an array, a `String` object; a key only on the prototype (good, `legacy`, `a b`, empty) | the new ID from the given options (`20261130-0941-359f`), never a throw |
| 2 | same | "%s throws CONFIG_INVALID with the fixed message", "the message never holds the value" | two lines (LF, CR LF), 65 characters (also after the trim), a space or tab inside, a leading `.`, `-`, `_`, `<`, `<!-- x -->`, `-->`, `=`, `"`, `/`, `:`, a non-ASCII letter first or inside, full-width digits, NUL, `legacy` in four cases, `legacy` with spaces or a line break; long and token-like values | `HydraError`, code `CONFIG_INVALID`, exit 20, message exactly `HYDRALOOP_RUN_ID is not a valid run ID: use 1 to 64 of A-Z a-z 0-9 . _ -, starting with a letter or digit, and not "legacy"` |
| 2 | same | "reads the env and does not change it", `with no env given` > "reads process.env", "a given env wins over process.env" | a frozen env; `process.env.HYDRALOOP_RUN_ID` set and restored | env unchanged; no env reads `process.env`; a given env ignores `process.env` |
| 3 | `test/core/run-id.test.ts` | `item 3: one ID per process` > all 10 tests | `vi.resetModules()` and a fresh `import()` per test; `process.env.HYDRALOOP_RUN_ID` set, changed, deleted, restored | unset: one new ID of the format on every call; set first: that value, trimmed; later env changes do not change it; `process.env` never written; a first call that throws (`legacy`, two lines) throws `CONFIG_INVALID` and keeps nothing, and a later call with a good or unset env works and then stays; a fresh module reads the env again |
| 4 | `test/core/log.test.ts` | `item 4: the line` > "a %s line is ...", "%s: %j becomes %j", "the empty or blank message %j gives ...", "every line holds exactly one line end, at the end", "the logger writes the same line as formatLogLine" | each level; LF, CR, CR LF, runs, spaces and tabs around breaks, breaks and spaces at the ends, two spaces with no break; `''`, spaces, tab, line breaks | `hydraloop: <level>: <message>\n`; each break run with its spaces is one space, then trim; inner spaces with no break stay; blank gives `hydraloop: <level>:\n` |
| 4 | same | "a non-string message, %s, is written as String(value)", "a message whose String throws, %s, is \"unknown message\"" | through the logger: number, 0, bigint, `true`, `null`, `undefined`, symbol, `{}`, array, `Error`, `String` object, a two-line or blank `toString`; a throwing `toString`, a null-prototype object, a `toString` that gives an object | `String(value)`, folded; `hydraloop: <level>: unknown message\n` and no throw |
| 4 | same | `item 4: the levels` > "LOG_LEVELS lists the four levels ...", "with %s, debug writes nothing and the rest write", "with verbose true, every level writes", "calls write once per line, at the call, with only the line", "a throw from write goes up from %s", "a throw from write goes up from debug with verbose ..." | `verbose` missing, `false`, `undefined`, `'true'`, `1`, `{}`, `true`; a recording `write`; a throwing `write` | `LOG_LEVELS` is `['debug','info','warn','error']` and frozen; `log.verbose` is true only for `true`; debug writes only then; one `write(text)` call per line; the thrown error is the one `write` threw; debug with no verbose never calls `write` |
| 4 | same | `item 4: the default write` > 4 tests | `vi.spyOn(process.stderr, 'write')` and `process.stdout.write`, made after `createLogger` | lines go to `process.stderr.write` at the call; `process.stdout.write` is never called; a given `write` replaces stderr; a throw from `process.stderr.write` goes up |
| 4 | same | `item 4: the logger object` > 5 tests | | the logger is frozen (setting `info`, `verbose` or a new key throws `TypeError`); it has `verbose` and the four functions; destructured or passed-on functions and `.call` with another `this` work; two loggers share nothing |
| 5 | `test/core/markers/run-rule.test.ts` | `item 5: isRunId` > "is exported as a function", "%s is a run", "%s is not a run", "narrows unknown to string" | 14 good texts (`a`, `20261130-0941-359f`, `20261130-ab12`, `legacy`, 64 characters ...); 26 bad texts (empty, 65 characters, leading `.` `-` `_`, spaces, line breaks, tab, non-ASCII, `/ : = " + @ <`, `-->`, NUL); 12 non-strings | true for the good texts; false for the bad texts and every non-string; the guard narrows `unknown` to `string` |
| 5 | same | `item 5: writeMarker and parseMarkers keep the same rule` > "writeMarker takes run %s only when isRunId does", "parseMarkers keeps a hydraloop marker with run %s only when isRunId does", "an old marker with run %s keeps it only when isRunId does", "every generated-style run ID passes all three" | every good and bad text, written with `encodeMarkerValue` | `writeMarker('claim', ...)` works when `isRunId` is true, else throws `TypeError('claim marker field run is not valid')`; `parseMarkers` keeps the `hydraloop:` marker only when true; an `hk-loop:` marker keeps the run when true, else gets `legacy` |
| 6 | `test/cli/log.test.ts` | `item 6: ctx.log` > 11 tests | a new `Registry` with test commands whose handlers call `ctx.log`; `runCli` with a fake `CliIo`; `talk`, `talk --verbose`, `--verbose talk`, `--json` and `--json --verbose` in both orders, `say hello` (a group), a handler that does not log | `ctx.log` has the four functions and `verbose` matches `--verbose`; stderr holds `hydraloop: info: info line\n`, plus the debug line first only with `--verbose`; stdout holds only the result, and with `--json` only the one JSON line; warn and error lines show and exit stays 0 |
| 6 | same | `item 6: a ctx.log write that throws` > "ends in one error line and exit 22", "with --json, ends in one JSON error line on stderr and exit 22", "a debug line with no --verbose never writes, so the run works" | a fake stderr that throws `Error('stderr is broken')` only for text that starts `hydraloop: <level>:` | exit 22, stdout empty, stderr exactly `hydraloop: INTERNAL: stderr is broken\n` (or the JSON error line with `code: INTERNAL`, `exitCode: 22`), the handler stops at the log call; a debug-only handler with no `--verbose` exits 0 |
| 7 | `test/core/log-exports.test.ts` | `item 7: core exports` > 6 tests | `import * as` from `src/core/index.ts`, `log.ts`, `run-id.ts`, `markers/index.ts` | the same `createLogger`, `formatLogLine`, `LOG_LEVELS`, `newRunId`, `resolveRunId`, `runId`, `RUN_ID_ENV` and `isRunId` (by `toBe`); they work through the barrel; older exports are still there |

## Fails before build

Run on the branch as it is, after commit `ea279eb` (`npx vitest run` on the 5 files):

~~~
 Test Files  5 failed (5)
      Tests  188 failed | 1 passed (189)
~~~

- `test/core/run-id.test.ts`: the file fails to load. `Error: Cannot find module '../../src/core/run-id.js'`. No `run-id.ts` yet.
- `test/core/log.test.ts`: the file fails to load. `Error: Cannot find module '../../src/core/log.js'`. No `log.ts` yet.
- `test/core/log-exports.test.ts`: the file fails to load. `Error: Cannot find module '../../src/core/log.js'`.
- `test/core/markers/run-rule.test.ts`: 175 of 175 fail with `TypeError: isRunId is not a function`. `markers/index.ts` does not export it yet.
- `test/cli/log.test.ts`: 13 of 14 fail. Handlers get no `ctx.log` (`TypeError: Cannot read properties of undefined (reading 'debug')`), so each run exits 22. The one that passes, "a handler that does not log writes nothing on stderr", is a guard against new output.

The 189 count is only the tests in files that load. All 5 files hold 379 tests.

`npm run typecheck` and `npm run lint` fail now on these files only because the modules, `isRunId` and `CommandContext.log` do not exist yet (TS2307, TS2305, TS2339 and the `no-unsafe-*` rules that follow from them). No rule is turned off in the tests.

The tester checked the tests on a copy of the branch in the scratchpad, with a short build that follows `design.md`: all 379 pass, and `tsc -p tsconfig.test.json` and `eslint .` are clean. That build is not committed. Changing it to bind `process.stderr.write` at `createLogger`, to compare `legacy` with case, to use upper-case hex, to keep a failed first `runId` call, to drop `verbose` in `runCli`, to read an inherited key, to swallow a `write` throw, or to use local time each makes tests fail.

## Notes for the builder

Nothing in the spec or design contradicts. These are the readings the tests take where the text leaves room.

1. A non-string message is tested only through the logger functions (`log.info(42)`), not through `formatLogLine` with a non-string. `formatLogLine` gets strings only.
2. `isRunId('legacy')` is true. It is the marker rule as is (`RUN`), and the marker rule takes `legacy`. Only `resolveRunId` turns `legacy` down, by a case-blind compare of the whole trimmed value. `legacy2` and `legacy-1` pass the override.
3. The trim is JS `trim`, so a no-break space at the ends goes too (`' run-1 '` gives `run-1`).
4. "Not a valid Date" means `instanceof Date` with a finite time (plan step 3). A Date-like plain object throws. A `Buffer` passes as bytes (it is a `Uint8Array`); `Int8Array`, `Uint8ClampedArray` and `Uint16Array` do not.
5. The unset cases pass `options` to `resolveRunId` and expect the ID those options give, so `resolveRunId` must pass `options` to `newRunId`.
6. The time zone test sets `process.env.TZ` during the test. Use the `getUTC*` methods, never the local ones.
7. The default `write` tests make the spies after `createLogger`, so the default must look up `process.stderr.write` at each call (design rule 4).
8. `debug` with no verbose must not call `write` at all. A throwing `write` then does not throw.
9. The `runId` tests load a fresh module, so its `HydraError` is a fresh class. They check `name`, `code` and `message`, not `instanceof`.
10. In `test/cli/log.test.ts` the fake stderr throws for text that starts with `hydraloop: debug:`, `info:`, `warn:` or `error:`. The error line `hydraloop: INTERNAL: ...` is upper case, so it still prints.

## Approved test files

Approved by a fresh test spec reviewer in round 1 (run 20261130-1011-4943). One optional nit, not applied: the cross-checks in `run-rule.test.ts` lines 113 to 142 call `isRunId` to work out what to expect; the separate GOOD and BAD tests already pin the rule.

| File | git hash-object |
| --- | --- |
| `test/core/run-id.test.ts` | `53efbf9e422db342d82faf0141feed0dc8be667b` |
| `test/core/log.test.ts` | `5bab0cfc66a94895614b85573a876b2c17196f0d` |
| `test/core/markers/run-rule.test.ts` | `083b6e1b1a65d8a6c61fd4dbe5cde507a49b8842` |
| `test/cli/log.test.ts` | `67b846c52fce1af6634dbd703e6fe6e55481430f` |
| `test/core/log-exports.test.ts` | `29a38bd1b02930b5d46600d409c0157973a75fdd` |

## Added after review round 1

`test/core/log-safe.test.ts` (item 12) was written by the builder after review round 1, for the two `log.ts` findings. It is not an approved test file; the round 2 reviewers check it. The five approved files above are unchanged.

| Item | Test file | Test names | Inputs | Expected |
| --- | --- | --- | --- | --- |
| 12 | `test/core/log-safe.test.ts` | line break folds, control character becomes a space, tab stays, only control characters, faked error line, linear time, logger writes the safe line | VT, FF, U+0085, U+2028, U+2029; ESC, NUL, BEL, DEL, U+009B; `a` + 200,000 spaces + `b` | one space per run of breaks; a space per control character; no control character left in the line; under 1 s |
