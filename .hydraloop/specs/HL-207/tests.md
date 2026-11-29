# Tests: HL-207

Written by the tester before the code. Every test checks behaviour through the public API: `src/core/env.js`, `src/core/config/index.js` and `src/core/index.js`. No test reads `process.env`, the real home folder or `~/.hydraloop`. Every `runPlace` and `isCloudRun` call passes its own env. Every `loadConfig` call passes `env`, and `userHome` (and `home` where the test needs it) inside a fresh temp folder that is removed in `afterEach`. Every `loadConfig` call passes a `log` callback that collects lines, except the one test of the stderr default. That test spies on `process.stderr.write` and `process.stdout.write` and restores them in a `finally`. `index-no-read.test.ts` wraps the read calls of `node:fs` and `node:fs/promises` with `vi.mock` (each call is recorded, then goes to the real function), so it can see which paths a load reads. So the tests give the same result here (`CLAUDE_CODE_REMOTE=true`), in CI (`GITHUB_ACTIONS=true`) and on Son's machine.

## Files

| File | Tests | What it covers |
| --- | --- | --- |
| `test/core/env.test.ts` | 89 | Items 5 and 6, and the `CLOUD_SIGNALS` part of item 10. |
| `test/core/config/index.test.ts` | 79 | Items 1 to 4 and 7 to 11. Item 1 is the issue's proof. |
| `test/core/config/index-no-read.test.ts` | 7 | Item 2: a cloud run never opens the global file. |

No existing test file or fixture is changed, and no fixture is added. Every file a test needs is written to a temp folder. The mock in `index-no-read.test.ts` lives in that file only, so the other files use the real `node:fs`.

## The temp layout

Each `index.test.ts` test makes `<tmp>/hl-207-XXXX/` with `repo/` (holds `hydraloop.yaml`), `user/` (passed as `userHome`), `user/.hydraloop/` (the default home, where the global file goes) and `other/` (for `HYDRALOOP_HOME` or the `home` option).

- "Base" is the repo file `repo: son/app`, `owner: son`, `id: AP`.
- "Global" is the global file `person.name: Son`, `defaults.daily_limit: 7`, `never: [global rule]`. Each of these fills a gap in base: `person`, `limits.daily` (default 30) and `never`.
- "The cloud line" for a key K is `cloud run (K=true): only hydraloop.yaml is read; the global config is skipped`.
- "Broken" is one of three global files: bad YAML (`person: [`), a bad value (`defaults.daily_limit: -1`), and a folder named `config.yaml`.

## Which test proves which item

| # | File | Describe block | Input | Expected |
| --- | --- | --- | --- | --- |
| 1 | index | "item 1: a cloud run does not use the global value (the issue's proof)" | Base and global in the default home, with `{ CLAUDE_CODE_REMOTE: "true" }`, then `{ GITHUB_ACTIONS: "true" }`; both signals; the same files with `{}`; a signal on the prototype of the env. | Cloud: `config.person` is undefined, `config.limits.daily` is 30 with source `default`, no `never`, no `person` or `never[0]` source, no source is `global`, `global` is null, `run` is `{ cloud: true, reason: <key> }`. Config and sources equal `mergeConfig(null, repo.input)` and the config equals `repo.config`. Both signals log the `CLAUDE_CODE_REMOTE` line. Local, and the prototype env: `person` is `Son`, `limits.daily` is 7, `never` is `[global rule]`, and nothing is logged. |
| 2 | index | "item 2: a cloud run does not read the global file" | Each broken file: in the default home with each signal; at `HYDRALOOP_HOME`; at the `home` option. The same on a local run (`{}`), by the default home, by `home` and by `HYDRALOOP_HOME`. A good global file at the `home` option on a cloud run. Global `extra: 1` and repo `extra_top: 1`, cloud and local. | Cloud: no throw, `global` null, `warnings` `[]`, and `lines` is only the cloud line (the ignored `home` option gets no line). Local: rejects with `ConfigError` (`CONFIG_INVALID`), and `log` is never called. The good file at `home` is not used: no `person`, `limits.daily` 30, no `global` source. Cloud `warnings` is only `hydraloop.yaml: unknown key extra_top; it is kept but not used`; local adds `~/.hydraloop/config.yaml: unknown key extra; ...`. |
| 2 | index-no-read | "item 2: a cloud run never opens the global file" | Base, and a valid global file in the default home and in `other`. Each signal: the default home; `HYDRALOOP_HOME` at `other`; the `home` option at `other`. Then a local run (`{}`) with the default home, with `HYDRALOOP_HOME` and with `home`; and a forced local run. The recorded calls are `readFile`, `open`, `stat`, `lstat`, `access`, `readdir`, `opendir` from `node:fs/promises`, and their sync, callback and `existsSync`, `createReadStream` forms from `node:fs`. | Cloud: `global` null, `<repo>/hydraloop.yaml` is among the read paths, and no read path is in the user folder or in `other`. Local and forced local: `<home>/config.yaml` (or `<other>/config.yaml`) is among the read paths, which proves the wrapper sees the loader's reads. A version that reads the global file on a cloud run and drops the error passes `index.test.ts` but fails 4 tests here. |
| 3 | index | "item 3: a local run merges the global file" | Global and base plus `limits.daily: 5`, with `{}`. Global with two unknown keys and a repo file with two unknown keys. Base with no global file. An empty home folder. | `person` `Son` (source `global`), `never` `[global rule]` (`never[0]` `global`), `limits.daily` 5 (`repo`), `limits.review_rounds` `default`, `run` `{ cloud: false, reason: null }`. `lines` is `[]`, the collector got nothing and a `vi.fn` log is never called. `global` equals `loadGlobalConfig({ env: {}, userHome })` and its path is `<user>/.hydraloop/config.yaml`. Config and sources equal `mergeConfig(global.config, repo.input)`. `warnings` is the two repo lines then the two global lines, equal to `[...repo.warnings, ...global.warnings]`. No global file, or an empty home: `global` null, and config and sources equal `mergeConfig(null, repo.input)`. |
| 4 | index | "item 4: the cloud line" | A `vi.fn` log with each signal; `{ CLAUDE_CODE_REMOTE: " TRUE " }`; `{ CLAUDE_CODE_REMOTE: "no", GITHUB_ACTIONS: "True" }`; no global file; no `log` option (spies on stderr and stdout); a log that throws, on a cloud and on a local run. | `log` called once with the cloud line, and `lines` equals `[line]`. The exact text `cloud run (CLAUDE_CODE_REMOTE=true): only hydraloop.yaml is read; the global config is skipped` (design step 3). The raw value never shows: always `=true`, and the second env names `GITHUB_ACTIONS`. With no `log`: one stderr write, `hydraloop: <line>\n`, no stdout write, and `lines` still holds the line. A throwing log: `loadConfig` rejects with that same error object (`toBe`). On a local run the throwing log is never called and the load succeeds. |
| 5 | env | "item 5: the value rule" | For each of `CLAUDE_CODE_REMOTE`, `GITHUB_ACTIONS` and `HYDRALOOP_LOCAL`: true values `true`, `TRUE`, ` True `, `tRuE`, `  true  `; other values `undefined`, `""`, `"  "`, `false`, `FALSE`, `1`, `0`, `yes`, `on`, `t`, `truee`, `ttrue`, `true1`, `"true"` (with quotes), `true\n1`, `1\ntrue`, `true\nfalse`; unset. `HYDRALOOP_LOCAL` with no signal and with each signal. `CLAUDE_CODE_REMOTE_SESSION_ID=true` alone. Near names (`CLAUDE_CODE_REMOTE_X`, `claude_code_remote`, `GITHUB_ACTION`, `CI`, `hydraloop_local`, ...). Each key on the prototype of `Object.create({ [key]: "true" })`. A prototype `HYDRALOOP_LOCAL` with an own signal. An env with no prototype. | A true signal gives `{ cloud: true, reason: <key> }`; any other value, and unset (tested once, outside the per-signal block), gives `{ cloud: false, reason: null }`. A true `HYDRALOOP_LOCAL` gives `{ cloud: false, reason: "HYDRALOOP_LOCAL" }` with or without a signal; any other value leaves the signal's result. A signal that is not true does not hide the next one (`CLAUDE_CODE_REMOTE: "false"`, `GITHUB_ACTIONS: "true"` gives `GITHUB_ACTIONS`). Near names count for nothing. A prototype key counts for nothing, and a prototype `HYDRALOOP_LOCAL` does not undo an own signal. A null-prototype env works. `isCloudRun` agrees with `runPlace` in every case. |
| 6 | env | "item 6: runPlace" | `{}`; each signal; both, in both key orders; `GITHUB_ACTIONS` alone; `HYDRALOOP_LOCAL=true` alone, with each signal and with both; every pair of values from item 5 for the two signals, with `HYDRALOOP_LOCAL` `true`, `false` and unset (1452 envs); a frozen env. | `{ cloud: false, reason: null }`; `{ cloud: true, reason: <key> }`; `CLAUDE_CODE_REMOTE` for both; `GITHUB_ACTIONS`; `{ cloud: false, reason: "HYDRALOOP_LOCAL" }` each time. The result has only `cloud` and `reason`. `isCloudRun(env)` equals `runPlace(env).cloud` for all 1452 envs. A frozen env does not throw and is unchanged. The reason is the key name, not the raw value. |
| 7 | index | "item 7: HYDRALOOP_LOCAL forces a local run" | Global and base with `{ CLAUDE_CODE_REMOTE: "true", HYDRALOOP_LOCAL: "true" }`; with both signals and `HYDRALOOP_LOCAL: " True "`; a broken global file with `GITHUB_ACTIONS` and `HYDRALOOP_LOCAL`; `HYDRALOOP_LOCAL: "1"`. | `run` `{ cloud: false, reason: "HYDRALOOP_LOCAL" }`, `global.path` is `<user>/.hydraloop/config.yaml`, `person` `Son` (`global`), `limits.daily` 7, `lines` `[]`, `log` never called. The broken file throws `ConfigError` and logs nothing. `"1"` leaves a cloud run: `global` null, the cloud line. |
| 8 | index | "item 8: one env drives both" | Local runs: different global files in the default home and at `HYDRALOOP_HOME`; `HYDRALOOP_HOME` and the `home` option at two folders; the `home` option with `env: {}`; a global unknown key under `userHome`; `person.style: ~/style.md` with `<user>/style.md`; `HYDRALOOP_HOME` at an empty folder with a file in the default home. | `HYDRALOOP_HOME` wins over the default home: `global.home` and `global.path` point there, `person` is `From Env`, and `global` equals `loadGlobalConfig({ env: { HYDRALOOP_HOME }, userHome })`. The `home` option wins over `HYDRALOOP_HOME` (`From Option`). The `home` option alone is read. `userHome` sets the default home and the `~/.hydraloop/config.yaml` label, and `~` in `person.style` (`stylePath`, `style`). An empty `HYDRALOOP_HOME` folder gives `global` null. |
| 9 | index | "item 9: a bad hydraloop.yaml throws on both runs" | No `hydraloop.yaml`, `limits.daily: -1`, and `repo: [`, each on four runs: `CLAUDE_CODE_REMOTE`, `GITHUB_ACTIONS`, local (`{}`), forced local. A good global file is in the default home. Both files bad on a local run. | Rejects with `ConfigError` (`CONFIG_INVALID`). The missing file gives `hydraloop.yaml: not found in <repo>`. The bad value gives the same lines as `loadRepoConfig`. `log` is never called, so no cloud line. With both files bad, the repo error is the one thrown (design step 2 runs before step 4). |
| 10 | index | "item 10: the result" | Global and base, cloud and local; repo `extra_top: 1`; five envs; global `extra: 1` and repo `extra_top: 1` on a local run; a cloud run with a repo warning; two cloud calls; frozen `env` options. | Keys are exactly `config`, `global`, `lines`, `repo`, `run`, `sources`, `warnings`. `repo` equals `loadRepoConfig(dir)` on both runs. `run` equals `runPlace(env)`. `repo.warnings` and `global.warnings` keep their one line each, `warnings` is a different array with both lines, and a push into it reaches neither. The same on a cloud run. Two calls give two `lines` arrays. A frozen `env` does not throw and is unchanged. |
| 10 | env | "item 10: CLOUD_SIGNALS and LOCAL_OVERRIDE" | `CLOUD_SIGNALS`, `LOCAL_OVERRIDE` | `CLOUD_SIGNALS` equals `[{ name: "CLAUDE_CODE_REMOTE", what: "a Claude Code cloud session" }, { name: "GITHUB_ACTIONS", what: "a GitHub Actions job" }]`, each item has only `name` and `what`. The list and each item are frozen; a push, a name write and an item write throw `TypeError`, and the list is unchanged after. Each listed name makes a cloud run. `LOCAL_OVERRIDE` is `HYDRALOOP_LOCAL`. |
| 11 | index | "item 11: core exports" | `import * as core from src/core/index.js`, the `config/index.js` and `env.js` namespaces. | `core` has `loadConfig`, `isCloudRun`, `runPlace`, `CLOUD_SIGNALS`, `LOCAL_OVERRIDE`, each the same value as in its own module. No `formatPath`. The loaders, the merge and `ConfigError` are still there. `config/index.js` exports only `loadConfig` (not a barrel). `env.js` exports only `CLOUD_SIGNALS`, `LOCAL_OVERRIDE`, `isCloudRun`, `runPlace` (the true test stays inside). `Env`, `CloudSignal`, `RunPlace`, `LoadConfigOptions` and `LoadedConfig` import from the index (checked by `npm run typecheck`). |
| 11 | (existing) | Every earlier test file | Unchanged | They must pass as is. Today: `Test Files 19 passed`, `Tests 793 passed` beside the two new files. |
| 12 | command | (no test) | `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check` | The builder runs these after the code. |

## Memory applied

- `config/string-kinds.md`: each env key is tested with an empty value, a value of only spaces, spaces at the ends, other case, two-line values, and other values such as `1`, `yes` and `false` (item 5).
- `config/source-map-empties.md`: on a cloud run no source is `global`, and the source map equals `mergeConfig(null, repo.input).sources` as a whole, so an empty block or list cannot pick up a wrong source (items 1, 2 and 3).

## Fails first

`npx vitest run test/core/env.test.ts test/core/config/index.test.ts test/core/config/index-no-read.test.ts` on the branch before the code (no `src/core/env.ts`, no `src/core/config/index.ts`):

~~~
 FAIL  test/core/env.test.ts [ test/core/env.test.ts ]
Error: Cannot find module '../../src/core/env.js' imported from ./test/core/env.test.ts
 FAIL  test/core/config/index-no-read.test.ts [ test/core/config/index-no-read.test.ts ]
Error: Cannot find module '/src/core/config/index.js' imported from ./test/core/config/index-no-read.test.ts
 FAIL  test/core/config/index.test.ts [ test/core/config/index.test.ts ]
Error: Cannot find module '../../../src/core/config/index.js' imported from ./test/core/config/index.test.ts

 Test Files  3 failed (3)
      Tests  no tests
~~~

All three files fail at import, since `src/core/env.ts` and `src/core/config/index.ts` do not exist. (`index-no-read.test.ts` shows the path as `/src/...` because the mock resolves the import first.)

`npm run typecheck` gives 26 errors, all in the three new files, and all from the missing modules:

- `env.test.ts` and `index.test.ts` (21): `Cannot find module` for `env.js` and `config/index.js` (6), no exported member `CloudSignal`, `Env`, `LoadConfigOptions`, `LoadedConfig`, `RunPlace` in the index (5), no `loadConfig`, `isCloudRun`, `runPlace`, `CLOUD_SIGNALS`, `LOCAL_OVERRIDE` on the core (8), and `Parameter 'signal' implicitly has an 'any' type` (2), which follows from the missing `CLOUD_SIGNALS`.
- `index-no-read.test.ts` (5): `Cannot find module` for `config/index.js` (1), no exported member `Env`, `LoadConfigOptions`, `LoadedConfig` in the index (3), and `Parameter 'line' implicitly has an 'any' type` (1), which follows from the missing `LoadConfigOptions`.

No other file has an error. Once the build adds the two modules and the exports, these go away.

The old tests still pass. The full `npm test`: `Test Files 3 failed | 19 passed (22)`, `Tests 793 passed (793)`.

To check that the tests agree with each other and with the design, I ran them in a copy of the repo outside the worktree, against a throwaway sketch of the design. All 175 pass, the copy typechecks with no error, and its full suite gives `Tests 968 passed`. Broken sketches were caught: no own-key check (5 fail), no trim (11), no case fold (14), `HYDRALOOP_LOCAL` checked after the signals (11), one signal not frozen (1), the global file read on a cloud run (12), the default log on stdout (1), a caught log throw (1), warnings pushed into `repo.warnings` (3), an empty env passed to `loadGlobalConfig` (5), the raw value in the cloud line (1), a line logged on a local run (6) and an extra result key (1). Two cloud runs that look at the global file are caught only by `index-no-read.test.ts`: `loadGlobalConfig` called with its error dropped (4 fail there, 0 in `index.test.ts`), and an `existsSync` peek at `<home>/config.yaml` (4 fail). The sketch is not committed and is not the builder's code.

## Choices where design.md is open

- The design says a value is "trimmed". The tests trim only spaces at the ends (and a newline in the middle stays a two-line value, which is not true). Tabs and a lone end newline are not tested.
- Near key names (`claude_code_remote`, `CLAUDE_CODE_REMOTE_X`, `CI`) are tested as "only the exact key names count".
- `CLOUD_SIGNALS` is pinned with the `what` text from the design, since it is public data.
- The design says `config/index.ts` holds only `loadConfig` and `env.ts` keeps the true test inside. Item 11 checks each module's value exports by name. Types do not show at run time.
- When both files are bad on a local run, the repo error wins, from the step order in the design (step 2 before step 4).
- The stderr test checks the first argument of the one `write` call as a string. It does not check how many arguments the call passes.
- `isCloudRun()` and `loadConfig()` with no env are not called: that would read `process.env`.

## Changed in test spec review round 1

- Added `test/core/config/index-no-read.test.ts` (7 tests). Before, nothing proved that a cloud run never opens the global file: a version that read it and dropped any error passed. The new file records each read path and fails on such a version. It uses no FIFO and cannot hang.
- `env.test.ts`: "unset does not count" ran once per signal but did not use the name. It now runs once, outside the per-signal block (90 tests to 89).

## Approved test files

Approved by a fresh reviewer in test spec review round 1. Its three minor findings: the no-read test is added (`index-no-read.test.ts`), the twice-run "unset" test runs once, and the two exact-export tests stay, since the design says "only these".

| File | git hash-object |
| --- | --- |
| `test/core/env.test.ts` | `f9497df81352a9cdb745b9a7f93a326a48825624` |
| `test/core/config/index.test.ts` | `81ea9f3946d82fb6f6d0ff70299916b677edabf1` |
| `test/core/config/index-no-read.test.ts` | `b35db4394732e44fdf4fa0ce3df8e0138c510dc3` |
