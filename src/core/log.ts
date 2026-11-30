// The logger: one line per call, "hydraloop: <level>: <message>", on stderr, so stdout stays
// clean for --json (D-009). debug writes only with --verbose. The level is lower case, so a log
// line never looks like an error line ("hydraloop: INTERNAL: ...").
//
// Pure but for the default write, which calls process.stderr.write at the call.

/** The log levels, lowest first. Frozen. */
export const LOG_LEVELS = Object.freeze(['debug', 'info', 'warn', 'error'] as const)

export type LogLevel = (typeof LOG_LEVELS)[number]

export interface LoggerOptions {
  /** True writes debug lines. Default false. */
  readonly verbose?: boolean
  /** Where a line goes, with its line end. Default: process.stderr.write. */
  readonly write?: (text: string) => void
}

export interface Logger {
  readonly verbose: boolean
  /** Function properties, not methods: they need no this, so a caller may pass log.info on. */
  readonly debug: (message: string) => void
  readonly info: (message: string) => void
  readonly warn: (message: string) => void
  readonly error: (message: string) => void
}

/** The text of a message of any type. Never throws. */
function messageText(message: unknown): string {
  if (typeof message === 'string') {
    return message
  }
  try {
    return String(message)
  } catch {
    return 'unknown message'
  }
}

/** A run of line breaks: CR, LF, VT, FF, U+0085, U+2028 and U+2029. */
const LINE_BREAKS = /[\r\n\v\f\u0085\u2028\u2029]+/

/** True for a control character other than a tab: U+0000 to U+001F and U+007F to U+009F. */
function isControl(code: number): boolean {
  return (code < 0x20 && code !== 0x09) || (code >= 0x7f && code <= 0x9f)
}

/** The text with each control character but a tab made a space, so ESC cannot move the cursor. */
function blankControls(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i += 1) {
    out += isControl(text.charCodeAt(i)) ? ' ' : text[i]
  }
  return out
}

/**
 * One log line, with its line end: "hydraloop: <level>: <message>\n". A run of line breaks and
 * the spaces around it become one space, any other control character becomes a space, and the
 * message is trimmed. Linear time: no regex backtracks over a run of spaces.
 */
export function formatLogLine(level: LogLevel, message: string): string {
  const text = messageText(message)
    .split(LINE_BREAKS)
    .map((part) => blankControls(part).trim())
    .filter((part) => part !== '')
    .join(' ')
  return text === '' ? `hydraloop: ${level}:\n` : `hydraloop: ${level}: ${text}\n`
}

/** Calls process.stderr.write at the call, so a test that swaps it sees the line. */
function writeStderr(text: string): void {
  process.stderr.write(text)
}

/** A logger that writes one line per call, to stderr unless write is given. */
export function createLogger(options?: LoggerOptions): Logger {
  const verbose = options?.verbose === true
  const write = options?.write ?? writeStderr
  const emit = (level: LogLevel, message: string): void => {
    write(formatLogLine(level, message))
  }
  return Object.freeze({
    verbose,
    debug: (message: string) => {
      if (verbose) {
        emit('debug', message)
      }
    },
    info: (message: string) => emit('info', message),
    warn: (message: string) => emit('warn', message),
    error: (message: string) => emit('error', message),
  })
}
