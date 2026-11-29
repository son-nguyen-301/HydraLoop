// The global config loader: reads <home>/config.yaml, where home is
// HYDRALOOP_HOME or ~/.hydraloop. A missing file gives null. Any other problem
// throws a ConfigError (CONFIG_INVALID) with one plain line per problem. The
// style file named by person.style is read as text; a problem with it is only
// a warning.

import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ConfigError } from "./issue-lines.js";
import {
  GLOBAL_AGENT_KEYS,
  GLOBAL_BLOCK_KEYS,
  GLOBAL_CONFIG_KEYS,
  globalConfigSchema,
  type GlobalConfig,
} from "./global-schema.js";
import { errorCode, parseConfigText } from "./parse-yaml.js";

export const GLOBAL_CONFIG_FILE = "config.yaml";

type Env = Readonly<Record<string, string | undefined>>;

export interface LoadedGlobalConfig {
  /** Parsed, with unknown keys kept and no defaults filled. */
  config: GlobalConfig;
  /** YAML warnings, unknown keys in file order, then the style warning. */
  warnings: string[];
  /** The absolute path of config.yaml. */
  path: string;
  /** The absolute path of the HydraLoop home folder. */
  home: string;
  /** The style file text, or null when person.style is unset or cannot be read. */
  style: string | null;
  /** The absolute style path, or null when person.style is unset. */
  stylePath: string | null;
}

export interface LoadGlobalOptions {
  /** The HydraLoop home folder. Wins over the env, unless it is blank. */
  home?: string;
  /** Default: process.env. */
  env?: Env;
  /** The user's home, for "~" in person.style and in labels. Default: os.homedir(). */
  userHome?: string;
}

/** The HydraLoop home folder: HYDRALOOP_HOME (trimmed) when set and not blank, else ~/.hydraloop. */
export function hydraloopHome(env: Env = process.env, userHome: string = os.homedir()): string {
  const value = env.HYDRALOOP_HOME?.trim();
  if (value !== undefined && value !== "") {
    return path.resolve(value);
  }
  return path.join(path.resolve(userHome), ".hydraloop");
}

/** Reads <home>/config.yaml. Null when it does not exist. Throws ConfigError on any other problem. */
export async function loadGlobalConfig(
  options: LoadGlobalOptions = {},
): Promise<LoadedGlobalConfig | null> {
  const userHome = path.resolve(options.userHome ?? os.homedir());
  // A blank home falls back, like a blank HYDRALOOP_HOME.
  const home =
    options.home !== undefined && options.home.trim() !== ""
      ? path.resolve(options.home.trim())
      : hydraloopHome(options.env ?? process.env, userHome);
  const file = path.join(home, GLOBAL_CONFIG_FILE);
  const label = shownPath(file, userHome);

  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (err) {
    const code = errorCode(err);
    if (code === "ENOENT") {
      return null;
    }
    throw new ConfigError([`${label}: cannot read it (${code ?? "unknown error"})`], { cause: err });
  }

  const { config, warnings } = parseGlobalConfig(text, label);
  const result: LoadedGlobalConfig = { config, warnings, path: file, home, style: null, stylePath: null };

  const style = config.person?.style;
  if (style !== undefined) {
    const stylePath = resolveStyle(style, home, userHome);
    result.stylePath = stylePath;
    try {
      result.style = await readFile(stylePath, "utf8");
    } catch (err) {
      const code = errorCode(err);
      const shown = shownPath(stylePath, userHome);
      warnings.push(
        code === "ENOENT"
          ? `${label}: person.style file ${shown} is not found; no style is used`
          : `${label}: person.style file ${shown} cannot be read (${code ?? "unknown error"}); no style is used`,
      );
    }
  }
  return result;
}

/** The same checks on text already read. Reads no style file. Throws ConfigError. */
export function parseGlobalConfig(
  text: string,
  file: string = GLOBAL_CONFIG_FILE,
): { config: GlobalConfig; warnings: string[] } {
  const { data, warnings } = parseConfigText(text, file, {
    schema: globalConfigSchema,
    keys: GLOBAL_CONFIG_KEYS,
    blocks: GLOBAL_BLOCK_KEYS,
    mapBlocks: { agents: GLOBAL_AGENT_KEYS },
    empty: "empty-map",
  });
  return { config: data, warnings };
}

/** "~" and "~/..." go to the user's home. Any other relative path goes from the HydraLoop home. */
function resolveStyle(style: string, home: string, userHome: string): string {
  if (style === "~") {
    return userHome;
  }
  if (style.startsWith("~/")) {
    return path.join(userHome, style.slice(2));
  }
  return path.resolve(home, style);
}

/** The path with the user's home shown as "~", when it is inside it. */
function shownPath(file: string, userHome: string): string {
  const full = path.resolve(file);
  const base = path.resolve(userHome);
  if (full === base) {
    return "~";
  }
  const prefix = base.endsWith(path.sep) ? base : base + path.sep;
  return full.startsWith(prefix) ? `~${path.sep}${full.slice(prefix.length)}` : full;
}
