// Marker text: <!-- hydraloop:<kind> key=value ... -->. writeMarker turns a marker into
// text, parseMarkers finds every marker in a comment body. The kinds and fields are in
// kinds.ts (HL-209, D-018). The old hk-loop: and runner: markers map through legacy.ts
// (HL-211). The latest marker of a kind in a comment list is in query.ts (HL-212). A marker
// in a quote line or a code fence is skipped (HL-2011).
//
// Pure: no I/O, no clock.

import {
  isMarkerKind,
  markerFields,
  type Marker,
  type MarkerField,
  type MarkerFieldType,
  type MarkerKind,
  type ParsedMarker,
} from './kinds.js'
import { LEGACY_PREFIXES, LEGACY_RUN, legacyKind } from './legacy.js'

/** The fields writeMarker takes for a kind: all of Marker<K> but kind. */
export type MarkerInput<K extends MarkerKind = MarkerKind> = K extends MarkerKind
  ? Omit<Marker<K>, 'kind'>
  : never

export interface ParseMarkersOptions {
  /** Gets one line per marker skipped and per field dropped or ignored. Default: off. */
  debug?: (line: string) => void
}

/** The most characters (UTF-16 code units) between the kind and -->, spaces included. */
const MAX_FIELDS_LENGTH = 1024

/**
 * The marker frame: <!--, optional whitespace, the prefix (hydraloop:, or an old hk-loop: or
 * runner:, lower case), the kind, then whitespace and the fields part (at most 1024 characters,
 * no <!--, --> or --!>), then the first -->. A browser also ends a comment at --!>, so a frame
 * that holds one is not a marker. No u flag, so lengths are UTF-16 code units, as in writeMarker.
 * The old prefixes come from LEGACY_PREFIXES in legacy.ts, so any prefix but hydraloop is old.
 */
const FRAME = new RegExp(
  String.raw`<!--\s*(hydraloop|${LEGACY_PREFIXES.join('|')}):([A-Za-z0-9_-]{1,64})(?=\s|-->)((?:(?!<!--|-->|--!>)[\s\S]){0,1024}?)-->`,
  'g',
)

/** One key and its =, read at a given place (sticky). */
const KEY = /([a-z][a-z0-9_-]{0,63})=/y
const SPACE = /\s/
const HEX4 = /^[0-9A-Fa-f]{4}$/

/** A value written bare: one or more of these characters. */
const BARE = /^[A-Za-z0-9._:@+,/-]+$/

const RUN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/
const COUNT = /^[1-9][0-9]*$/
/** The rule of login in src/core/config/kinds.ts, copied so this module needs no zod. */
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/
const DECISION = /^D-[0-9]{3,6}$/

/**
 * True for a run ID the marker run field takes: a string of 1 to 64 of A-Z a-z 0-9 . _ -,
 * starting with a letter or digit. The run field rule, the old-marker run check and
 * HYDRALOOP_RUN_ID (run-id.ts) all use it.
 */
export function isRunId(value: unknown): value is string {
  return typeof value === 'string' && RUN.test(value)
}

/**
 * True for a UTC time in the strict pattern that is also a real time (no Feb 30, hour 24, second
 * 60), such as 2026-11-30T04:12:00Z or 2026-11-30T04:12:00.500Z. Any value that is not a string,
 * a String object too, gives false. The marker at field and a comment's created_at (query.ts) use it.
 */
export function isMarkerTime(text: string): boolean {
  if (typeof text !== 'string' || !TIME.test(text)) {
    return false
  }
  const date = new Date(text)
  if (Number.isNaN(date.getTime())) {
    return false
  }
  const full = text.length === 20 ? `${text.slice(0, 19)}.000Z` : text
  return date.toISOString() === full
}

/** True for a list of one or more decision numbers, none twice. */
function isDecisionList(items: readonly unknown[]): items is readonly string[] {
  return (
    items.length >= 1 &&
    items.every((item) => typeof item === 'string' && DECISION.test(item)) &&
    new Set(items).size === items.length
  )
}

interface ValueRule {
  /** The text for a value, or null when the value breaks the rule. */
  write(value: unknown, field: MarkerField): string | null
  /** The value for a text, or undefined when the text breaks the rule. */
  read(text: string, field: MarkerField): unknown
}

/** A rule for a field whose value is its text. */
function textRule(test: (text: string, field: MarkerField) => boolean): ValueRule {
  return {
    write: (value, field) => (typeof value === 'string' && test(value, field) ? value : null),
    read: (text, field) => (test(text, field) ? text : undefined),
  }
}

/** One rule per field type, the same for write and read. */
const RULES: Readonly<Record<MarkerFieldType, ValueRule>> = {
  run: textRule((text) => isRunId(text)),
  time: textRule(isMarkerTime),
  choice: textRule((text, field) => field.values !== undefined && field.values.includes(text)),
  login: textRule((text) => LOGIN.test(text)),
  count: {
    write: (value) =>
      typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 ? String(value) : null,
    read: (text) => {
      if (!COUNT.test(text)) {
        return undefined
      }
      const value = Number(text)
      return value <= Number.MAX_SAFE_INTEGER ? value : undefined
    },
  },
  decisions: {
    write: (value) => {
      if (!Array.isArray(value)) {
        return null
      }
      const items: unknown[] = [...(value as unknown[])]
      return isDecisionList(items) ? items.join(',') : null
    },
    read: (text) => {
      const items = text.split(',')
      return isDecisionList(items) ? Object.freeze(items) : undefined
    },
  },
}

/**
 * One value as marker text. A value of one or more of A-Z a-z 0-9 . _ : @ + , / - is written
 * as is. Any other, the empty string too, is quoted: \ as \\, " as \", line feed, carriage
 * return and tab as \n, \r and \t, and <, >, U+0000 to U+001F, U+007F, U+2028 and U+2029 as
 * \u and 4 lower-case hex digits. So a value never holds < or >, and never opens or ends an
 * HTML comment. A value that is not a string throws a TypeError.
 */
export function encodeMarkerValue(value: string): string {
  if (typeof value !== 'string') {
    throw new TypeError('marker value must be text')
  }
  if (BARE.test(value)) {
    return value
  }
  let out = '"'
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0
    if (ch === '\\') {
      out += '\\\\'
    } else if (ch === '"') {
      out += '\\"'
    } else if (ch === '\n') {
      out += '\\n'
    } else if (ch === '\r') {
      out += '\\r'
    } else if (ch === '\t') {
      out += '\\t'
    } else if (
      ch === '<' ||
      ch === '>' ||
      code < 0x20 ||
      code === 0x7f ||
      code === 0x2028 ||
      code === 0x2029
    ) {
      out += `\\u${code.toString(16).padStart(4, '0')}`
    } else {
      out += ch
    }
  }
  return `${out}"`
}

/** The simple escapes a quoted value takes, besides \u. */
const ESCAPES: ReadonlyMap<string, string> = new Map([
  ['\\', '\\'],
  ['"', '"'],
  ['n', '\n'],
  ['r', '\r'],
  ['t', '\t'],
])

/**
 * The key=value parser: the fields part of a marker into raw text values, keyed in a Map.
 * Read left to right: whitespace, then key=, then a quoted value (when the next character is ")
 * or a bare value up to whitespace or the end. Null for an item with no =, a bad key, an
 * unclosed quote, an unknown escape, a \u without 4 hex digits, text right after a closing
 * quote, a " inside a bare value, or a key that comes twice.
 */
export function splitMarkerFields(text: string): ReadonlyMap<string, string> | null {
  if (typeof text !== 'string') {
    return null
  }
  const fields = new Map<string, string>()
  const end = text.length
  let at = 0
  for (;;) {
    while (at < end && SPACE.test(text.charAt(at))) {
      at += 1
    }
    if (at >= end) {
      return fields
    }
    KEY.lastIndex = at
    const key = KEY.exec(text)?.[1]
    if (key === undefined) {
      return null
    }
    at = KEY.lastIndex
    let value = ''
    if (text.charAt(at) === '"') {
      at += 1
      for (;;) {
        if (at >= end) {
          return null
        }
        const ch = text.charAt(at)
        if (ch === '"') {
          at += 1
          break
        }
        if (ch !== '\\') {
          value += ch
          at += 1
          continue
        }
        const escape = text.charAt(at + 1)
        const simple = ESCAPES.get(escape)
        if (simple !== undefined) {
          value += simple
          at += 2
        } else if (escape === 'u' && HEX4.test(text.slice(at + 2, at + 6))) {
          value += String.fromCharCode(Number.parseInt(text.slice(at + 2, at + 6), 16))
          at += 6
        } else {
          return null
        }
      }
      if (at < end && !SPACE.test(text.charAt(at))) {
        return null
      }
    } else {
      const start = at
      while (at < end && !SPACE.test(text.charAt(at))) {
        if (text.charAt(at) === '"') {
          return null
        }
        at += 1
      }
      value = text.slice(start, at)
    }
    if (fields.has(key)) {
      return null
    }
    fields.set(key, value)
  }
}

/** True for a non-null object, not an array, whose prototype is Object.prototype or null. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/**
 * One marker as text: <!-- hydraloop:<kind> run=... at=... <own fields> -->, on one line, the
 * own fields in MARKER_TABLE order, an optional field left out when its key is missing or holds
 * undefined. Never reads the clock: the caller gives at.
 * Throws a TypeError with a fixed message, which names only the kind and the field, on: a value
 * that is not a kind, fields that are not a plain object, an unknown field, a kind key that does
 * not match, a required field missing, a value that breaks its rule, or a fields part over 1024
 * characters.
 */
export function writeMarker<K extends MarkerKind>(kind: K, fields: MarkerInput<K>): string {
  if (!isMarkerKind(kind)) {
    throw new TypeError('not a marker kind')
  }
  const given: unknown = fields
  if (!isPlainObject(given)) {
    throw new TypeError('marker fields must be an object')
  }
  const known = markerFields(kind)
  const names = new Set(known.map((field) => field.name))
  // Each value is read once; the checks and the text use that copy.
  const values = new Map<string, unknown>()
  for (const key of Object.keys(given)) {
    const value = given[key]
    if (key === 'kind') {
      if (value !== kind) {
        throw new TypeError('marker kind does not match')
      }
      continue
    }
    if (!names.has(key)) {
      throw new TypeError(`unknown marker field for ${kind}`)
    }
    values.set(key, value)
  }
  for (const field of known) {
    if (field.required && values.get(field.name) === undefined) {
      throw new TypeError(`${kind} marker needs ${field.name}`)
    }
  }
  const parts: string[] = []
  for (const field of known) {
    const value = values.get(field.name)
    if (value === undefined) {
      continue
    }
    const text = RULES[field.type].write(value, field)
    if (text === null) {
      throw new TypeError(`${kind} marker field ${field.name} is not valid`)
    }
    parts.push(`${field.name}=${encodeMarkerValue(text)}`)
  }
  const body = ` ${parts.join(' ')} `
  if (body.length > MAX_FIELDS_LENGTH) {
    throw new TypeError(`${kind} marker is too long`)
  }
  return `<!-- hydraloop:${kind}${body}-->`
}

/**
 * One frame into a marker, or null when it is skipped. Logs each skip, drop and ignored key.
 * An old frame (any prefix but hydraloop) maps its kind through legacyKind, needs no run, and
 * gets legacy: true.
 */
function readFrame(
  prefix: string,
  kindText: string,
  fieldsText: string,
  log: (line: string) => void,
): ParsedMarker | null {
  const legacy = prefix !== 'hydraloop'
  let kind: MarkerKind
  if (legacy) {
    const mapped = legacyKind(kindText)
    if (mapped === null) {
      log(`marker skipped: unknown old kind ${prefix}:${kindText}`)
      return null
    }
    kind = mapped
  } else if (isMarkerKind(kindText)) {
    kind = kindText
  } else {
    log(`marker skipped: unknown kind ${kindText}`)
    return null
  }
  const raw = splitMarkerFields(fieldsText)
  if (raw === null) {
    log(
      legacy
        ? `marker skipped: old ${prefix}:${kindText} fields do not parse`
        : `marker skipped: ${kind} fields do not parse`,
    )
    return null
  }
  const given = raw.get('run')
  const hasRun = isRunId(given)
  if (!hasRun && !legacy) {
    log(`marker skipped: ${kind} has no valid run`)
    return null
  }
  if (!hasRun && given !== undefined) {
    log(`marker field dropped: ${kind} run is not valid`)
  }
  const run = hasRun ? given : LEGACY_RUN
  const known = markerFields(kind)
  const byName = new Map(known.map((field) => [field.name, field]))
  const kept = new Map<string, unknown>()
  // In text order, so the debug lines follow the text.
  for (const [key, text] of raw) {
    const field = byName.get(key)
    if (field === undefined) {
      log(`marker key ignored: ${kind} ${key}`)
      continue
    }
    if (key === 'run') {
      continue
    }
    const value = RULES[field.type].read(text, field)
    if (value === undefined) {
      log(`marker field dropped: ${kind} ${key} is not valid`)
      continue
    }
    kept.set(key, value)
  }
  // In MARKER_TABLE order. Keys come from the table, never from the text.
  const marker: Record<string, unknown> = { kind, run }
  for (const field of known) {
    if (kept.has(field.name)) {
      marker[field.name] = kept.get(field.name)
    }
  }
  if (legacy) {
    marker.legacy = true
  }
  return Object.freeze(marker) as unknown as ParsedMarker
}

/** The kind of a line for the marker skip: in a fenced code block, a quote line, or neither. */
type LineKind = 'fence' | 'quote' | 'plain'

interface LineInfo {
  /** Where the line starts in the body. */
  readonly start: number
  readonly kind: LineKind
}

/** A line end: \r\n, \n or a lone \r. */
const LINE_END = /\r\n|\r|\n/g
/** A quote line: spaces or tabs, then >. */
const QUOTE_LINE = /^[ \t]*>/
/** A fence opener: 0 to 3 spaces, then the whole run of 3 or more backticks or tildes. */
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/

/**
 * True when a line closes a fence of `size` or more of `mark`: 0 to 3 spaces, the run, then only
 * spaces or tabs. Read by hand, so no regex is built from text.
 */
function closesFence(line: string, mark: string, size: number): boolean {
  let at = 0
  while (at < 3 && line.charAt(at) === ' ') {
    at += 1
  }
  const runStart = at
  while (line.charAt(at) === mark) {
    at += 1
  }
  if (at - runStart < size) {
    return false
  }
  for (; at < line.length; at += 1) {
    const ch = line.charAt(at)
    if (ch !== ' ' && ch !== '\t') {
      return false
    }
  }
  return true
}

/**
 * Each line of a body with its start and kind, in one pass. A fence runs from its opener to its
 * closer, both included, or to the end of the body. A quote line is any other line that starts
 * with spaces or tabs and then >.
 */
function lineKinds(text: string): LineInfo[] {
  const lines: LineInfo[] = []
  let fence: { mark: string; size: number } | null = null
  let start = 0
  const visit = (end: number): void => {
    const line = text.slice(start, end)
    if (fence !== null) {
      lines.push({ start, kind: 'fence' })
      if (closesFence(line, fence.mark, fence.size)) {
        fence = null
      }
      return
    }
    if (QUOTE_LINE.test(line)) {
      lines.push({ start, kind: 'quote' })
      return
    }
    const open = FENCE_OPEN.exec(line)
    const run = open?.[1]
    if (open !== null && run !== undefined) {
      const mark = run.charAt(0)
      if (mark !== '`' || !line.slice(open[0].length).includes('`')) {
        fence = { mark, size: run.length }
        lines.push({ start, kind: 'fence' })
        return
      }
    }
    lines.push({ start, kind: 'plain' })
  }
  for (const end of text.matchAll(LINE_END)) {
    visit(end.index)
    start = end.index + end[0].length
  }
  visit(text.length)
  return lines
}

/**
 * Every marker in a comment body, in text order, each a frozen object: kind and run, then each
 * kept field in MARKER_TABLE order. An old hk-loop: or runner: marker maps its kind through
 * legacy.ts, takes LEGACY_RUN when it has no valid run, and ends with legacy: true; an old kind
 * not in the table is skipped. Skips an unknown kind, a marker whose fields do not parse and
 * a marker with no valid run; drops any other field that breaks its rule; ignores unknown keys.
 * A marker whose <!-- sits on a quote line or in a fenced code block is skipped first, with only
 * the line "marker skipped: in a quote line" or "marker skipped: in a code fence" (HL-2011).
 * Each of these gives one debug line when options.debug is a function. Never throws: text that is
 * not a string gives [], and a debug hook that throws is ignored.
 */
export function parseMarkers(text: string, options?: ParseMarkersOptions): ParsedMarker[] {
  const markers: ParsedMarker[] = []
  let debug: ((line: string) => void) | undefined
  try {
    const hook: unknown =
      typeof options === 'object' && options !== null
        ? (options as { debug?: unknown }).debug
        : undefined
    if (typeof hook === 'function') {
      debug = hook as (line: string) => void
    }
  } catch {
    debug = undefined
  }
  const log = (line: string): void => {
    if (debug === undefined) {
      return
    }
    try {
      Reflect.apply(debug, undefined, [line])
    } catch {
      // A debug hook that throws changes nothing.
    }
  }
  try {
    if (typeof text !== 'string') {
      return markers
    }
    const lines = lineKinds(text)
    let line = 0
    for (const match of text.matchAll(FRAME)) {
      // Matches come in text order, so the line index only moves forward.
      while (line + 1 < lines.length && (lines[line + 1]?.start ?? Infinity) <= match.index) {
        line += 1
      }
      const kind = lines[line]?.kind
      if (kind === 'fence') {
        log('marker skipped: in a code fence')
        continue
      }
      if (kind === 'quote') {
        log('marker skipped: in a quote line')
        continue
      }
      const marker = readFrame(match[1] ?? '', match[2] ?? '', match[3] ?? '', log)
      if (marker !== null) {
        markers.push(marker)
      }
    }
  } catch {
    // Never throws: keep the markers found so far.
  }
  return markers
}
