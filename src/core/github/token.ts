// The GitHub token: the first one found in GITHUB_TOKEN, GH_TOKEN, then the output of
// `gh auth token`. It is cached for the life of the process. Nothing here prints the token,
// and no error holds it or the text of a gh failure.
//
// Pure but for the default env (process.env) and the default gh call (readGhToken).

import { execFile } from 'node:child_process'
import type { Env } from '../env.js'
import { HydraError } from '../errors.js'

/** The env keys that hold a token, in lookup order. Frozen. */
export const TOKEN_ENV_KEYS = Object.freeze(['GITHUB_TOKEN', 'GH_TOKEN'] as const)

/** How long `gh auth token` may run, in milliseconds. */
export const GH_TOKEN_TIMEOUT_MS = 5000

/** The error line when no source gives a token. */
export const NO_TOKEN_MESSAGE =
  'No GitHub token found. Set GITHUB_TOKEN or GH_TOKEN, or run gh auth login.'

/** Gives the output of `gh auth token`, or null. */
export type GhToken = () => Promise<string | null>

export interface TokenOptions {
  /**
   * Where the env keys are read. Default: process.env. The default gh call still runs with
   * process.env, so it can find a token this env does not hold.
   */
  readonly env?: Env
  /** The gh call. Default: readGhToken. */
  readonly ghToken?: GhToken
}

/**
 * Runs `gh auth token` with no shell and a 5 second timeout. At the timeout gh gets SIGKILL, which
 * it cannot ignore. Gives its stdout, or null on any failure: no gh, a non-zero exit, the timeout or
 * a spawn error. Never rejects.
 */
export function readGhToken(): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      execFile(
        'gh',
        ['auth', 'token'],
        {
          timeout: GH_TOKEN_TIMEOUT_MS,
          killSignal: 'SIGKILL',
          windowsHide: true,
          encoding: 'utf8',
        },
        (error, stdout) => {
          resolve(error === null && typeof stdout === 'string' ? stdout : null)
        },
      )
    } catch {
      resolve(null)
    }
  })
}

/** The trimmed value when it is a string that is not blank, else null. */
function tokenFrom(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const token = value.trim()
  return token === '' ? null : token
}

/** The token from the first env key that gives one. Own keys only. */
function envToken(env: Env): string | null {
  for (const key of TOKEN_ENV_KEYS) {
    if (Object.prototype.hasOwnProperty.call(env, key)) {
      const token = tokenFrom(env[key])
      if (token !== null) {
        return token
      }
    }
  }
  return null
}

/** The token from gh, or null when the call throws, rejects or gives no token. */
async function ghTokenOrNull(ghToken: GhToken): Promise<string | null> {
  try {
    return tokenFrom(await ghToken())
  } catch {
    return null
  }
}

/** Finds the token, with no cache. Rejects with GITHUB_ERROR when no source gives one. */
export async function findToken(options?: TokenOptions): Promise<string> {
  const fromEnv = envToken(options?.env ?? process.env)
  if (fromEnv !== null) {
    return fromEnv
  }
  const fromGh = await ghTokenOrNull(options?.ghToken ?? readGhToken)
  if (fromGh !== null) {
    return fromGh
  }
  throw new HydraError('GITHUB_ERROR', NO_TOKEN_MESSAGE)
}

let cached: Promise<string> | null = null

/**
 * The token, cached for the life of the process. Once found, later calls give it and ignore
 * their options. Calls made during a lookup share it. A failed lookup is not cached.
 */
export function getToken(options?: TokenOptions): Promise<string> {
  if (cached !== null) {
    return cached
  }
  const lookup = findToken(options)
  cached = lookup
  lookup.catch(() => {
    if (cached === lookup) {
      cached = null
    }
  })
  return lookup
}

/** Forgets the cached token and any running lookup. For tests. */
export function clearTokenCache(): void {
  cached = null
}
