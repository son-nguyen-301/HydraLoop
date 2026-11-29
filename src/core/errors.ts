// Error codes and the exit code table. The CLI exits with the code from here,
// so the agent and the trigger can tell an expected stop from an error.

/** Every error code, in table order. */
export const ERROR_CODES = [
  'LOCK_HELD',
  'NOTHING_READY',
  'LIMIT_HIT',
  'PAUSED',
  'CONFIG_INVALID',
  'GITHUB_ERROR',
  'INTERNAL',
  'USAGE',
] as const

export type ErrorCode = (typeof ERROR_CODES)[number]

/** The exit code of a run that worked. */
export const EXIT_OK = 0

/**
 * The one exit code table. 10 to 19 are expected stops, 20 and up are errors.
 * A new code takes the next free number in its range. A number never changes.
 */
export const EXIT_CODES: Readonly<Record<ErrorCode, number>> = Object.freeze({
  LOCK_HELD: 10,
  NOTHING_READY: 11,
  LIMIT_HIT: 12,
  PAUSED: 13,
  CONFIG_INVALID: 20,
  GITHUB_ERROR: 21,
  INTERNAL: 22,
  USAGE: 23,
})

export function exitCodeFor(code: ErrorCode): number {
  return EXIT_CODES[code]
}

/** True when the code is an expected stop (exit 10 to 19), not an error. */
export function isExpectedStop(code: ErrorCode): boolean {
  const exit = exitCodeFor(code)
  return exit >= 10 && exit <= 19
}

/** An error with a code from the table. Throw it to pick the exit code. */
export class HydraError extends Error {
  override readonly name = 'HydraError'
  readonly code: ErrorCode

  constructor(code: ErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.code = code
  }

  get exitCode(): number {
    return exitCodeFor(this.code)
  }
}

/** Any thrown value as a HydraError. Anything that is not one already is INTERNAL. */
export function toHydraError(err: unknown): HydraError {
  if (err instanceof HydraError) {
    return err
  }
  if (err instanceof Error) {
    return new HydraError(
      'INTERNAL',
      describe(() => err.message),
      { cause: err },
    )
  }
  return new HydraError(
    'INTERNAL',
    describe(() => String(err)),
  )
}

/** The text read, or a fixed text when reading it throws or gives no string. */
function describe(read: () => unknown): string {
  try {
    const text = read()
    return typeof text === 'string' ? text : 'unknown error'
  } catch {
    return 'unknown error'
  }
}
