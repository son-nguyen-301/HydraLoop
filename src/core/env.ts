// The run place: a cloud run (a Claude Code cloud session or a GitHub Actions
// job) or a local run. A cloud run has no global config. HYDRALOOP_LOCAL=true
// forces a local run, for tests and debugging.
//
// Pure: it reads only the env it is given.

export type Env = Readonly<Record<string, string | undefined>>;

export interface CloudSignal {
  /** The env key. */
  readonly name: string;
  /** What it means, in plain words. */
  readonly what: string;
}

/** The env keys that mark a cloud run, in the order they are checked. Deep frozen. */
export const CLOUD_SIGNALS: readonly CloudSignal[] = Object.freeze([
  Object.freeze({ name: "CLAUDE_CODE_REMOTE", what: "a Claude Code cloud session" }),
  Object.freeze({ name: "GITHUB_ACTIONS", what: "a GitHub Actions job" }),
]);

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

/** Cloud or local, and the env key that decided it. HYDRALOOP_LOCAL wins over the signals. */
export function runPlace(env: Env = process.env): RunPlace {
  if (isTrue(env, LOCAL_OVERRIDE)) {
    return { cloud: false, reason: LOCAL_OVERRIDE };
  }
  for (const signal of CLOUD_SIGNALS) {
    if (isTrue(env, signal.name)) {
      return { cloud: true, reason: signal.name };
    }
  }
  return { cloud: false, reason: null };
}

/** True for a cloud run. */
export function isCloudRun(env: Env = process.env): boolean {
  return runPlace(env).cloud;
}

/** True when env has key as its own key and its value, trimmed, is "true" in any case. */
function isTrue(env: Env, key: string): boolean {
  if (!Object.prototype.hasOwnProperty.call(env, key)) {
    return false;
  }
  const value = env[key];
  return typeof value === "string" && value.trim().toLowerCase() === "true";
}
