// The merge rule: on a local run the owner's global file fills what
// hydraloop.yaml leaves out, and a repo value always wins. Only never lists are
// joined. The merge works on the repo file as written (before defaults), so it
// can see a gap, and runs the repo schema once at the end to fill the defaults.
// It also says where each value came from: repo, global or default.
//
// Pure: it reads no file and changes neither input.

import type { GlobalConfig } from "./global-schema.js";
import { formatPath } from "./issue-lines.js";
import { BLOCK_KEYS, repoConfigSchema, type RepoConfig, type RepoConfigInput } from "./schema.js";

export type ConfigSource = "repo" | "global" | "default";

export interface ConfigFieldRow {
  /** The path in the global file, as keys: ["defaults", "daily_limit"]. */
  global: readonly string[];
  /** The path in the repo config: ["limits", "daily"]. */
  repo: readonly string[];
  /** fill: the global value fills a gap. join: both lists are joined. */
  how: "fill" | "join";
}

export interface MergedConfig {
  /** The repo config with the global values and the defaults filled. */
  config: RepoConfig;
  /** Path (D-013 form) to where its value came from. Has no prototype. */
  sources: Record<string, ConfigSource>;
}

function row(global: string[], repo: string[], how: ConfigFieldRow["how"] = "fill"): ConfigFieldRow {
  return Object.freeze({ global: Object.freeze(global), repo: Object.freeze(repo), how });
}

/** Global field to repo field. The one table the merge reads. Deep frozen. */
export const CONFIG_FIELD_MAP: readonly ConfigFieldRow[] = Object.freeze([
  row(["person", "name"], ["person"]),
  row(["person", "github"], ["owner"]),
  row(["approvers"], ["approvers"]),
  row(["notify"], ["notify"]),
  row(["defaults", "review_rounds"], ["limits", "review_rounds"]),
  row(["defaults", "daily_limit"], ["limits", "daily"]),
  row(["defaults", "stale_lock_minutes"], ["limits", "stale_lock_minutes"]),
  row(["defaults", "max_new_issues"], ["limits", "max_new_issues"]),
  ...BLOCK_KEYS.models.map((key) => row(["models", key], ["models", key])),
  row(["never"], ["never"], "join"),
]);

/** The blocks whose keys get one source each. */
const SPLIT_BLOCKS: ReadonlySet<string> = new Set(["limits", "merge", "memory", "shape", "models"]);

type Data = Record<string, unknown>;

/** Merges the global file into the repo file as written. A repo value wins. */
export function mergeConfig(global: GlobalConfig | null, repo: RepoConfigInput): MergedConfig {
  const input = structuredClone(repo) as Data;
  // The D-013 paths of the values the global file put in.
  const fromGlobal = new Set<string>();
  let neverSources: ConfigSource[] | undefined;

  for (const field of CONFIG_FIELD_MAP) {
    if (field.how === "join") {
      neverSources = joinLists(input, global, field);
      continue;
    }
    if (global === null || has(input, field.repo)) {
      continue;
    }
    const value = get(global, field.global);
    if (value === undefined) {
      continue;
    }
    set(input, field.repo, structuredClone(value));
    fromGlobal.add(formatPath(field.repo));
  }

  const config = repoConfigSchema.parse(input);
  const sources = Object.create(null) as Record<string, ConfigSource>;
  const source = (keys: readonly (string | number)[]): ConfigSource => {
    const at = formatPath(keys);
    if (fromGlobal.has(at)) {
      return "global";
    }
    return has(repo as Data, keys) ? "repo" : "default";
  };

  for (const [key, value] of Object.entries(config)) {
    // A key that holds undefined (only from an input built in code) holds no value.
    if (value === undefined) {
      continue;
    }
    if (key === "never" && neverSources !== undefined) {
      if (neverSources.length === 0) {
        sources.never = has(repo as Data, ["never"]) ? "repo" : "global";
      }
      neverSources.forEach((from, index) => {
        sources[formatPath(["never", index])] = from;
      });
      continue;
    }
    if (SPLIT_BLOCKS.has(key) && isMap(value)) {
      const inner = Object.keys(value).filter((name) => value[name] !== undefined);
      // An empty block, like an empty never list, gets one entry for the whole block.
      if (inner.length === 0) {
        sources[formatPath([key])] = source([key]);
      }
      for (const name of inner) {
        sources[formatPath([key, name])] = source([key, name]);
      }
      continue;
    }
    sources[formatPath([key])] = source([key]);
  }
  return { config, sources };
}

/** Joins the repo and global lists into input, repo first, exact duplicates removed. Returns each item's source. */
function joinLists(input: Data, global: GlobalConfig | null, field: ConfigFieldRow): ConfigSource[] | undefined {
  const repoList = get(input, field.repo);
  const globalList = global === null ? undefined : get(global, field.global);
  if (repoList === undefined && globalList === undefined) {
    return undefined;
  }
  const seen = new Set<unknown>();
  const items: unknown[] = [];
  const from: ConfigSource[] = [];
  const add = (list: unknown, source: ConfigSource): void => {
    if (!Array.isArray(list)) {
      return;
    }
    for (const item of list) {
      if (!seen.has(item)) {
        seen.add(item);
        items.push(item);
        from.push(source);
      }
    }
  };
  add(repoList, "repo");
  add(globalList, "global");
  set(input, field.repo, items);
  return from;
}

function isMap(value: unknown): value is Data {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function own(data: unknown, key: string | number): unknown {
  if (Array.isArray(data) && typeof key === "number") {
    return data[key];
  }
  return isMap(data) && Object.prototype.hasOwnProperty.call(data, key) ? data[key as string] : undefined;
}

function get(data: unknown, keys: readonly (string | number)[]): unknown {
  let at: unknown = data;
  for (const key of keys) {
    at = own(at, key);
    if (at === undefined) {
      return undefined;
    }
  }
  return at;
}

/** True when data holds a value (own key, not undefined) at keys. */
function has(data: Data, keys: readonly (string | number)[]): boolean {
  return get(data, keys) !== undefined;
}

/** Sets a value at keys, making a block where none is. Blocks here are maps after the schema check. */
function set(data: Data, keys: readonly string[], value: unknown): void {
  let at = data;
  for (const key of keys.slice(0, -1)) {
    let next = own(at, key);
    if (!isMap(next)) {
      next = {};
      at[key] = next;
    }
    at = next as Data;
  }
  at[keys[keys.length - 1] as string] = value;
}
