// The value kinds the config schemas share. Each one names its own message,
// so a bad value gives one plain line (D-013). Not exported from the core.

import path from 'node:path'
import { z } from 'zod'

const LINE = /^[^\r\n]*\S[^\r\n]*$/

/** One line with at least one non-space character. */
export const line = z.string().regex(LINE, 'must be one line of text')

/** A line with no space at the start or end. */
export const command = z
  .string()
  .regex(/^\S(?:[^\r\n]*\S)?$/, 'must be one command line with no space at the start or end')

/** Whole seconds (1 or more), or a whole number with s, m or h: 60s, 30m, 2h. */
export const duration = z.union([
  z.number().int().min(1),
  z.string().regex(/^[1-9][0-9]*[smh]$/, 'must be a duration such as 60s, 30m or 2h'),
])

/** A model written as agent/model, for example claude-code/sonnet. */
export const model = z.string().regex(/^[^\s/]+\/[^\s/]+$/, 'must be agent/model')

export const positiveInt = z.number().int().min(1)
export const lines = z.array(line)
export const commands = z.array(command)

/**
 * A GitHub repo written as owner/name. A part made only of dots ("..") is not
 * a name: it would change a REST path.
 */
export const repoName = z
  .string()
  .regex(/^(?!\.+\/)[A-Za-z0-9_.-]+\/(?!\.+$)[A-Za-z0-9_.-]+$/, 'must be owner/name')

const NO_EDGE_SPACE = /^\S(?:[^\r\n]*\S)?$/

/**
 * An absolute path on this machine: one line, no space at the start or end.
 * The refine passes any value the regex rejects, so one bad value gives one line.
 */
export const absolutePath = z
  .string()
  .regex(NO_EDGE_SPACE, 'must be an absolute path')
  .refine((value) => !NO_EDGE_SPACE.test(value) || path.isAbsolute(value), {
    message: 'must be an absolute path',
    params: { phrase: true },
  })

const ISO_DATE = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/

/**
 * A real calendar date written YYYY-MM-DD, such as 2026-12-11.
 * The refine passes any value the regex rejects, so one bad value gives one line.
 */
export const isoDate = z
  .string()
  .regex(ISO_DATE, 'must be a date such as 2026-12-11')
  .refine((value) => !ISO_DATE.test(value) || isRealDate(value), {
    message: 'must be a date such as 2026-12-11',
    params: { phrase: true },
  })

function isRealDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number) as [number, number, number]
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  )
}

/** A GitHub login: 1 to 39 letters, digits or hyphens, starting with a letter or digit. */
export const login = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/, 'must be a GitHub login')

/**
 * A named time zone that Intl takes, such as UTC or Europe/Berlin, kept as written.
 * An offset such as +05:00, also with the Unicode minus sign U+2212, is rejected
 * on purpose: Node versions differ on it.
 * The refine passes any value that is not a line, so one bad value gives one line.
 */
export const timeZone = line.refine((value) => !LINE.test(value) || isTimeZone(value), {
  message: 'must be a time zone such as UTC or Europe/Berlin',
  params: { phrase: true },
})

export function isTimeZone(value: string): boolean {
  // An offset, with an ASCII or a Unicode minus sign (U+2212).
  if (/^[+\-\u2212]/.test(value)) {
    return false
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}
