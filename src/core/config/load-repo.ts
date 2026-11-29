// The repo config loader: reads hydraloop.yaml from the repo root, parses the
// YAML, runs the schema and returns the typed config with warnings. Any problem
// throws a ConfigError (CONFIG_INVALID) with one plain line per problem.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { ConfigError } from "./issue-lines.js";
import { errorCode, parseConfigText } from "./parse-yaml.js";
import {
  BLOCK_KEYS,
  REPO_CONFIG_KEYS,
  repoConfigSchema,
  type RepoConfig,
  type RepoConfigInput,
} from "./schema.js";

export const REPO_CONFIG_FILE = "hydraloop.yaml";

export interface LoadedRepoConfig {
  /** Parsed, with the defaults filled and unknown keys kept (D-012). */
  config: RepoConfig;
  /**
   * The file as written: the data the schema checked, before the defaults. mergeConfig takes it.
   * zod passes the value of an unknown key through as is, so input and config can share that object.
   */
  input: RepoConfigInput;
  /** One plain line each: YAML warnings (an unknown tag) first, then unknown keys in file order. */
  warnings: string[];
  /** The absolute path that was read. */
  path: string;
}

/** Reads <dir>/hydraloop.yaml. Throws ConfigError (CONFIG_INVALID) on any problem. */
export async function loadRepoConfig(dir: string): Promise<LoadedRepoConfig> {
  const root = path.resolve(dir);
  const file = path.join(root, REPO_CONFIG_FILE);
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (err) {
    const code = errorCode(err);
    if (code === "ENOENT") {
      throw new ConfigError([`${REPO_CONFIG_FILE}: not found in ${root}`], { cause: err });
    }
    throw new ConfigError([`${REPO_CONFIG_FILE}: cannot read it (${code ?? "unknown error"})`], {
      cause: err,
    });
  }
  return { ...parseRepoConfig(text, REPO_CONFIG_FILE), path: file };
}

/** The same checks on text already read. `file` is the name used in each line. Throws ConfigError too. */
export function parseRepoConfig(
  text: string,
  file: string = REPO_CONFIG_FILE,
): { config: RepoConfig; input: RepoConfigInput; warnings: string[] } {
  const { data, input, warnings } = parseConfigText(text, file, {
    schema: repoConfigSchema,
    keys: REPO_CONFIG_KEYS,
    blocks: BLOCK_KEYS,
    empty: "error",
  });
  return { config: data, input, warnings };
}
