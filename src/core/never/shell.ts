// The small shell word splitter for the never-rules checker (HL-214). It turns one command
// line into simple commands, each a list of words, so each rule reads plain words.
//
// shell-quote does the word split: quotes, escapes and operators. A pre-pass fills its gaps:
// it splits on an unquoted newline, drops comments and heredoc bodies (but cuts out the $( )
// and backticks of an unquoted one), keeps a # inside a word, reads $'...' quotes, tells
// arithmetic from a subshell, and reads $( ) and backticks as their own command, also inside
// double quotes. A post-pass splits on the control operators, drops redirections, and unwraps
// shell words, NAME=value words and wrapper commands. Text after sh -c, eval and env -S is
// split again; substitutions and nested text go at most 3 levels deep. Every scan is linear.
//
// It reads text only and never throws on a string. It guards against mistakes: it does not
// expand variables, run substitutions, or follow aliases and scripts.

import parse from 'shell-quote/parse.js'

/** One simple command: its leading NAME=value pairs, and its words after the unwrap. */
export interface SimpleCommand {
  readonly assigns: ReadonlyMap<string, string>
  readonly words: readonly string[]
}

/** How deep text after sh -c or eval is split again. */
export const MAX_NESTING = 3

/** Operators that end a simple command. */
const SPLIT_OPS: ReadonlySet<string> = new Set([
  '&&',
  '||',
  ';',
  '|',
  '|&',
  '&',
  ';;',
  ';&',
  ';;&',
  '(',
  ')',
  '<(',
  '>(',
])

/** Redirections: dropped with the word after them. */
const REDIRECT_OPS: ReadonlySet<string> = new Set([
  '<',
  '>',
  '>>',
  '>|',
  '<>',
  '<&',
  '>&',
  '&>',
  '&>>',
  '<<',
  '<<-',
  '<<<',
])

/** Shell words dropped at the start of a command. */
const SHELL_WORDS: ReadonlySet<string> = new Set([
  '!',
  '{',
  '}',
  'if',
  'then',
  'elif',
  'else',
  'fi',
  'do',
  'done',
  'while',
  'until',
  'coproc',
])

/** Wrapper commands, each with the options that take a next word. */
const WRAPPERS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['env', new Set(['-u', '--unset', '-C', '--chdir', '-S', '--split-string'])],
  ['command', new Set<string>()],
  ['exec', new Set(['-a'])],
  ['nohup', new Set<string>()],
  ['time', new Set(['-f', '-o', '--format', '--output'])],
  ['nice', new Set(['-n', '--adjustment'])],
  ['timeout', new Set(['-s', '-k', '--signal', '--kill-after'])],
  [
    'sudo',
    new Set(['-u', '-g', '-h', '-p', '-C', '-D', '--user', '--group', '--host', '--prompt']),
  ],
  [
    'xargs',
    new Set([
      '-I',
      '-n',
      '-P',
      '-L',
      '-d',
      '-E',
      '-s',
      '-a',
      '--max-args',
      '--max-procs',
      '--max-lines',
      '--max-chars',
      '--delimiter',
      '--arg-file',
      '--process-slot-var',
    ]),
  ],
  ['doas', new Set(['-u', '-C'])],
  ['stdbuf', new Set(['-i', '-o', '-e'])],
])

/** Shells whose -c text is a command. */
const SHELLS: ReadonlySet<string> = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh'])

const NAME_VALUE = /^[A-Za-z_][A-Za-z0-9_]*=/

interface Heredoc {
  readonly word: string
  readonly tabs: boolean
  /** The word had a quote or `\`, so the body is plain text. Else bash runs its substitutions. */
  readonly quoted: boolean
}

/** Pre-passed text, and the inside of each substitution, cut out. */
export interface PrePassed {
  readonly text: string
  readonly subs: readonly string[]
}

/** The word left where a substitution was cut out. It holds `$`, so it is unknown. */
export const SUBST_WORD = '$SUBST'

function isBlank(c: string): boolean {
  return c === ' ' || c === '\t'
}

/** True for a char after which a # starts a comment. */
function endsWord(c: string): boolean {
  return c === '' || isBlank(c) || c === ';' || c === '&' || c === '|' || c === '(' || c === ')'
}

/**
 * Where a substitution that starts at `from` ends: the index of its closing `)` (or backtick),
 * or `limit` (the text length by default) when it has none before it. Quotes, escapes,
 * comments, heredoc bodies and nested
 * substitutions inside it are skipped, so a `)` in them does not end it. One scan with its own
 * stack, so deep nesting cannot overflow the call stack.
 */
function findClose(
  text: string,
  from: number,
  backtick: boolean,
  state: ScanState,
  limit: number = text.length,
): number {
  const n = limit
  const stack: ('paren' | 'tick' | 'double')[] = [backtick ? 'tick' : 'paren']
  const heredocs: Heredoc[] = []
  let prev = ' '
  let i = from
  while (i < n) {
    const top = stack[stack.length - 1]
    const c = text[i]
    const next = i + 1 < n ? text[i + 1] : ''
    if (c === '\\') {
      i += 2
      prev = 'x'
      continue
    }
    if (top === 'tick') {
      if (c === '`') {
        stack.pop()
        if (stack.length === 0) return i
      }
      i += 1
      continue
    }
    if (top === 'double') {
      if (c === '"') stack.pop()
      else if (c === '$' && next === '(') {
        stack.push('paren')
        i += 2
        prev = ' '
        continue
      } else if (c === '`') stack.push('tick')
      i += 1
      prev = c
      continue
    }
    if (c === '$' && next === "'") {
      i = ansiEnd(text, i)
      prev = "'"
      continue
    }
    if (c === "'") {
      const close = text.indexOf("'", i + 1)
      i = close < 0 ? n : close + 1
      prev = "'"
      continue
    }
    if (c === '"') {
      stack.push('double')
      i += 1
      prev = c
      continue
    }
    if (c === '`') {
      stack.push('tick')
      i += 1
      continue
    }
    if (c === '#' && endsWord(prev)) {
      while (i < n && text[i] !== '\n') i += 1
      continue
    }
    if (c === '\n') {
      i += 1
      prev = ' '
      if (heredocs.length > 0) {
        i = skipHeredocs(text, i, heredocs, true, state)
        heredocs.length = 0
      }
      continue
    }
    if (c === '<' && next === '<' && text[i + 2] === '<') {
      // A here-string, not a heredoc.
      i += 3
      prev = ' '
      continue
    }
    if (c === '<' && next === '<') {
      const read = readHeredocWord(text, i + 2)
      if (read !== null) {
        heredocs.push({ word: read.word, tabs: read.tabs, quoted: read.quoted })
        i = read.end
        prev = ' '
        continue
      }
    }
    if (c === '(') stack.push('paren')
    if (c === ')') {
      stack.pop()
      if (stack.length === 0) return i
    }
    prev = c
    i += 1
  }
  return n
}

/**
 * The matching `)` of each `(`, or -1, in one pass with a stack. Single-quoted text and
 * escaped chars are skipped; double-quoted text is not, since `$((` works inside it. Used to
 * tell arithmetic `$(( ))` and `(( ))` from a substitution or subshell
 * that starts with `(`, as bash does, in linear time.
 */
function parenMatches(text: string): Int32Array {
  const match = new Int32Array(text.length).fill(-1)
  const open: number[] = []
  let inDouble = false
  let i = 0
  while (i < text.length) {
    const c = text[i]
    if (c === '\\') {
      i += 2
      continue
    }
    if (c === '"') inDouble = !inDouble
    if (c === '$' && text[i + 1] === "'" && !inDouble) {
      i = ansiEnd(text, i)
      continue
    }
    if (c === "'" && !inDouble) {
      const close = text.indexOf("'", i + 1)
      i = close < 0 ? text.length : close + 1
      continue
    }
    if (c === '(') open.push(i)
    if (c === ')' && open.length > 0) match[open.pop() as number] = i
    i += 1
  }
  return match
}

/**
 * Where arithmetic whose two `(` are at `a` and `a + 1` ends: the index after its `))`, or -1
 * when the inner `(` does not close right before the outer one, so it is not arithmetic.
 */
function arithEnd(match: Int32Array, a: number): number {
  const inner = match[a + 1]
  const outer = match[a]
  return inner >= 0 && outer === inner + 1 ? outer + 1 : -1
}

/**
 * The text made ready for shell-quote, in one scan: each unquoted newline made `;`, each
 * backslash-newline removed, each comment and heredoc body dropped, each # inside a word
 * escaped, each `$((` arithmetic made one unknown word, and each substitution (`$( )`, a
 * backtick pair, `<( )`, `>( )`) cut out into `subs` with SUBST_WORD left in its place.
 */
export function prePass(text: string): PrePassed {
  let out = ''
  const subs: string[] = []
  const heredocs: Heredoc[] = []
  let inDouble = false
  let prev = ''
  let i = 0
  const n = text.length
  const match = parenMatches(text)
  const state: ScanState = { heredocMiss: false }
  // A substitution inside arithmetic or an unquoted heredoc body is still a command: cut it
  // out of [from, to), never past `to`, then drop the rest. Escapes are skipped, and single
  // quotes too when `quotes` is set (in arithmetic; in a heredoc body they are plain text).
  const liftFrom = (from: number, to: number, quotes: boolean): void => {
    let j = from
    while (j < to) {
      const c = text[j]
      if (c === '\\') {
        j += 2
      } else if (quotes && c === "'") {
        const close = text.indexOf("'", j + 1)
        j = close < 0 || close >= to ? to : close + 1
      } else if (c === '$' && text[j + 1] === '(' && text[j + 2] !== '(') {
        const close = findClose(text, j + 2, false, state, to)
        subs.push(text.slice(j + 2, Math.min(close, to)))
        j = close + 1
      } else if (c === '`') {
        const close = findClose(text, j + 1, true, state, to)
        subs.push(text.slice(j + 1, Math.min(close, to)))
        j = close + 1
      } else {
        j += 1
      }
    }
  }
  const cut = (inner: number, backtick: boolean): void => {
    const close = findClose(text, inner, backtick, state)
    subs.push(text.slice(inner, close))
    out += SUBST_WORD
    i = close + 1
    prev = 'x'
  }
  while (i < n) {
    const c = text[i]
    const next = i + 1 < n ? text[i + 1] : ''
    if (c === '\\') {
      if (next === '\n') {
        i += 2
        continue
      }
      out += c + next
      i += 2
      prev = 'x'
      continue
    }
    if (c === '$' && next === '(' && text[i + 2] === '(') {
      const end = arithEnd(match, i + 1)
      if (end >= 0) {
        liftFrom(i + 3, end - 2, true)
        out += '$ARITH'
        i = end
        prev = 'x'
        continue
      }
      // Not closed by `))`: the shell reads it as a substitution that holds a subshell.
    }
    if (c === '$' && next === '(') {
      cut(i + 2, false)
      continue
    }
    if (c === '`') {
      cut(i + 1, true)
      continue
    }
    if (inDouble) {
      if (c === '"') inDouble = false
      out += c
      i += 1
      prev = c
      continue
    }
    if ((c === '<' || c === '>') && next === '(') {
      cut(i + 2, false)
      continue
    }
    if (c === '$' && next === "'") {
      // A `$'...'` quote, where `\` escapes the next char: written as a double-quoted word.
      const end = ansiEnd(text, i)
      out += ansiAsDouble(text.slice(i, end))
      i = end
      prev = "'"
      continue
    }
    if (c === "'") {
      const close = text.indexOf("'", i + 1)
      const end = close < 0 ? n : close + 1
      out += text.slice(i, end)
      i = end
      prev = "'"
      continue
    }
    if (c === '"') {
      inDouble = true
      out += c
      i += 1
      prev = c
      continue
    }
    if (c === '#') {
      if (endsWord(prev)) {
        while (i < n && text[i] !== '\n') i += 1
        continue
      }
      out += '\\#'
      i += 1
      continue
    }
    if (c === '\n') {
      out += ' ; '
      i += 1
      prev = ' '
      if (heredocs.length > 0) {
        i = skipHeredocs(text, i, heredocs, false, state, (from, to) => {
          liftFrom(from, to, false)
        })
        heredocs.length = 0
      }
      continue
    }
    if (c === '<' && next === '<' && text[i + 2] === '<') {
      // A here-string, not a heredoc: its word is read as a word.
      out += '<<<'
      i += 3
      prev = ' '
      continue
    }
    if (c === '(' && next === '(' && endsWord(prev)) {
      // An arithmetic command: its `<<` is a shift, not a heredoc.
      const end = arithEnd(match, i)
      if (end >= 0) {
        liftFrom(i + 2, end - 2, true)
        out += ' $ARITH '
        i = end
        prev = ' '
        continue
      }
    }
    if (c === '<' && next === '<') {
      const read = readHeredocWord(text, i + 2)
      if (read !== null) {
        heredocs.push({ word: read.word, tabs: read.tabs, quoted: read.quoted })
        out += ' << HEREDOC '
        i = read.end
        prev = ' '
        continue
      }
    }
    out += c
    prev = c
    i += 1
  }
  return { text: out, subs }
}

/** The heredoc word after <<, and where it ends, or null when there is none. */
function readHeredocWord(
  text: string,
  start: number,
): { word: string; tabs: boolean; quoted: boolean; end: number } | null {
  let i = start
  let tabs = false
  let quoted = false
  if (text[i] === '-') {
    tabs = true
    i += 1
  }
  while (i < text.length && isBlank(text[i])) i += 1
  let word = ''
  while (i < text.length) {
    const c = text[i]
    if (c === "'" || c === '"') {
      const close = text.indexOf(c, i + 1)
      if (close < 0) return null
      word += text.slice(i + 1, close)
      quoted = true
      i = close + 1
      continue
    }
    if (c === '\\') {
      word += text[i + 1] ?? ''
      quoted = true
      i += 2
      continue
    }
    if (isBlank(c) || '\n;&|<>()'.includes(c)) break
    word += c
    i += 1
  }
  return word === '' ? null : { word, tabs, quoted, end: i }
}

/** What one pre-pass learns as it goes, shared with its substitution scans. */
interface ScanState {
  /** A heredoc had no end line. Later heredocs are not searched, so the scan stays linear. */
  heredocMiss: boolean
}

/**
 * Skips the heredoc bodies that start at `start`, one per word in order, and returns where the
 * text goes on. Inside a substitution a line that is the word and a `)` also ends the body, at
 * the `)`, as bash does. A body with no end line is not dropped: the text goes on at its start,
 * so the lines are read as commands.
 */
function skipHeredocs(
  text: string,
  start: number,
  heredocs: readonly Heredoc[],
  inSub: boolean,
  state: ScanState,
  onBody?: (from: number, to: number) => void,
): number {
  if (state.heredocMiss) return start
  let i = start
  for (const doc of heredocs) {
    const bodyStart = i
    let found = false
    while (i < text.length) {
      let end = text.indexOf('\n', i)
      if (end < 0) end = text.length
      let tab = i
      if (doc.tabs) while (tab < end && text[tab] === '\t') tab += 1
      const line = text.slice(tab, end)
      if (inSub && line.startsWith(doc.word) && line[doc.word.length] === ')') {
        if (!doc.quoted && onBody !== undefined) onBody(bodyStart, i)
        return tab + doc.word.length
      }
      if (line === doc.word) {
        if (!doc.quoted && onBody !== undefined) onBody(bodyStart, i)
        i = end + 1
        found = true
        break
      }
      i = end + 1
    }
    if (!found) {
      state.heredocMiss = true
      return bodyStart
    }
  }
  return Math.min(i, text.length)
}

/** Where a `$'...'` quote that starts at `from` (its `$`) ends: the index after its `'`. */
function ansiEnd(text: string, from: number): number {
  let i = from + 2
  while (i < text.length && text[i] !== "'") i += text[i] === '\\' ? 2 : 1
  return Math.min(i + 1, text.length)
}

/** A `$'...'` quote as a double-quoted word; each escape reads as the char after it. */
function ansiAsDouble(quoted: string): string {
  let body = ''
  for (let i = 2; i < quoted.length; i += 1) {
    let c = quoted[i]
    if (c === "'" && i === quoted.length - 1) break
    if (c === '\\' && i + 1 < quoted.length) {
      i += 1
      c = quoted[i]
    }
    body += c === '"' || c === '\\' || c === '$' || c === '`' ? '\\' + c : c
  }
  return '"' + body + '"'
}

/** A token: a word, or an operator. */
type Token = { readonly word: string } | { readonly op: string }

/** The tokens of pre-passed text, through shell-quote, or a plain split when it throws. */
function tokenize(text: string): Token[] {
  let entries: unknown[]
  try {
    entries = parse(text, (name: string) => '$' + name)
  } catch {
    return fallbackTokens(text)
  }
  const tokens: Token[] = []
  for (const entry of entries) {
    if (typeof entry === 'string') {
      tokens.push({ word: entry })
    } else if (typeof entry === 'object' && entry !== null) {
      const record = entry as { op?: unknown; pattern?: unknown }
      if (record.op === 'glob' && typeof record.pattern === 'string') {
        tokens.push({ word: record.pattern })
      } else if (typeof record.op === 'string') {
        tokens.push({ op: record.op })
      }
      // A comment: dropped.
    }
  }
  return tokens
}

const OP_CHARS = ';&|()<>'

/** A plain split on blanks and operator chars, quote chars dropped. Used when parse throws. */
function fallbackTokens(text: string): Token[] {
  const tokens: Token[] = []
  let word = ''
  const flush = (): void => {
    if (word !== '') tokens.push({ word })
    word = ''
  }
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]
    if (isBlank(c) || c === '\n') {
      flush()
    } else if (OP_CHARS.includes(c)) {
      flush()
      const pair = text.slice(i, i + 2)
      if (SPLIT_OPS.has(pair) || REDIRECT_OPS.has(pair)) {
        tokens.push({ op: pair })
        i += 1
      } else {
        tokens.push({ op: c })
      }
    } else if (c !== "'" && c !== '"') {
      word += c
    }
  }
  flush()
  return tokens
}

/** The raw simple commands: words split on the split operators, redirections dropped. */
function rawCommands(tokens: readonly Token[]): string[][] {
  const commands: string[][] = []
  let words: string[] = []
  const end = (): void => {
    if (words.length > 0) commands.push(words)
    words = []
  }
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]
    if ('word' in token) {
      const after = tokens[i + 1]
      if (token.word === '$' && after !== undefined && 'op' in after && after.op === '(') {
        continue
      }
      if (
        /^\d+$/.test(token.word) &&
        after !== undefined &&
        'op' in after &&
        REDIRECT_OPS.has(after.op)
      ) {
        continue
      }
      words.push(token.word)
      continue
    }
    if (REDIRECT_OPS.has(token.op)) {
      const after = tokens[i + 1]
      if (after !== undefined && 'word' in after) i += 1
      continue
    }
    end()
  }
  end()
  return commands
}

function baseName(word: string): string {
  const slash = word.lastIndexOf('/')
  return slash < 0 ? word : word.slice(slash + 1)
}

/** Commands that set variables from their NAME=value words. */
const DECLARERS: ReadonlySet<string> = new Set([
  'export',
  'declare',
  'typeset',
  'readonly',
  'local',
])

/** One unwrapped command, and the nested command text it carries (env -S, sh -c, eval). */
interface Unwrapped {
  readonly command: SimpleCommand
  readonly nested: readonly string[]
}

function addAssign(assigns: Map<string, string>, word: string): void {
  const eq = word.indexOf('=')
  assigns.set(word.slice(0, eq), word.slice(eq + 1))
}

/**
 * Unwraps one raw command: drops shell words, `function NAME`, NAME=value words (into
 * `assigns`) and wrappers with their options, then takes the base name of the first word.
 * NAME=value words of export, declare and the like also go to `assigns`.
 */
function unwrap(raw: readonly string[]): Unwrapped {
  const assigns = new Map<string, string>()
  const nested: string[] = []
  let i = 0
  while (i < raw.length) {
    const first = raw[i]
    if (SHELL_WORDS.has(first)) {
      i += 1
      continue
    }
    if (first === 'function') {
      i += 2
      continue
    }
    if (NAME_VALUE.test(first)) {
      addAssign(assigns, first)
      i += 1
      continue
    }
    const name = baseName(first)
    const valued = WRAPPERS.get(name)
    if (valued === undefined) break
    i += 1
    while (i < raw.length && raw[i].startsWith('-')) {
      const option = raw[i]
      if (option === '--') {
        i += 1
        break
      }
      if (name === 'env' && (option === '-S' || option === '--split-string')) {
        if (i + 1 < raw.length) nested.push(raw[i + 1])
        i += 2
        continue
      }
      if (name === 'env' && option.startsWith('--split-string=')) {
        nested.push(option.slice('--split-string='.length))
        i += 1
        continue
      }
      if (name === 'env' && option.startsWith('-S') && option.length > 2) {
        nested.push(option.slice(2))
        i += 1
        continue
      }
      i += valued.has(option) ? 2 : 1
    }
    if (name === 'env') {
      while (i < raw.length && NAME_VALUE.test(raw[i])) {
        addAssign(assigns, raw[i])
        i += 1
      }
    }
    if (name === 'timeout' && i < raw.length) i += 1
  }
  const words = raw.slice(i)
  if (words.length > 0) words[0] = baseName(words[0])
  if (words.length > 0 && DECLARERS.has(words[0])) {
    for (const word of words.slice(1)) {
      if (NAME_VALUE.test(word)) addAssign(assigns, word)
    }
  }
  const text = nestedText(words)
  if (text !== null) nested.push(text)
  return { command: { assigns, words }, nested }
}

/** Shell long options that take a next word. Every other long option takes none. */
const SHELL_VALUED_LONG: ReadonlySet<string> = new Set(['--rcfile', '--init-file'])

/**
 * The command text of a shell -c or eval command, or null. For a shell, options are read up
 * to the first other word: long options are skipped, `-o`, `+o`, `-O` and `+O` take a next
 * word (also at the end of a cluster such as `-euo pipefail`), and a cluster with `c` marks
 * the first word after the options as the command text.
 */
function nestedText(words: readonly string[]): string | null {
  if (words.length === 0) return null
  if (words[0] === 'eval') return words.length > 1 ? words.slice(1).join(' ') : null
  if (!SHELLS.has(words[0])) return null
  let hasC = false
  let i = 1
  while (i < words.length) {
    const word = words[i]
    if (word === '--' || word === '-') {
      i += 1
      break
    }
    if (word.startsWith('--')) {
      i += SHELL_VALUED_LONG.has(word) ? 2 : 1
      continue
    }
    if (/^[-+][A-Za-z]+$/.test(word)) {
      const letters = word.slice(1)
      if (word.startsWith('-') && letters.includes('c')) hasC = true
      let takes = 0
      for (const letter of letters) if (letter === 'o' || letter === 'O') takes += 1
      i += 1 + takes
      continue
    }
    break
  }
  return hasC && i < words.length ? words[i] : null
}

function split(cmd: string, depth: number, out: SimpleCommand[]): void {
  const passed = prePass(cmd)
  if (depth < MAX_NESTING) {
    for (const sub of passed.subs) split(sub, depth + 1, out)
  }
  for (const raw of rawCommands(tokenize(passed.text))) {
    const { command, nested } = unwrap(raw)
    if (command.words.length > 0 || command.assigns.size > 0) out.push(command)
    if (depth < MAX_NESTING) {
      for (const text of nested) split(text, depth + 1, out)
    }
  }
}

/**
 * The simple commands of a shell command line. Never throws on a string. The commands of a
 * substitution come before the command that holds it; the text after sh -c, eval or env -S
 * follows its command. Both are split again, at most MAX_NESTING levels deep.
 */
export function splitCommands(cmd: string): SimpleCommand[] {
  const out: SimpleCommand[] = []
  split(cmd, 0, out)
  return out
}
