// The token scan: scanSecrets finds common token shapes in lines of text, and addedLines reads
// the added lines of a git diff. hydraloop push runs both on the branch before it pushes.
//
// It guards against mistakes; it is not a secret scanner. It does not see other providers, AWS
// ASIA keys, a secret next to a name without key or token, a Bearer header, base64 secrets, a
// token split across lines or built by code, or a token whose body reads as a placeholder.
// The rules are in .hydraloop/specs/HL-216/spec.md.

/** The kind of token a finding looks like. */
export type SecretKind = 'github-token' | 'sk-key' | 'slack-token' | 'aws-key' | 'named-hex'

/** One line of a file, numbered from 1. */
export interface ScanLine {
  line: number
  text: string
}

/** The lines of one file to scan. */
export interface ScanFile {
  path: string
  lines: readonly ScanLine[]
}

/** One line that holds what looks like a real token. It never holds the token text. */
export interface SecretFinding {
  readonly path: string
  readonly line: number
  readonly kind: SecretKind
}

const SCAN_USAGE = 'scanSecrets needs a list of files, each { path, lines: [{ line, text }] }.'
const DIFF_USAGE = 'addedLines needs the diff text as a string.'
const HEADER_USAGE = 'diffHeaderLines needs the diff text as a string.'

/** A shape: a global regex whose group 1 is the body, and an extra rule on the body. */
interface Shape {
  kind: SecretKind
  regex: RegExp
  extra?: (body: string) => boolean
}

const HAS_DIGIT = /[0-9]/
const HAS_LETTER = /[A-Za-z]/

/** Shapes 1 to 5 of the spec, in table order. Each run has no upper bound, so a match takes the
 * whole run and the next search starts after it: the scan stays linear. */
const SHAPES: readonly Shape[] = [
  { kind: 'github-token', regex: /(?<![A-Za-z0-9])gh[pousr]_([A-Za-z0-9]+)/g, extra: atLeast(36) },
  {
    kind: 'github-token',
    regex: /(?<![A-Za-z0-9])github_pat_([A-Za-z0-9_]+)/g,
    extra: atLeast(22),
  },
  {
    kind: 'sk-key',
    regex: /(?<![A-Za-z0-9])sk-([A-Za-z0-9_-]+)/g,
    extra: (body) => body.length >= 20 && HAS_LETTER.test(body) && HAS_DIGIT.test(body),
  },
  {
    kind: 'slack-token',
    regex: /(?<![A-Za-z0-9])xox[abposr]-([A-Za-z0-9-]+)/g,
    extra: (body) => body.length >= 10 && HAS_DIGIT.test(body),
  },
  { kind: 'aws-key', regex: /(?<![A-Za-z0-9])AKIA([0-9A-Z]{16})(?![A-Za-z0-9])/g },
]

function atLeast(n: number): (body: string) => boolean {
  return (body) => body.length >= n
}

/** Shape 6: a run of hex digits with no letter or digit on either side. */
const HEX_RUN = /(?<![A-Za-z0-9])[0-9a-fA-F]+(?![A-Za-z0-9])/g
/** How far back the name of shape 6 may start. */
const NAME_WINDOW = 64
/** The name and its assignment, at the end of the window before a hex run. */
const NAME_BEFORE =
  /(?:^|[^A-Za-z0-9_.-])[A-Za-z0-9_.-]*(?:key|token)[A-Za-z0-9_.-]*["']? *(?:=>|=|:) *["']?$/i

const PLACEHOLDER_WORDS: readonly string[] = [
  'xxxx',
  'your',
  'example',
  'placeholder',
  'changeme',
  'redacted',
]

/** True when the body reads as a placeholder. */
function isPlaceholder(body: string): boolean {
  const lower = body.toLowerCase()
  if (new Set(lower).size <= 4) return true
  return PLACEHOLDER_WORDS.some((word) => lower.includes(word))
}

/** The first shape in table order that hits the text, or undefined. */
function kindOf(text: string): SecretKind | undefined {
  for (const shape of SHAPES) {
    shape.regex.lastIndex = 0
    for (let m = shape.regex.exec(text); m !== null; m = shape.regex.exec(text)) {
      const body = m[1] ?? ''
      if ((shape.extra === undefined || shape.extra(body)) && !isPlaceholder(body)) {
        return shape.kind
      }
    }
  }
  HEX_RUN.lastIndex = 0
  for (let m = HEX_RUN.exec(text); m !== null; m = HEX_RUN.exec(text)) {
    const body = m[0]
    if (body.length < 32 || isPlaceholder(body)) continue
    const before = text.slice(Math.max(0, m.index - NAME_WINDOW), m.index)
    if (NAME_BEFORE.test(before)) return 'named-hex'
  }
  return undefined
}

/** Reads the files into plain values, or throws the fixed TypeError. */
function readFiles(files: unknown): ScanFile[] {
  try {
    if (!Array.isArray(files)) throw new Error()
    const out: ScanFile[] = []
    for (const file of files as unknown[]) {
      if (typeof file !== 'object' || file === null) throw new Error()
      const { path, lines } = file as { path: unknown; lines: unknown }
      if (typeof path !== 'string' || !Array.isArray(lines)) throw new Error()
      const read: ScanLine[] = []
      for (const item of lines as unknown[]) {
        if (typeof item !== 'object' || item === null) throw new Error()
        const { line, text } = item as { line: unknown; text: unknown }
        if (typeof line !== 'number' || !Number.isInteger(line) || line < 1) throw new Error()
        if (typeof text !== 'string') throw new Error()
        read.push({ line, text })
      }
      out.push({ path, lines: read })
    }
    return out
  } catch {
    throw new TypeError(SCAN_USAGE)
  }
}

/** Finds lines that hold what looks like a real token: at most one finding per line, in input order. */
export function scanSecrets(files: readonly ScanFile[]): readonly SecretFinding[] {
  const findings: SecretFinding[] = []
  for (const file of readFiles(files)) {
    for (const { line, text } of file.lines) {
      const kind = kindOf(text)
      if (kind !== undefined) findings.push(Object.freeze({ path: file.path, line, kind }))
    }
  }
  return Object.freeze(findings)
}

const HUNK = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/

/** The path a `+++ ` header names, or undefined for /dev/null. */
function headerPath(name: string): string | undefined {
  const plain = name.endsWith('\t') ? name.slice(0, -1) : name
  if (plain === '/dev/null') return undefined
  if (plain.startsWith('b/')) return plain.slice(2)
  if (plain.startsWith('"b/')) return `"${plain.slice(3)}`
  return plain
}

/** The lines of a unified git diff outside every hunk: the headers, which name the files. */
export function diffHeaderLines(diff: string): readonly string[] {
  if (typeof diff !== 'string') throw new TypeError(HEADER_USAGE)
  const headers: string[] = []
  let oldLeft = 0
  let newLeft = 0
  for (const raw of diff.split('\n')) {
    const text = raw.endsWith('\r') ? raw.slice(0, -1) : raw
    if (oldLeft > 0 || newLeft > 0) {
      const first = text.charAt(0)
      if (first === '+') {
        newLeft -= 1
        continue
      }
      if (first === '-') {
        oldLeft -= 1
        continue
      }
      if (first === ' ' || text === '') {
        oldLeft -= 1
        newLeft -= 1
        continue
      }
      if (first === '\\') continue
      oldLeft = 0
      newLeft = 0
    }
    const hunk = HUNK.exec(text)
    if (hunk !== null) {
      oldLeft = hunk[1] === undefined ? 1 : Number(hunk[1])
      newLeft = hunk[3] === undefined ? 1 : Number(hunk[3])
      continue
    }
    if (text !== '') headers.push(text)
  }
  return Object.freeze(headers)
}

/** Reads the added lines of a unified git diff, per new path, in diff order. */
export function addedLines(diff: string): readonly ScanFile[] {
  if (typeof diff !== 'string') throw new TypeError(DIFF_USAGE)
  const files: ScanFile[] = []
  let path: string | undefined
  let current: ScanLine[] | undefined
  let oldLeft = 0
  let newLeft = 0
  let next = 0
  for (const raw of diff.split('\n')) {
    const text = raw.endsWith('\r') ? raw.slice(0, -1) : raw
    if (oldLeft > 0 || newLeft > 0) {
      const first = text.charAt(0)
      if (first === '+') {
        if (current !== undefined) current.push({ line: next, text: text.slice(1) })
        next += 1
        newLeft -= 1
        continue
      }
      if (first === '-') {
        oldLeft -= 1
        continue
      }
      // git prints a blank context line as an empty line with diff.suppressBlankEmpty.
      if (first === ' ' || text === '') {
        oldLeft -= 1
        newLeft -= 1
        next += 1
        continue
      }
      if (first === '\\') continue
      oldLeft = 0
      newLeft = 0
    }
    if (text.startsWith('+++ ')) {
      path = headerPath(text.slice(4))
      current = undefined
      continue
    }
    const hunk = HUNK.exec(text)
    if (hunk !== null) {
      oldLeft = hunk[1] === undefined ? 1 : Number(hunk[1])
      next = Number(hunk[2])
      newLeft = hunk[3] === undefined ? 1 : Number(hunk[3])
      if (path !== undefined && current === undefined) {
        current = []
        files.push({ path, lines: current })
      }
      continue
    }
    if (text.startsWith('diff --git ')) {
      path = undefined
      current = undefined
    }
  }
  return files.filter((file) => file.lines.length > 0)
}
