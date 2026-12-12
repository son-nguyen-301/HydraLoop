// Task IDs: HR-031, the config id, a dash and a number padded to 3 digits (story 2.5).
// One ID has one spelling, so the next free ID and the queue never read one task as two.
// From an ID come the task's branch (hr/031-add-a-link-checker), spec folder and PR title.
//
// All the functions are pure. They read each character of a title at most a few times and
// use no regex that can backtrack, so a long title stays linear (memory cli/fold-lines-linear.md).
// A wrong argument is a TypeError with a fixed message that never echoes the value.

const BAD_PREFIX = 'task ID prefix must be 2 to 5 capital letters'
const BAD_NUMBER = 'task number must be a whole number from 1 to 9007199254740991'
const BAD_PARSE_TITLE = 'task title must be a string'
const BAD_ID = 'task ID must be a prefix, a dash and a number as formatTaskId writes it'
const BAD_TITLE = 'task title must be one line of text'
const BAD_CONFIG = 'config must be an object'
const BAD_BRANCH = 'config branch must be one lower-case word'
const BAD_ID_PREFIX = 'task ID prefix must be the config id'
const BAD_LENGTH = 'branch prefix and task number must fit in 50 characters'
const BAD_ISSUE = 'issue must be an object with a string title'
const NO_ID = 'issue title must start with a task ID'

/** The config id rule: 2 to 5 capital letters. */
const PREFIX = /^[A-Z]{2,5}$/

/** The padding width of a task number. */
const WIDTH = 3

/** The config branch rule: one lower-case word. */
const BRANCH = /^[a-z]+$/

/** The most characters in a branch name, prefix and slug included. */
const BRANCH_MAX = 50

/** Where the spec folders live, from the repo root (D-025). */
const SPECS = '.hydraloop/specs'

/**
 * Letters that NFKD keeps whole, and their ASCII text. A Map, so a title character such as
 * __proto__ never reads an inherited value (memory markers/null-prototype-table.md).
 */
const FOLD = new Map<string, string>([
  ['\u0110', 'D'], // Đ
  ['\u0111', 'd'], // đ
  ['\u00d0', 'D'], // Ð
  ['\u00f0', 'd'], // ð
  ['\u00d8', 'O'], // Ø
  ['\u00f8', 'o'], // ø
  ['\u0141', 'L'], // Ł
  ['\u0142', 'l'], // ł
  ['\u0131', 'i'], // ı
  ['\u00df', 'ss'], // ß
  ['\u1e9e', 'SS'], // ẞ
  ['\u00c6', 'AE'], // Æ
  ['\u00e6', 'ae'], // æ
  ['\u0152', 'OE'], // Œ
  ['\u0153', 'oe'], // œ
  ['\u00de', 'TH'], // Þ
  ['\u00fe', 'th'], // þ
])

/** Every combining mark. One class with the g flag, so it never backtracks. */
const MARKS = /\p{M}/gu

function isPrefix(value: unknown): value is string {
  return typeof value === 'string' && PREFIX.test(value)
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1
}

function digitsOf(n: number): string {
  return String(n).padStart(WIDTH, '0')
}

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57
}

/** True for a character String.prototype.trim removes. */
function isSpace(char: string): boolean {
  return char.trim() === ''
}

/** The index after the run of ASCII digits that starts at start. */
function readDigits(text: string, start: number): number {
  let end = start
  while (end < text.length && isDigit(text.charCodeAt(end))) {
    end += 1
  }
  return end
}

/** True when run is the digits of a number: not empty, its value a number, and padded as formatTaskId pads it. */
function isNumberDigits(run: string): boolean {
  if (run === '') {
    return false
  }
  const value = Number(run)
  return isNumber(value) && digitsOf(value) === run
}

/** True for a C0 or C1 control character, U+2028 or U+2029. */
function isControl(code: number): boolean {
  return code <= 0x1f || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029
}

/** The task ID for prefix and n: HR-031, HR-1000. */
export function formatTaskId(prefix: string, n: number): string {
  if (!isPrefix(prefix)) {
    throw new TypeError(BAD_PREFIX)
  }
  if (!isNumber(n)) {
    throw new TypeError(BAD_NUMBER)
  }
  return `${prefix}-${digitsOf(n)}`
}

/** A head found at the start of a title: its task ID, and the index in the title after it. */
interface Head {
  readonly id: string
  readonly end: number
}

/**
 * The head at the start of title for prefix, or null: "HR-031 -", "HR-031:" or "[HR-031]", after
 * any white space, followed by white space or the end. end is the index in title after the head.
 */
function readHead(title: string, prefix: string): Head | null {
  const text = title.trimStart()
  const offset = title.length - text.length
  const bracket = text.startsWith('[')
  const start = bracket ? 1 : 0
  const head = `${prefix}-`
  if (!text.startsWith(head, start)) {
    return null
  }
  const digitsStart = start + head.length
  const digitsEnd = readDigits(text, digitsStart)
  const run = text.slice(digitsStart, digitsEnd)
  if (!isNumberDigits(run)) {
    return null
  }
  let at = digitsEnd
  if (bracket) {
    if (text[at] !== ']') {
      return null
    }
    at += 1
  } else if (text[at] === ':') {
    at += 1
  } else {
    const spaceStart = at
    while (at < text.length && isSpace(text.charAt(at))) {
      at += 1
    }
    if (at === spaceStart || text[at] !== '-') {
      return null
    }
    at += 1
  }
  if (at < text.length && !isSpace(text.charAt(at))) {
    return null
  }
  return { id: `${prefix}-${run}`, end: offset + at }
}

/**
 * The task ID at the start of title, or null. It reads "HR-031 - Title", "HR-031: Title" and
 * "[HR-031] Title", after any white space, each followed by white space or the end.
 */
export function parseTaskId(title: string, prefix: string): string | null {
  if (typeof title !== 'string') {
    throw new TypeError(BAD_PARSE_TITLE)
  }
  if (!isPrefix(prefix)) {
    throw new TypeError(BAD_PREFIX)
  }
  return readHead(title, prefix)?.id ?? null
}

/** True when id is a task ID for some prefix, spelled as formatTaskId writes it. */
function isTaskId(id: unknown): id is string {
  if (typeof id !== 'string') {
    return false
  }
  const dash = id.indexOf('-')
  if (dash < 0 || !isPrefix(id.slice(0, dash))) {
    return false
  }
  const run = id.slice(dash + 1)
  return readDigits(id, dash + 1) === id.length && isNumberDigits(run)
}

/** The task title: "<id> - <title>", with the title trimmed. Always the first form parseTaskId reads. */
export function taskTitle(id: string, title: string): string {
  if (!isTaskId(id)) {
    throw new TypeError(BAD_ID)
  }
  if (typeof title !== 'string') {
    throw new TypeError(BAD_TITLE)
  }
  const text = title.trim()
  if (text === '') {
    throw new TypeError(BAD_TITLE)
  }
  for (let i = 0; i < text.length; i += 1) {
    if (isControl(text.charCodeAt(i))) {
      throw new TypeError(BAD_TITLE)
    }
  }
  return `${id} - ${text}`
}

/** The part of a repo config a branch name needs. A RepoConfig fits it. */
export interface BranchConfig {
  readonly id: string
  readonly branch?: string | undefined
}

/**
 * The ASCII words of text: accents stripped, lower case, letters and digits only. It stops once
 * the words joined by - pass room, so the word loop reads no more of a long title than a slug uses.
 */
function slugWords(text: string, room: number): string[] {
  const plain = text.normalize('NFKD').replace(MARKS, '')
  const words: string[] = []
  let word = ''
  let used = -1
  const end = (): boolean => {
    if (word !== '') {
      words.push(word)
      used += word.length + 1
      word = ''
    }
    return used > room
  }
  for (const char of plain) {
    const ascii = FOLD.get(char) ?? char
    for (let i = 0; i < ascii.length; i += 1) {
      const code = ascii.charCodeAt(i)
      if (code >= 65 && code <= 90) {
        word += String.fromCharCode(code + 32)
      } else if ((code >= 97 && code <= 122) || isDigit(code)) {
        word += ascii.charAt(i)
      } else if (end()) {
        return words
      }
    }
    if (word.length > room) {
      break
    }
  }
  end()
  return words
}

/** The slug: as many whole words as fit in room, joined by -; else the first word cut to fit. */
function slugOf(words: readonly string[], room: number): string {
  if (room < 1) {
    return ''
  }
  let slug = ''
  for (const word of words) {
    const next = slug === '' ? word : `${slug}-${word}`
    if (next.length > room) {
      break
    }
    slug = next
  }
  if (slug === '' && words.length > 0) {
    slug = (words[0] ?? '').slice(0, room)
  }
  return slug
}

/**
 * The task branch: <prefix>/<digits>-<slug>, at most 50 characters. The prefix is config.branch,
 * else config.id in lower case, as hydraloop push reads it (D-073). A head of the same ID at the
 * start of title is dropped, so the issue title works as it is.
 */
export function branchFor(config: BranchConfig, id: string, title: string): string {
  let prefix: unknown
  let branch: unknown
  try {
    if (typeof config !== 'object' || config === null) {
      throw new TypeError(BAD_CONFIG)
    }
    prefix = config.id
    branch = config.branch
  } catch {
    throw new TypeError(BAD_CONFIG)
  }
  if (!isPrefix(prefix)) {
    throw new TypeError(BAD_PREFIX)
  }
  let lead: string
  if (branch === undefined) {
    lead = prefix.toLowerCase()
  } else if (typeof branch === 'string' && BRANCH.test(branch)) {
    lead = branch
  } else {
    throw new TypeError(BAD_BRANCH)
  }
  if (!isTaskId(id)) {
    throw new TypeError(BAD_ID)
  }
  const dash = id.indexOf('-')
  if (id.slice(0, dash) !== prefix) {
    throw new TypeError(BAD_ID_PREFIX)
  }
  if (typeof title !== 'string') {
    throw new TypeError(BAD_PARSE_TITLE)
  }
  const base = `${lead}/${id.slice(dash + 1)}`
  if (base.length > BRANCH_MAX) {
    throw new TypeError(BAD_LENGTH)
  }
  const head = readHead(title, prefix)
  const text = head !== null && head.id === id ? title.slice(head.end) : title
  const room = BRANCH_MAX - base.length - 1
  const slug = slugOf(slugWords(text, room), room)
  return slug === '' ? base : `${base}-${slug}`
}

/** The spec folder of a task, from the repo root, with no trailing slash: .hydraloop/specs/HR-031. */
export function specDir(id: string): string {
  if (!isTaskId(id)) {
    throw new TypeError(BAD_ID)
  }
  return `${SPECS}/${id}`
}

/** The prefix a title's head starts with: the run of 2 to 5 capitals before the dash, or null. */
function headPrefix(title: string): string | null {
  const text = title.trimStart()
  const start = text.startsWith('[') ? 1 : 0
  let at = start
  while (at < text.length && at - start <= 5) {
    const code = text.charCodeAt(at)
    if (code < 65 || code > 90) {
      break
    }
    at += 1
  }
  const prefix = text.slice(start, at)
  return text[at] === '-' && isPrefix(prefix) ? prefix : null
}

/**
 * The PR title of a task issue: its title in the first form, "<id> - <title>", whichever of the
 * three heads the issue used. The prefix is read from the title, so no config is needed.
 */
export function prTitle(issue: { readonly title: string }): string {
  let title: unknown
  try {
    if (typeof issue !== 'object' || issue === null) {
      throw new TypeError(BAD_ISSUE)
    }
    title = issue.title
  } catch {
    throw new TypeError(BAD_ISSUE)
  }
  if (typeof title !== 'string') {
    throw new TypeError(BAD_ISSUE)
  }
  const prefix = headPrefix(title)
  const head = prefix === null ? null : readHead(title, prefix)
  if (head === null) {
    throw new TypeError(NO_ID)
  }
  return taskTitle(head.id, title.slice(head.end))
}
