// The run ID: one ID per process, YYYYMMDD-HHMM-xxxx in UTC with 4 random lower-case hex
// characters, the LOOP.md format. HYDRALOOP_RUN_ID sets it, so the agent and the core share one
// ID in a run. Every ID passes the marker run rule, so writeMarker takes it.
//
// newRunId and resolveRunId are pure but for their default clock, random source and env.
// runId keeps the first ID in this module.

import { randomBytes as cryptoRandomBytes } from 'node:crypto'
import type { Env } from './env.js'
import { HydraError } from './errors.js'
import { isRunId } from './markers/index.js'
import { LEGACY_RUN } from './markers/legacy.js'

/** The env key that sets the run ID, so the agent and the core share one ID in a run. */
export const RUN_ID_ENV = 'HYDRALOOP_RUN_ID'

export interface NewRunIdOptions {
  /** The clock. Default: () => new Date(). */
  readonly now?: () => Date
  /** The random source. Default: randomBytes from node:crypto. Must return at least size bytes. */
  readonly randomBytes?: (size: number) => Uint8Array
}

/** The number of random bytes: 2 bytes give 4 hex characters. */
const RANDOM_SIZE = 2

const BAD_CLOCK = 'run ID clock gave no valid date'
const BAD_RANDOM = 'run ID random source gave too few bytes'
const BAD_OVERRIDE =
  'HYDRALOOP_RUN_ID is not a valid run ID: use 1 to 64 of A-Z a-z 0-9 . _ -, starting with a letter or digit, and not "legacy"'

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0')
}

/** A new run ID, YYYYMMDD-HHMM-xxxx in UTC with 4 random lower-case hex characters. */
export function newRunId(options?: NewRunIdOptions): string {
  const now = options?.now ?? (() => new Date())
  const random = options?.randomBytes ?? ((size: number) => cryptoRandomBytes(size))
  const date: unknown = now()
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new TypeError(BAD_CLOCK)
  }
  const year = date.getUTCFullYear()
  if (year < 1000 || year > 9999) {
    throw new TypeError(BAD_CLOCK)
  }
  const bytes: unknown = random(RANDOM_SIZE)
  if (!(bytes instanceof Uint8Array) || bytes.length < RANDOM_SIZE) {
    throw new TypeError(BAD_RANDOM)
  }
  const day = `${pad(year, 4)}${pad(date.getUTCMonth() + 1, 2)}${pad(date.getUTCDate(), 2)}`
  const time = `${pad(date.getUTCHours(), 2)}${pad(date.getUTCMinutes(), 2)}`
  const hex = Array.from(bytes.subarray(0, RANDOM_SIZE), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
  return `${day}-${time}-${hex}`
}

/**
 * The run ID for this env: HYDRALOOP_RUN_ID when it is set, else a new one.
 * env defaults to process.env, as in env.ts (D-017).
 * Throws HydraError CONFIG_INVALID when the value cannot be a run ID.
 */
export function resolveRunId(env: Env = process.env, options?: NewRunIdOptions): string {
  const value = Object.prototype.hasOwnProperty.call(env, RUN_ID_ENV) ? env[RUN_ID_ENV] : undefined
  const text = typeof value === 'string' ? value.trim() : ''
  if (text === '') {
    return newRunId(options)
  }
  if (!isRunId(text) || text.toLowerCase() === LEGACY_RUN) {
    throw new HydraError('CONFIG_INVALID', BAD_OVERRIDE)
  }
  return text
}

let cached: string | undefined

/** This process's run ID. The first call resolves it from process.env; every later call returns the same ID. */
export function runId(): string {
  if (cached === undefined) {
    cached = resolveRunId(process.env)
  }
  return cached
}
