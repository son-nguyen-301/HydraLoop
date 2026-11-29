# Investigation: HL-207

Run 20261129-0611-c239. Issue #28, story #25 (2.2), epic #19 (E2), Sprint 1.

## What exists today

- `src/core/config/load-repo.ts` (HL-202, HL-206): `loadRepoConfig(dir)` reads `<dir>/hydraloop.yaml` and returns `{ config, input, warnings, path }`. `input` is the file as written, before the defaults. A missing or bad file throws `ConfigError` (`CONFIG_INVALID`).
- `src/core/config/load-global.ts` (HL-205): `loadGlobalConfig({ home, env, userHome })` reads `<home>/config.yaml`, where home is `HYDRALOOP_HOME` or `~/.hydraloop` (D-015). It gives null when the file is missing, and `{ config, warnings, path, home, style, stylePath }` when it is there. It reads the env only through `options.env` (default `process.env`).
- `src/core/config/merge.ts` (HL-206): `mergeConfig(global, repoInput)` returns `{ config, sources }`. With `global` null it gives the repo config with the defaults, and every source is `repo` or `default` (HL-206 design, "Global null").
- `.hydraloop/specs/HL-206/design.md` line 61: "HL-207's `loadConfig` will call `parseRepoConfig`, then `mergeConfig(global, loaded.input)` on a local run and `mergeConfig(null, loaded.input)` on a cloud run."
- `src/core/index.ts` re-exports the config modules one by one. There is no `src/core/config/index.ts` and no `src/core/env.ts` yet.
- No logger. HL-107 (`src/core/log.ts`, writes to stderr) is open, P2. The core writes nothing to stdout or stderr today; the CLI prints (`src/cli/run.ts`).

## What the issue asks

1. `src/core/env.ts` with `isCloudRun()` and the list of env signals: `CLAUDE_CODE_REMOTE=true` (a Claude Code cloud session) and `GITHUB_ACTIONS=true` (a GitHub Actions job).
2. `src/core/config/index.ts` with `loadConfig(dir)` that calls the right loaders. In a cloud run it reads only `hydraloop.yaml` and logs one line that says so.
3. `HYDRALOOP_LOCAL=true` forces a local run, for tests and debugging.
4. Proof: `test/core/config/index.test.ts` checks that with `CLAUDE_CODE_REMOTE=true` the global value is not used.

Story 2.2 adds: "When HydraLoop runs in a cloud session, the global file is not read, even if it exists."

## Probes

- This cloud session has `CLAUDE_CODE_REMOTE=true` in its env, and other `CLAUDE_CODE_REMOTE_*` keys. GitHub Actions sets `GITHUB_ACTIONS=true` in every job, so the CI that HL-104 adds will have it too. A test that leans on `process.env` would give one answer here and another on Son's machine. Every test must pass its own env.

## Depth

small, from the `size:small` label. One area (`src/core/config/` plus `src/core/env.ts`), no new command, no change to a decision in force. It adds a new API (`isCloudRun`, `loadConfig`), so this run writes a short design and has it reviewed (LOOP.md section 1, phase 7: "when data or an API changes"). Spec and plan are short and self-checked (section 8).

## Open questions

None that stop the task. Choices made in `design.md`:

- **"Logs one line" with no logger.** The core has no logger yet. `loadConfig` takes a `log` callback and also returns the line, so HL-107 can plug in its logger later.
- **What counts as "true".** The issue writes `=true`. The design says how a value is read (case, spaces, other values).
- **`HYDRALOOP_LOCAL` against the signals.** It wins over both signals, since it exists to force a local run.
- **What the result holds.** The merged config and sources, the warnings of both files, and which run it was, so `config show` (later) can say it.
