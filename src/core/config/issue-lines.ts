// Turns zod issues into plain lines, one per problem:
// "hydraloop.yaml: limits.daily must be a number, not text".
// It reads no file. The repo loader (HL-202) and the global loader (HL-205) use it.

import type { z } from "zod";
import { HydraError } from "../errors.js";
import { repoConfigSchema } from "./schema.js";

type Issue = z.core.$ZodIssue;
type Path = readonly PropertyKey[];

/** A bad config. `lines` holds one line per problem; `message` joins them with "; ". */
export class ConfigError extends HydraError {
  readonly lines: readonly string[];

  constructor(lines: readonly string[], options?: { cause?: unknown }) {
    super("CONFIG_INVALID", lines.join("; "), options);
    this.lines = Object.freeze([...lines]);
  }
}

/**
 * One line per issue: "<file>: <path> <phrase>". `input` is the parsed data,
 * used to name what was found. `schema` is the schema the issues came from;
 * it tells a key that may be left out from one that is required.
 */
export function issueLines(
  issues: readonly Issue[],
  input: unknown,
  file: string,
  schema: z.ZodType = repoConfigSchema,
): string[] {
  const out = linesFor(issues, [], schema, input).map((line) => `${file}: ${line}`);
  return [...new Set(out)];
}

/** A key that is a plain word goes after a dot; any other key goes in brackets as JSON. */
const PLAIN_KEY = /^[A-Za-z0-9_-]+$/;

/** The path with dots, list indexes in brackets: limits.daily, checks[1], models.effort["a.b"]. */
export function formatPath(path: Path): string {
  let out = "";
  for (const part of path) {
    if (typeof part === "number") {
      out += `[${part}]`;
      continue;
    }
    const key = typeof part === "symbol" ? (part.description ?? "") : part;
    if (PLAIN_KEY.test(key)) {
      out += out === "" ? key : `.${key}`;
    } else {
      out += `[${JSON.stringify(key)}]`;
    }
  }
  return out;
}

/** What a value is, in plain words. A number that is not finite keeps its YAML form. */
export function kindOf(value: unknown): string {
  if (value === null) {
    return "empty";
  }
  if (Array.isArray(value)) {
    return "a list";
  }
  switch (typeof value) {
    case "string":
      return "text";
    case "number":
      if (Number.isNaN(value)) {
        return ".nan";
      }
      if (value === Infinity) {
        return ".inf";
      }
      if (value === -Infinity) {
        return "-.inf";
      }
      return "a number";
    case "bigint":
      return "a number";
    case "boolean":
      return "true or false";
    case "object":
      return "a map of keys";
    default:
      return "nothing";
  }
}

const EXPECTED_WORDS: Readonly<Record<string, string>> = {
  string: "text",
  number: "a number",
  int: "a whole number",
  bigint: "a whole number",
  boolean: "true or false",
  array: "a list",
  object: "a map of keys",
  record: "a map of keys",
  map: "a map of keys",
  null: "empty",
};

function expectedWord(expected: string): string {
  return EXPECTED_WORDS[expected] ?? expected;
}

// Lines without the file name.
function linesFor(issues: readonly Issue[], prefix: Path, base: unknown, input: unknown): string[] {
  const out: string[] = [];
  for (const issue of issues) {
    const path = [...prefix, ...issue.path];
    const field = schemaAt(base, issue.path);
    out.push(...linesForIssue(issue, path, field, input));
  }
  return out;
}

function linesForIssue(issue: Issue, path: Path, field: unknown, input: unknown): string[] {
  const where = formatPath(path);
  const value = valueAt(input, path);

  // A missing or empty value reads the same whatever the code is. A bad key is about the key.
  if (issue.code !== "invalid_key") {
    if (value === undefined) {
      return [join(where, "is required")];
    }
    if (value === null) {
      const remove = isOptional(field) ? " or remove the line" : "";
      return [join(where, `is empty; give it ${emptyKind(field, issue)}${remove}`)];
    }
  }

  if (issue.code === "invalid_union") {
    return unionLines(issue, path, field, value, input);
  }
  return [phraseLine(where, issue, value)];
}

function unionLines(
  issue: z.core.$ZodIssueInvalidUnion,
  path: Path,
  field: unknown,
  value: unknown,
  input: unknown,
): string[] {
  const branches = issue.errors;
  const options = unionOptions(field);
  const pick = pickBranch(branches, value);
  if (pick === -1) {
    // The branch schema says "a whole number" where zod's issue only says "number".
    const kinds = branches.map((branch, index) => {
      const known = schemaKind(options[index]);
      if (known !== undefined) {
        return known;
      }
      const root = branch.find((inner) => inner.path.length === 0);
      return root?.code === "invalid_type" ? expectedWord(root.expected) : "a value";
    });
    const expected = [...new Set(kinds)].join(" or ");
    return [join(formatPath(path), `must be ${expected}, not ${kindOf(value)}`)];
  }
  return linesFor(branches[pick] ?? [], path, options[pick], input);
}

/**
 * The branch whose issues to show: one whose value had the right shape, else one
 * whose value had the right kind, else none (-1).
 */
function pickBranch(branches: readonly (readonly Issue[])[], value: unknown): number {
  const shaped = branches.findIndex((branch) => branch.every((inner) => inner.path.length > 0));
  if (shaped !== -1) {
    return shaped;
  }
  return branches.findIndex((branch) => {
    const root = branch.find((inner) => inner.path.length === 0);
    if (root === undefined || root.code !== "invalid_type") {
      return true;
    }
    return root.expected === "int" && typeof value === "number" && Number.isFinite(value);
  });
}

/** The line for one issue whose value is there and not null. */
function phraseLine(where: string, issue: Issue, value: unknown): string {
  const phrase = phraseFor(issue, value);
  if (phrase !== undefined) {
    return join(where, phrase);
  }
  // A refine marked with params.phrase gives a plain phrase, like a pattern.
  if (issue.code === "custom" && issue.params?.["phrase"] === true) {
    return join(where, issue.message);
  }
  return where === "" ? issue.message : `${where}: ${issue.message}`;
}

/** The phrase after the path, or undefined when the code has no plain phrase. */
function phraseFor(issue: Issue, value: unknown): string | undefined {
  switch (issue.code) {
    case "invalid_type":
      if (issue.expected === "int" && typeof value === "number" && Number.isFinite(value)) {
        return "must be a whole number";
      }
      return `must be ${expectedWord(issue.expected)}, not ${kindOf(value)}`;
    case "invalid_value":
      return `must be one of: ${issue.values.map((item) => String(item)).join(", ")}`;
    case "invalid_format":
      return issue.message;
    case "too_small":
      if (isNumberOrigin(issue.origin)) {
        return issue.inclusive === false
          ? `must be more than ${String(issue.minimum)}`
          : `must be ${String(issue.minimum)} or more`;
      }
      return undefined;
    case "too_big":
      if (isNumberOrigin(issue.origin)) {
        return issue.inclusive === false
          ? `must be less than ${String(issue.maximum)}`
          : `must be ${String(issue.maximum)} or less`;
      }
      return undefined;
    case "invalid_key": {
      const inner = issue.issues[0];
      const key = issue.path[issue.path.length - 1];
      const phrase = inner === undefined ? undefined : phraseFor(inner, key);
      return phrase === undefined ? undefined : `is a key that ${phrase}`;
    }
    default:
      return undefined;
  }
}

/** A bound on a number. "int" is zod's own safe-integer bound on a whole number. */
function isNumberOrigin(origin: string): boolean {
  return origin === "number" || origin === "int" || origin === "bigint";
}

function join(where: string, phrase: string): string {
  return where === "" ? phrase : `${where} ${phrase}`;
}

/** The input value at a path, or undefined when the path is not there. */
function valueAt(input: unknown, path: Path): unknown {
  let current = input;
  for (const part of path) {
    if (current === null || typeof current !== "object") {
      return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(current, part)) {
      return undefined;
    }
    current = (current as Record<PropertyKey, unknown>)[part];
  }
  return current;
}

// Reading the schema. zod 4 keeps the parts of a schema in `_zod.def`;
// the pin in D-011 holds that shape, and the tests catch a change.

interface Def {
  type?: string;
  innerType?: unknown;
  in?: unknown;
  shape?: Record<string, unknown>;
  element?: unknown;
  valueType?: unknown;
  options?: readonly unknown[];
  checks?: readonly unknown[];
  format?: string;
  check?: string;
}

function defOf(schema: unknown): Def | undefined {
  if (schema === null || typeof schema !== "object") {
    return undefined;
  }
  const zod = (schema as { _zod?: { def?: unknown } })._zod;
  const def = zod?.def;
  return def !== null && typeof def === "object" ? (def as Def) : undefined;
}

const WRAPPERS = new Set(["optional", "nullable", "default", "prefault", "readonly", "catch", "nonoptional"]);

/** The schema under its optional, default and other wrappers. */
function unwrap(schema: unknown): unknown {
  let current = schema;
  for (let depth = 0; depth < 20; depth += 1) {
    const def = defOf(current);
    if (def === undefined) {
      return current;
    }
    if (def.type !== undefined && WRAPPERS.has(def.type)) {
      current = def.innerType;
    } else if (def.type === "pipe") {
      current = def.in;
    } else {
      return current;
    }
  }
  return current;
}

/** The field schema at a path, or undefined when the path leaves the schema. */
function schemaAt(schema: unknown, path: Path): unknown {
  let current = schema;
  for (const part of path) {
    const def = defOf(unwrap(current));
    if (def === undefined) {
      return undefined;
    }
    if (def.type === "object" && typeof part === "string") {
      const shape = def.shape ?? {};
      current = Object.prototype.hasOwnProperty.call(shape, part) ? shape[part] : undefined;
    } else if (def.type === "array" && typeof part === "number") {
      current = def.element;
    } else if (def.type === "record") {
      current = def.valueType;
    } else {
      return undefined;
    }
  }
  return current;
}

/** True when the key may be left out: an optional, default or prefault key. */
function isOptional(schema: unknown): boolean {
  if (schema === null || typeof schema !== "object") {
    return false;
  }
  const zod = (schema as { _zod?: { optin?: unknown } })._zod;
  return zod?.optin !== undefined;
}

function unionOptions(schema: unknown): readonly unknown[] {
  const def = defOf(unwrap(schema));
  return def?.type === "union" ? (def.options ?? []) : [];
}

/** What a schema takes, in plain words, or undefined when it is not known. */
function schemaKind(schema: unknown): string | undefined {
  const def = defOf(unwrap(schema));
  switch (def?.type) {
    case "string":
    case "enum":
      return "text";
    case "number":
      return isInt(def) ? "a whole number" : "a number";
    case "boolean":
      return "true or false";
    case "array":
      return "a list";
    case "object":
    case "record":
      return "a map of keys";
    default:
      return undefined;
  }
}

function isInt(def: Def): boolean {
  return (def.checks ?? []).some((check) => {
    const inner = defOf(check);
    return inner?.check === "number_format" && (inner.format ?? "").includes("int");
  });
}

/** The kind an empty key should get. A map reads "keys": "give it keys". */
function emptyKind(field: unknown, issue: Issue): string {
  const options = unionOptions(field);
  const kinds = options.length > 0 ? options.map(schemaKind) : [schemaKind(field)];
  if (kinds.includes("a map of keys")) {
    return "keys";
  }
  const known = kinds.filter((kind): kind is string => kind !== undefined);
  if (known.length > 0) {
    return [...new Set(known)].join(" or ");
  }
  if (issue.code === "invalid_type") {
    const word = expectedWord(issue.expected);
    return word === "a map of keys" ? "keys" : word;
  }
  return "a value";
}
