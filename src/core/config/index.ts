// The one config loader. A cloud run reads only hydraloop.yaml and logs one
// line that says so. A local run also reads the global file and merges it in,
// and a repo value always wins (D-016).

import { runPlace, type Env, type RunPlace } from "../env.js";
import { loadGlobalConfig, type LoadGlobalOptions, type LoadedGlobalConfig } from "./load-global.js";
import { loadRepoConfig, REPO_CONFIG_FILE, type LoadedRepoConfig } from "./load-repo.js";
import { mergeConfig, type ConfigSource } from "./merge.js";
import type { RepoConfig } from "./schema.js";

export interface LoadConfigOptions {
  /** The env for the cloud check and for HYDRALOOP_HOME. Default: process.env. */
  env?: Env;
  /** The HydraLoop home folder, passed to loadGlobalConfig. Ignored on a cloud run. */
  home?: string;
  /** The user's home, passed to loadGlobalConfig. Ignored on a cloud run. */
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

/** Loads hydraloop.yaml from dir, and on a local run the global file too. Throws ConfigError. */
export async function loadConfig(dir: string, options: LoadConfigOptions = {}): Promise<LoadedConfig> {
  const env = options.env ?? process.env;
  const log = options.log ?? writeStderr;
  const run = runPlace(env);
  const repo = await loadRepoConfig(dir);
  const lines: string[] = [];

  let global: LoadedGlobalConfig | null = null;
  if (run.cloud) {
    const line = `cloud run (${String(run.reason)}=true): only ${REPO_CONFIG_FILE} is read; the global config is skipped`;
    lines.push(line);
    log(line);
  } else {
    const globalOptions: LoadGlobalOptions = { env };
    if (options.home !== undefined) {
      globalOptions.home = options.home;
    }
    if (options.userHome !== undefined) {
      globalOptions.userHome = options.userHome;
    }
    global = await loadGlobalConfig(globalOptions);
  }

  const merged = mergeConfig(global?.config ?? null, repo.input);
  return {
    config: merged.config,
    sources: merged.sources,
    warnings: [...repo.warnings, ...(global?.warnings ?? [])],
    run,
    repo,
    global,
    lines,
  };
}

function writeStderr(line: string): void {
  process.stderr.write(`hydraloop: ${line}\n`);
}
