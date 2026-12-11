// The shared YAML part of the config loaders: parse the text, check it is a
// map, run the schema and warn on unknown keys. Both the repo loader and the
// global loader use it, so both give the same lines (D-013). repos.ts uses its
// line helpers. Not exported from the core.

import path from 'node:path'
import { parseDocument, type YAMLError, type YAMLWarning } from 'yaml'
import type { z } from 'zod'
import { ConfigError, formatPath, issueLines, kindOf } from './issue-lines.js'

/** What one config file looks like to the parser. */
export interface ConfigSpec<S extends z.ZodType> {
  schema: S
  /** The top-level known keys. */
  keys: readonly string[]
  /** The known keys of each top-level block. */
  blocks: Readonly<Record<string, readonly string[]>>
  /** A map of blocks (agents): the known keys of each entry. */
  mapBlocks?: Readonly<Record<string, readonly string[]>>
  /** What an empty file means: an error, or a valid empty map. */
  empty: 'error' | 'empty-map'
}

/** Parses and checks one config text. Throws ConfigError (CONFIG_INVALID) on any problem. */
export function parseConfigText<S extends z.ZodType>(
  text: string,
  file: string,
  spec: ConfigSpec<S>,
): { data: z.output<S>; input: z.input<S>; warnings: string[] } {
  // logLevel "error" keeps yaml from writing warnings on stderr itself.
  const doc = parseDocument(text, { logLevel: 'error' })
  if (doc.errors.length > 0) {
    throw new ConfigError(unique(doc.errors.map((err) => yamlLine(file, err))))
  }

  let data: unknown
  try {
    data = doc.toJS({ logLevel: 'error' })
  } catch (err) {
    throw new ConfigError([`${file}: ${firstLine(messageOf(err))}`], { cause: err })
  }

  if (data === null || data === undefined) {
    if (spec.empty === 'error') {
      throw new ConfigError([`${file}: the file is empty`])
    }
    data = {}
  }
  if (typeof data !== 'object' || Array.isArray(data)) {
    throw new ConfigError([`${file}: must be a map of keys, not ${kindOf(data)}`])
  }

  const result = spec.schema.safeParse(data)
  if (!result.success) {
    throw new ConfigError(issueLines(result.error.issues, data, file, spec.schema))
  }

  const warnings = unique([
    ...doc.warnings.map((warning) => yamlLine(file, warning)),
    ...unknownKeys(data as Record<string, unknown>, file, spec),
  ])
  // input is the data the schema checked, as written: no defaults filled.
  return { data: result.data, input: data as z.input<S>, warnings }
}

/** The message of a thrown value, read through a guard. */
export function messageOf(err: unknown): string {
  try {
    if (err instanceof Error && typeof err.message === 'string' && err.message !== '') {
      return err.message
    }
    return String(err)
  } catch {
    return 'the YAML could not be read'
  }
}

/** The code of a file system error, or undefined. */
export function errorCode(err: unknown): string | undefined {
  try {
    const code = (err as { code?: unknown } | null)?.code
    return typeof code === 'string' ? code : undefined
  } catch {
    return undefined
  }
}

/**
 * One warning per unknown key: at the top level, one level into each block,
 * and one level into each entry of a map of blocks. Map entry names never warn.
 */
function unknownKeys<S extends z.ZodType>(
  data: Record<string, unknown>,
  file: string,
  spec: ConfigSpec<S>,
): string[] {
  const known = new Set(spec.keys)
  const out: string[] = []
  for (const key of Object.keys(data)) {
    if (!known.has(key)) {
      out.push(unknownLine(file, [key]))
      continue
    }
    const value = data[key]
    if (!isMap(value)) {
      continue
    }
    const blockKeys = own(spec.blocks, key)
    if (blockKeys !== undefined) {
      out.push(...extraKeys(value, blockKeys, [key], file))
      continue
    }
    const entryKeys = spec.mapBlocks === undefined ? undefined : own(spec.mapBlocks, key)
    if (entryKeys !== undefined) {
      for (const name of Object.keys(value)) {
        const entry = value[name]
        if (isMap(entry)) {
          out.push(...extraKeys(entry, entryKeys, [key, name], file))
        }
      }
    }
  }
  return out
}

function extraKeys(
  value: Record<string, unknown>,
  knownKeys: readonly string[],
  prefix: readonly string[],
  file: string,
): string[] {
  const inner = new Set(knownKeys)
  return Object.keys(value)
    .filter((key) => !inner.has(key))
    .map((key) => unknownLine(file, [...prefix, key]))
}

function own(
  record: Readonly<Record<string, readonly string[]>>,
  key: string,
): readonly string[] | undefined {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined
}

function isMap(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function unknownLine(file: string, keyPath: readonly string[]): string {
  return `${file}: unknown key ${formatPath(keyPath)}; it is kept but not used`
}

/** "<file>: line L, column C: <message>", with no code frame. */
export function yamlLine(file: string, err: YAMLError | YAMLWarning): string {
  const message =
    err.code === 'MULTIPLE_DOCS'
      ? 'the file holds more than one document; keep one'
      : firstLine(err.message).replace(/ at line \d+, column \d+:?$/, '')
  const at = err.linePos?.[0]
  return at === undefined
    ? `${file}: ${message}`
    : `${file}: line ${at.line}, column ${at.col}: ${message}`
}

/** The first line of a text, trimmed. */
export function firstLine(text: string): string {
  return (text.split(/\r?\n/, 1)[0] ?? '').trim()
}

/** The lines with repeats left out, in first-seen order. */
export function unique(lines: readonly string[]): string[] {
  return [...new Set(lines)]
}

/** The path with the user's home shown as "~", when it is inside it. */
export function shownPath(file: string, userHome: string): string {
  const full = path.resolve(file)
  const base = path.resolve(userHome)
  if (full === base) {
    return '~'
  }
  const prefix = base.endsWith(path.sep) ? base : base + path.sep
  return full.startsWith(prefix) ? `~${path.sep}${full.slice(prefix.length)}` : full
}
