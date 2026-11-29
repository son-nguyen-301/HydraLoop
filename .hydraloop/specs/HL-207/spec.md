# Spec: HL-207

Depth small: self-checked, no stage reviewer (LOOP.md section 8). The design is approved by a fresh reviewer (round 1, five minor findings applied).

## Goal

A cloud run reads only `hydraloop.yaml`. A local run merges the owner's global file in (D-016). `isCloudRun()` tells the two apart from the env, `HYDRALOOP_LOCAL=true` forces a local run, and `loadConfig(dir)` is the one loader that picks the right files and logs one line on a cloud run.

## In scope

- `src/core/env.ts`: `CLOUD_SIGNALS`, `LOCAL_OVERRIDE`, `runPlace`, `isCloudRun`, `Env`, `CloudSignal`, `RunPlace`, as in `design.md` ("The env check").
- `src/core/config/index.ts`: `loadConfig`, `LoadConfigOptions`, `LoadedConfig`, as in `design.md` ("The loader").
- The exports in `src/core/index.ts`.

## Out of scope

- A logger (HL-107). `loadConfig` takes a `log` callback instead.
- `hydraloop config check` and `config show` (HL-203 and later).
- Changing `loadRepoConfig`, `loadGlobalConfig` or `mergeConfig`.
- Any other cloud signal (GitLab CI, other agents).

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | The issue's proof: with `CLAUDE_CODE_REMOTE=true` in the env, a value only the global file sets is not in the merged config (the default or nothing is there), no source is `global`, and `global` is null. The same with `GITHUB_ACTIONS=true`. |
| 2 | test | A cloud run does not read the global file, even if it exists: a broken global file (bad YAML, a bad value, a folder where the file should be) does not throw on a cloud run, a `home` option pointing at it is ignored, and its warnings (an unknown key) are not in `warnings`. On a local run the same broken file throws `ConfigError`. |
| 3 | test | A local run (no signal) with a global file: the global value fills the gap, its source is `global`, a repo value still wins, `global` holds the loaded global file, `warnings` are the repo warnings then the global warnings, and nothing is logged (`lines` is `[]` and the callback is never called). With no global file: `global` is null and the config equals `mergeConfig(null, repo.input).config`. |
| 4 | test | The cloud line: a cloud run calls the `log` callback once with `cloud run (CLAUDE_CODE_REMOTE=true): only hydraloop.yaml is read; the global config is skipped` (or `GITHUB_ACTIONS` as the key), and `lines` in the result holds the same one line. With no `log` option, the line goes to stderr as `hydraloop: <line>\n`, and nothing goes to stdout. A throw from the `log` callback goes up to the caller. |
| 5 | test | The value rule: for each of the three keys, `true`, `TRUE`, ` True ` count as true; unset, `""`, `"  "`, `false`, `1`, `yes`, `truee` and a two-line value do not. `CLAUDE_CODE_REMOTE_SESSION_ID=true` alone is not a cloud run. A key on the prototype of the env object does not count. |
| 6 | test | `runPlace`: no key gives `{ cloud: false, reason: null }`; each signal gives `{ cloud: true, reason: <name> }`; both give `CLAUDE_CODE_REMOTE`; `GITHUB_ACTIONS` alone gives `GITHUB_ACTIONS`; `HYDRALOOP_LOCAL=true` gives `{ cloud: false, reason: "HYDRALOOP_LOCAL" }` with no signal, with one and with both. `isCloudRun(env)` equals `runPlace(env).cloud` in every case. |
| 7 | test | `HYDRALOOP_LOCAL=true` with `CLAUDE_CODE_REMOTE=true`: `loadConfig` reads the global file, the global value is used, and nothing is logged. |
| 8 | test | One env drives both: on a local run, `HYDRALOOP_HOME` in the `env` option picks the global folder; `home` and `userHome` options pass through to `loadGlobalConfig`. |
| 9 | test | Errors: a missing or bad `hydraloop.yaml` throws its `ConfigError` (`CONFIG_INVALID`) on both a cloud and a local run, and nothing is logged. |
| 10 | test | The result: its keys are exactly `config`, `sources`, `warnings`, `run`, `repo`, `global`, `lines`; `repo` is the `loadRepoConfig` result; the `warnings` arrays of `repo` and `global` are not changed (a local run with warnings in both files). `CLOUD_SIGNALS` lists the two signals in order and is deep frozen. |
| 11 | test | `src/core/index.ts` exports `loadConfig`, `isCloudRun`, `runPlace`, `CLOUD_SIGNALS` and `LOCAL_OVERRIDE`, and still does not export `formatPath`. Every earlier test passes as is. |
| 12 | command | `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` pass. `npm run lint` is not added yet (HL-103). |
