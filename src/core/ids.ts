// Task IDs: HR-031, the config id, a dash and a number padded to 3 digits (story 2.5).
// One ID has one spelling, so the next free ID and the queue never read one task as two.
//
// All three functions are pure. They read each character of a title at most a few times and
// use no regex that can backtrack, so a long title stays linear (memory cli/fold-lines-linear.md).
// A wrong argument is a TypeError with a fixed message that never echoes the value.

const BAD_PREFIX = 'task ID prefix must be 2 to 5 capital letters'
const BAD_NUMBER = 'task number must be a whole number from 1 to 9007199254740991'
const BAD_PARSE_TITLE = 'task title must be a string'
const BAD_ID = 'task ID must be a prefix, a dash and a number as formatTaskId writes it'
const BAD_TITLE = 'task title must be one line of text'

/** The config id rule: 2 to 5 capital letters. */
const PREFIX = /^[A-Z]{2,5}$/

/** The padding width of a task number. */
const WIDTH = 3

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
  const text = title.trimStart()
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
  return `${prefix}-${run}`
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
