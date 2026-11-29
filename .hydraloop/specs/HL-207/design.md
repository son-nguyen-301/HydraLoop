# Design: HL-207

A cloud run has no global config. It reads only `hydraloop.yaml`. A local run reads both files and merges them (D-016). This task adds the check that tells the two apart, and the one loader the rest of the core calls.

## The parts

| File | What it holds |
| --- | --- |
| `src/core/env.ts` (new) | `CLOUD_SIGNALS`, `LOCAL_OVERRIDE`, `runPlace(env)`, `isCloudRun(env)`, the `Env` and `RunPlace` types. |
| `src/core/config/index.ts` (new) | `loadConfig(dir, options)` and the `LoadConfigOptions` and `LoadedConfig` types. Only these. It is not a barrel; `src/core/index.ts` stays the one barrel. |
| `src/core/index.ts` | Adds `export * from "./env.js"` and `export * from "./config/index.js"`. |

No other file changes. `load-repo.ts`, `load-global.ts` and `merge.ts` keep their API and their result shapes (the HL-206 tests pin the keys).

## The env check (`src/core/env.ts`)

```ts
export type Env = Readonly<Record<string, string | undefined>>;

export interface CloudSignal {
  /** The env key. */
  readonly name: string;
  /** What it means, in plain words. */
  readonly what: string;
}

/** The env keys that mark a cloud run, in the order they are checked. Deep frozen. */
export const CLOUD_SIGNALS: readonly CloudSignal[] = [
  { name: "CLAUDE_CODE_REMOTE", what: "a Claude Code cloud session" },
  { name: "GITHUB_ACTIONS", what: "a GitHub Actions job" },
];

/** The env key that forces a local run. */
export const LOCAL_OVERRIDE = "HYDRALOOP_LOCAL";

export interface RunPlace {
  /** True for a cloud run: no global file. */
  cloud: boolean;
  /**
   * The env key that decided it: the first cloud signal that is true, or HYDRALOOP_LOCAL
   * when it is true. Null for a plain local run (no key set).
   */
  reason: string | null;
}

export function runPlace(env: Env = process.env): RunPlace;
export function isCloudRun(env: Env = process.env): boolean; // runPlace(env).cloud
```

### The rule

1. A key is **true** when its value, trimmed, is `true` in any case: `true`, `TRUE`, ` True `. Any other value is not true: unset, `""`, `"  "`, `false`, `1`, `yes`, `truee`, `true\n1`. The issue writes `=true`, and both Claude Code and GitHub Actions set exactly `true`. Spaces and case are allowed because `HYDRALOOP_LOCAL` is typed by hand.
2. If `HYDRALOOP_LOCAL` is true: `{ cloud: false, reason: "HYDRALOOP_LOCAL" }`, whatever the signals say. It exists to force a local run, so it wins.
3. Else the first signal in `CLOUD_SIGNALS` that is true: `{ cloud: true, reason: <its name> }`. With both set, `CLAUDE_CODE_REMOTE` is the reason.
4. Else `{ cloud: false, reason: null }`.

Only the exact key names count. `CLAUDE_CODE_REMOTE_SESSION_ID` and other `CLAUDE_CODE_REMOTE_*` keys, which a cloud session also sets, mean nothing here. A key is read only when it is an own key of `env` (so an env built as a plain object with a prototype key cannot fake it).

`runPlace` reads only the env it is given. It reads no file and writes nothing. The `true` test stays inside `env.ts` (not exported).

## The loader (`src/core/config/index.ts`)

```ts
export interface LoadConfigOptions {
  /** The env for the cloud check and for HYDRALOOP_HOME. Default: process.env. */
  env?: Env;
  /** The HydraLoop home folder, passed to loadGlobalConfig. */
  home?: string;
  /** The user's home, passed to loadGlobalConfig. */
  userHome?: string;
  /** Gets each log line. Default: writes "hydraloop: <line>\n" to process.stderr. */
  log?: (line: string) => void;
}

export interface LoadedConfig {
  /** The merged config, with the defaults filled (D-016). */
  config: RepoConfig;
  /** Where each value came from. On a cloud run, never "global". */
  sources: Record<string, ConfigSource>;
  /** The repo file's warnings, then the global file's warnings. */
  warnings: string[];
  /** Cloud or local, and the env key that decided it. */
  run: RunPlace;
  /** The repo file as loadRepoConfig gave it. */
  repo: LoadedRepoConfig;
  /** The global file as loadGlobalConfig gave it. Null on a cloud run (not read) and when it is missing. */
  global: LoadedGlobalConfig | null;
  /** The lines this call logged, in order. Empty on a local run. */
  lines: string[];
}

export async function loadConfig(dir: string, options?: LoadConfigOptions): Promise<LoadedConfig>;
```

### The steps

1. `run = runPlace(options.env ?? process.env)`.
2. `repo = await loadRepoConfig(dir)`. A bad or missing `hydraloop.yaml` throws its `ConfigError` here, and nothing is logged (D-009: one line on stderr for a failure).
3. Cloud run: `global = null`. The global file is not opened, even if it exists and even if it is broken. The `home` and `userHome` options and `HYDRALOOP_HOME` are ignored with no word, since they only point at the global file. Log one line:
   `cloud run (<reason>=true): only hydraloop.yaml is read; the global config is skipped`
   for example `cloud run (CLAUDE_CODE_REMOTE=true): only hydraloop.yaml is read; the global config is skipped`. The line names the key, not its raw value, so it is always `=true`.
4. Local run: `global = await loadGlobalConfig({ env, home, userHome })`, with only the options the caller set. A missing file gives null. A bad file throws its `ConfigError`. Nothing is logged.
5. `merged = mergeConfig(global?.config ?? null, repo.input)`.
6. Return `{ config: merged.config, sources: merged.sources, warnings: [...repo.warnings, ...(global?.warnings ?? [])], run, repo, global, lines }`.

The `log` callback is called once per line, at the moment it is logged, and the same lines go in `lines`. When the callback throws, the throw goes up to the caller (no catch: a caller that passes a broken callback sees it). The default writes with `process.stderr.write`, so stdout stays clean for `--json` (D-009). HL-107 can swap the default for its logger later without changing the API.

`warnings` is a new array: the repo and global `warnings` arrays are not changed.

## What changes for other modules

- Nothing calls `loadConfig` yet. `hydraloop config check` (HL-203) and `config show` will. `config show` can print `run.cloud` and `run.reason` beside the sources.
- A CLI caller in `--json` mode passes its own `log` (for example one that collects the lines into the JSON result), so stderr never holds a plain line beside a D-009 JSON error line.
- `loadGlobalConfig` keeps its own default env. `loadConfig` passes `env` through, so one env drives both the cloud check and `HYDRALOOP_HOME`.

## Options

1. **Log with a callback, default stderr, and return the lines (picked).** Works today with no logger, tests capture the line with no spy on `process.stderr`, and HL-107 can plug in.
2. Return the line only and let the caller print it. The issue says `loadConfig` logs, and every caller would need to remember to print it.
3. Write to stderr only. Tests would need a spy on `process.stderr`, and the line could not reach `config show --json`.

- **`HYDRALOOP_LOCAL` wins over the signals (picked)**, since it is the way to force a local run. The other way would make it useless in the cloud, where it is needed for debugging.
- **Only `true` counts (picked).** `1` and `yes` would be kinder by hand, but the issue and both platforms use `true`, and one rule for all three keys is easier to state.

## Tests

`test/core/config/index.test.ts` (the issue's proof) and `test/core/env.test.ts`. No test reads `process.env`, the real home or `~/.hydraloop`: each passes `env: {...}` and fresh temp folders for the repo and the home, and a `log` callback that collects lines. The tests pass the same in this cloud session (`CLAUDE_CODE_REMOTE=true`) and on Son's machine.

Cases the rule promises, each with a test: `HYDRALOOP_LOCAL` with both signals; `GITHUB_ACTIONS` alone (reason `GITHUB_ACTIONS`); a prototype key on a plain-object env does not count; a broken global file is not read on a cloud run; a `home` option on a cloud run is ignored; a throw from the `log` callback goes up to the caller; the repo and global `warnings` arrays are left unchanged.

## Draft decision

See `decisions.md`.
