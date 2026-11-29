// The repo config loader: reads hydraloop.yaml from the repo root, parses the
// YAML, runs the schema and returns the typed config with warnings. Any problem
// throws a ConfigError (CONFIG_INVALID) with one plain line per problem.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseDocument, type YAMLError, type YAMLWarning } from "yaml";
import { ConfigError, formatPath, issueLines, kindOf } from "./issue-lines.js";
import { BLOCK_KEYS, REPO_CONFIG_KEYS, repoConfigSchema, type RepoConfig } from "./schema.js";

export const REPO_CONFIG_FILE = "hydraloop.yaml";

export interface LoadedRepoConfig {
  /** Parsed, with the defaults filled and unknown keys kept (D-012). */
  config: RepoConfig;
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
): { config: RepoConfig; warnings: string[] } {
  // logLevel "error" keeps yaml from writing warnings on stderr itself.
  const doc = parseDocument(text, { logLevel: "error" });
  if (doc.errors.length > 0) {
    throw new ConfigError(unique(doc.errors.map((err) => yamlLine(file, err))));
  }

  let data: unknown;
  try {
    data = doc.toJS({ logLevel: "error" });
  } catch (err) {
    throw new ConfigError([`${file}: ${firstLine(messageOf(err))}`], { cause: err });
  }

  if (data === null || data === undefined) {
    throw new ConfigError([`${file}: the file is empty`]);
  }
  if (typeof data !== "object" || Array.isArray(data)) {
    throw new ConfigError([`${file}: must be a map of keys, not ${kindOf(data)}`]);
  }

  const result = repoConfigSchema.safeParse(data);
  if (!result.success) {
    throw new ConfigError(issueLines(result.error.issues, data, file, repoConfigSchema));
  }

  const warnings = unique([
    ...doc.warnings.map((warning) => yamlLine(file, warning)),
    ...unknownKeys(data as Record<string, unknown>, file),
  ]);
  return { config: result.data, warnings };
}

/** One warning per unknown key, at the top level and one level into each block. */
function unknownKeys(data: Record<string, unknown>, file: string): string[] {
  const known = new Set(REPO_CONFIG_KEYS);
  const blocks: Readonly<Record<string, readonly string[]>> = BLOCK_KEYS;
  const out: string[] = [];
  for (const key of Object.keys(data)) {
    if (!known.has(key)) {
      out.push(unknownLine(file, [key]));
      continue;
    }
    const blockKeys = Object.prototype.hasOwnProperty.call(blocks, key) ? blocks[key] : undefined;
    const value = data[key];
    if (blockKeys === undefined || value === null || typeof value !== "object" || Array.isArray(value)) {
      continue;
    }
    const inner = new Set(blockKeys);
    for (const innerKey of Object.keys(value)) {
      if (!inner.has(innerKey)) {
        out.push(unknownLine(file, [key, innerKey]));
      }
    }
  }
  return out;
}

function unknownLine(file: string, keyPath: readonly string[]): string {
  return `${file}: unknown key ${formatPath(keyPath)}; it is kept but not used`;
}

/** "<file>: line L, column C: <message>", with no code frame. */
function yamlLine(file: string, err: YAMLError | YAMLWarning): string {
  const message =
    err.code === "MULTIPLE_DOCS"
      ? "the file holds more than one document; keep one"
      : firstLine(err.message).replace(/ at line \d+, column \d+:?$/, "");
  const at = err.linePos?.[0];
  return at === undefined
    ? `${file}: ${message}`
    : `${file}: line ${at.line}, column ${at.col}: ${message}`;
}

function firstLine(text: string): string {
  return (text.split(/\r?\n/, 1)[0] ?? "").trim();
}

/** The message of a thrown value, read through a guard. */
function messageOf(err: unknown): string {
  try {
    if (err instanceof Error && typeof err.message === "string" && err.message !== "") {
      return err.message;
    }
    return String(err);
  } catch {
    return "the YAML could not be read";
  }
}

function errorCode(err: unknown): string | undefined {
  try {
    const code = (err as { code?: unknown } | null)?.code;
    return typeof code === "string" ? code : undefined;
  } catch {
    return undefined;
  }
}

function unique(lines: readonly string[]): string[] {
  return [...new Set(lines)];
}
