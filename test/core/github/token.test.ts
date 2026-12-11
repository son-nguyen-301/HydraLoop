// Acceptance tests for HL-301 items 1 to 7: find the GitHub token. The cases
// come from .hydraloop/specs/HL-301/spec.md.
//
// No test runs the real gh or reads a real token. findToken and getToken get
// their own env and a fake ghToken. node:child_process is mocked for the whole
// file, so readGhToken only ever reaches the fake execFile below. Every token
// here is made up.
import { EventEmitter } from 'node:events'
import { inspect } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import * as core from '../../../src/core/index.js'
import { HydraError } from '../../../src/core/errors.js'
import * as token from '../../../src/core/github/token.js'
import {
  GH_TOKEN_TIMEOUT_MS,
  NO_TOKEN_MESSAGE,
  TOKEN_ENV_KEYS,
  clearTokenCache,
  findToken,
  getToken,
  readGhToken,
} from '../../../src/core/github/token.js'
import type { GhToken, TokenOptions } from '../../../src/core/github/token.js'
import type { Env } from '../../../src/core/env.js'

// The fake execFile. Only execFile is in the mock, so no other way to start a
// process is there either.
const { execFileMock } = vi.hoisted(() => ({ execFileMock: vi.fn() }))

vi.mock('node:child_process', () => ({
  execFile: execFileMock,
  default: { execFile: execFileMock },
}))

type ExecFileCallback = (error: Error | null, stdout: string, stderr: string) => void

/** Makes the fake execFile call back later with (error, stdout, stderr), as the real one does. */
function answer(error: Error | null, stdout = '', stderr = ''): void {
  execFileMock.mockImplementation((...args: unknown[]) => {
    const callback = args.at(-1)
    if (typeof callback === 'function') {
      setImmediate(() => {
        ;(callback as ExecFileCallback)(error, stdout, stderr)
      })
    }
    return new EventEmitter()
  })
}

/** The error execFile gives when gh exits with a code that is not 0. */
function exitError(stderr: string): Error {
  return Object.assign(new Error(`Command failed: gh auth token\n${stderr}`), {
    code: 1,
    killed: false,
    signal: null,
  })
}

/** The error execFile gives when it kills gh at the timeout. */
function timeoutError(): Error {
  return Object.assign(new Error('Command failed: gh auth token\n'), {
    code: null,
    killed: true,
    signal: 'SIGTERM',
  })
}

/** The error execFile gives when there is no gh. */
function noGhError(): Error {
  return Object.assign(new Error('spawn gh ENOENT'), {
    code: 'ENOENT',
    errno: -2,
    syscall: 'spawn gh',
    path: 'gh',
  })
}

/** A fake gh that gives this value. */
function ghGives(value: unknown): Mock<GhToken> {
  return vi.fn<GhToken>(() => Promise.resolve(value as string | null))
}

/** An env that records each time anything reads it. */
function watchedEnv(values: Record<string, string>): { env: Env; reads: string[] } {
  const reads: string[] = []
  const env = new Proxy(values, {
    get(target, key, receiver) {
      reads.push(`get ${String(key)}`)
      return Reflect.get(target, key, receiver) as unknown
    },
    has(target, key) {
      reads.push(`has ${String(key)}`)
      return Reflect.has(target, key)
    },
    ownKeys(target) {
      reads.push('ownKeys')
      return Reflect.ownKeys(target)
    },
    getOwnPropertyDescriptor(target, key) {
      reads.push(`own ${String(key)}`)
      return Reflect.getOwnPropertyDescriptor(target, key)
    },
  })
  return { env, reads }
}

/** A promise the test settles by hand. */
function deferred<T>(): {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason: unknown) => void
} {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** The value a promise rejects with. Fails when it resolves. */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    const value = await promise
    throw new Error(`expected a rejection, got ${JSON.stringify(value)}`)
  } catch (err) {
    return err
  }
}

/** Checks the one no-token error. */
function expectNoTokenError(err: unknown): void {
  expect(err).toBeInstanceOf(HydraError)
  const error = err as HydraError
  expect(error.code).toBe('GITHUB_ERROR')
  expect(error.exitCode).toBe(21)
  expect(error.message).toBe(NO_TOKEN_MESSAGE)
  expect(error.cause).toBeUndefined()
}

type Lookup = (options?: TokenOptions) => Promise<string>

// findToken and getToken find the same token. Each test starts with no cache,
// so a getToken test sees a fresh lookup.
const LOOKUPS: [string, Lookup][] = [
  ['findToken', findToken],
  ['getToken', getToken],
]

beforeEach(() => {
  clearTokenCache()
  execFileMock.mockReset()
  // Unless a test says so, the fake gh has no login.
  answer(exitError('not logged in'))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  clearTokenCache()
})

describe('item 1: the order of the sources', () => {
  it('TOKEN_ENV_KEYS is GITHUB_TOKEN then GH_TOKEN, frozen', () => {
    expect(TOKEN_ENV_KEYS).toEqual(['GITHUB_TOKEN', 'GH_TOKEN'])
    expect(Object.isFrozen(TOKEN_ENV_KEYS)).toBe(true)
  })

  describe.each(LOOKUPS)('%s', (_name, lookup) => {
    it('GITHUB_TOKEN wins over GH_TOKEN and gh', async () => {
      const gh = ghGives('test-token-gh-1')
      const env = { GITHUB_TOKEN: 'test-token-env-1', GH_TOKEN: 'test-token-env-2' }
      await expect(lookup({ env, ghToken: gh })).resolves.toBe('test-token-env-1')
      expect(gh).not.toHaveBeenCalled()
    })

    it('GITHUB_TOKEN wins whatever the key order in the env', async () => {
      const gh = ghGives('test-token-gh-1')
      const env = { GH_TOKEN: 'test-token-env-2', GITHUB_TOKEN: 'test-token-env-1' }
      await expect(lookup({ env, ghToken: gh })).resolves.toBe('test-token-env-1')
      expect(gh).not.toHaveBeenCalled()
    })

    it('GITHUB_TOKEN alone wins over gh', async () => {
      const gh = ghGives('test-token-gh-1')
      const env = { GITHUB_TOKEN: 'test-token-env-1' }
      await expect(lookup({ env, ghToken: gh })).resolves.toBe('test-token-env-1')
      expect(gh).not.toHaveBeenCalled()
    })

    it('GH_TOKEN wins over gh', async () => {
      const gh = ghGives('test-token-gh-1')
      const env = { GH_TOKEN: 'test-token-env-2' }
      await expect(lookup({ env, ghToken: gh })).resolves.toBe('test-token-env-2')
      expect(gh).not.toHaveBeenCalled()
    })

    it('GH_TOKEN is used when GITHUB_TOKEN is undefined', async () => {
      const gh = ghGives('test-token-gh-1')
      const env = { GITHUB_TOKEN: undefined, GH_TOKEN: 'test-token-env-2' }
      await expect(lookup({ env, ghToken: gh })).resolves.toBe('test-token-env-2')
      expect(gh).not.toHaveBeenCalled()
    })

    it('gh is used, once, when both env keys are unset', async () => {
      const gh = ghGives('test-token-gh-1')
      await expect(lookup({ env: {}, ghToken: gh })).resolves.toBe('test-token-gh-1')
      expect(gh).toHaveBeenCalledTimes(1)
    })

    it('gh is used when both env keys are undefined', async () => {
      const gh = ghGives('test-token-gh-1')
      const env = { GITHUB_TOKEN: undefined, GH_TOKEN: undefined }
      await expect(lookup({ env, ghToken: gh })).resolves.toBe('test-token-gh-1')
      expect(gh).toHaveBeenCalledTimes(1)
    })

    it('only the exact key names count', async () => {
      const gh = ghGives('test-token-gh-1')
      const env = {
        github_token: 'test-token-env-3',
        gh_token: 'test-token-env-4',
        GITHUB_TOKEN_X: 'test-token-env-5',
        GH_TOKEN_X: 'test-token-env-6',
        GH_ENTERPRISE_TOKEN: 'test-token-env-7',
        GITHUB_PAT: 'test-token-env-8',
        ' GITHUB_TOKEN': 'test-token-env-9',
      }
      await expect(lookup({ env, ghToken: gh })).resolves.toBe('test-token-gh-1')
      expect(gh).toHaveBeenCalledTimes(1)
    })

    it('reads a frozen env and does not change it', async () => {
      const env = Object.freeze({ GH_TOKEN: ' test-token-env-2 ' })
      await expect(lookup({ env, ghToken: ghGives(null) })).resolves.toBe('test-token-env-2')
      expect(env).toStrictEqual({ GH_TOKEN: ' test-token-env-2 ' })
    })
  })

  describe('the defaults: process.env and readGhToken', () => {
    it('with no options, GITHUB_TOKEN in process.env wins', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'test-token-env-1')
      vi.stubEnv('GH_TOKEN', 'test-token-env-2')
      await expect(findToken()).resolves.toBe('test-token-env-1')
      await expect(findToken({})).resolves.toBe('test-token-env-1')
      await expect(getToken()).resolves.toBe('test-token-env-1')
      expect(execFileMock).not.toHaveBeenCalled()
    })

    it('with no env option, GH_TOKEN in process.env is next', async () => {
      vi.stubEnv('GITHUB_TOKEN', '')
      vi.stubEnv('GH_TOKEN', 'test-token-env-2')
      const gh = ghGives('test-token-gh-1')
      await expect(findToken({ ghToken: gh })).resolves.toBe('test-token-env-2')
      expect(gh).not.toHaveBeenCalled()
    })

    it('with no ghToken option, gh auth token runs', async () => {
      answer(null, 'test-token-gh-2\n')
      await expect(findToken({ env: {} })).resolves.toBe('test-token-gh-2')
      expect(execFileMock).toHaveBeenCalledTimes(1)
      clearTokenCache()
      await expect(getToken({ env: {} })).resolves.toBe('test-token-gh-2')
      expect(execFileMock).toHaveBeenCalledTimes(2)
    })

    it('with no ghToken option and no gh login, the lookup fails', async () => {
      answer(exitError('not logged in'))
      expectNoTokenError(await rejectionOf(findToken({ env: {} })))
      expectNoTokenError(await rejectionOf(getToken({ env: {} })))
    })
  })
})

describe('item 2: the no-token error', () => {
  it('NO_TOKEN_MESSAGE is the plain hint', () => {
    expect(NO_TOKEN_MESSAGE).toBe(
      'No GitHub token found. Set GITHUB_TOKEN or GH_TOKEN, or run gh auth login.',
    )
  })

  const NO_TOKEN_GH: [string, () => GhToken][] = [
    ['gives null', () => ghGives(null)],
    ['gives an empty string', () => ghGives('')],
    ['gives a blank string', () => ghGives(' \t\r\n ')],
    ['gives undefined', () => ghGives(undefined)],
    ['gives a number', () => ghGives(123)],
    ['gives true', () => ghGives(true)],
    ['gives a list', () => ghGives(['test-token-gh-1'])],
    ['gives a Buffer', () => ghGives(Buffer.from('test-token-gh-1'))],
    ['gives an object with toString', () => ghGives({ toString: () => 'test-token-gh-1' })],
    [
      'throws',
      () =>
        vi.fn<GhToken>(() => {
          throw new Error('gh broke')
        }),
    ],
    ['rejects with an Error', () => vi.fn<GhToken>(() => Promise.reject(new Error('gh broke')))],
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- a gh fake may reject with any value
    ['rejects with a string', () => vi.fn<GhToken>(() => Promise.reject('gh broke'))],
  ]

  describe.each(LOOKUPS)('%s', (_name, lookup) => {
    it.each(NO_TOKEN_GH)('no env token and gh %s: GITHUB_ERROR', async (_case, makeGh) => {
      const gh = makeGh()
      expectNoTokenError(await rejectionOf(lookup({ env: {}, ghToken: gh })))
      expect(gh).toHaveBeenCalledTimes(1)
    })

    it('blank env tokens and gh null: GITHUB_ERROR', async () => {
      const env = { GITHUB_TOKEN: '  ', GH_TOKEN: '\n' }
      expectNoTokenError(await rejectionOf(lookup({ env, ghToken: ghGives(null) })))
    })

    it('the error is a HydraError from the core', async () => {
      const err = await rejectionOf(lookup({ env: {}, ghToken: ghGives(null) }))
      expect(err).toBeInstanceOf(core.HydraError)
      expect(err).toBeInstanceOf(Error)
      expect((err as Error).name).toBe('HydraError')
    })
  })
})

describe('item 3: the value rule', () => {
  const BLANK = ['', ' ', '   ', '\t', '\n', '\r', '\r\n', ' \t\r\n ']

  describe.each(LOOKUPS)('%s', (_name, lookup) => {
    it.each([
      ['  test-token-env-1  ', 'test-token-env-1'],
      ['\ttest-token-env-1\n', 'test-token-env-1'],
      ['test-token-env-1\r\n', 'test-token-env-1'],
      [' test-token env-1 ', 'test-token env-1'],
    ])('GITHUB_TOKEN %j gives %j', async (value, expected) => {
      const gh = ghGives('test-token-gh-1')
      const env = { GITHUB_TOKEN: value, GH_TOKEN: 'test-token-env-2' }
      await expect(lookup({ env, ghToken: gh })).resolves.toBe(expected)
      expect(gh).not.toHaveBeenCalled()
    })

    it('GH_TOKEN is trimmed', async () => {
      const env = { GH_TOKEN: '\t test-token-env-2 \n' }
      await expect(lookup({ env, ghToken: ghGives(null) })).resolves.toBe('test-token-env-2')
    })

    it.each([
      ['test-token-gh-1\n', 'test-token-gh-1'],
      ['  test-token-gh-1\r\n', 'test-token-gh-1'],
    ])('gh output %j gives %j', async (output, expected) => {
      await expect(lookup({ env: {}, ghToken: ghGives(output) })).resolves.toBe(expected)
    })

    it.each(BLANK)('a blank GITHUB_TOKEN %j is skipped for GH_TOKEN', async (value) => {
      const gh = ghGives('test-token-gh-1')
      const env = { GITHUB_TOKEN: value, GH_TOKEN: 'test-token-env-2' }
      await expect(lookup({ env, ghToken: gh })).resolves.toBe('test-token-env-2')
      expect(gh).not.toHaveBeenCalled()
    })

    it.each(BLANK)('a blank GH_TOKEN %j is skipped for gh', async (value) => {
      const gh = ghGives('test-token-gh-1')
      await expect(lookup({ env: { GH_TOKEN: value }, ghToken: gh })).resolves.toBe(
        'test-token-gh-1',
      )
      expect(gh).toHaveBeenCalledTimes(1)
    })

    it('both env keys blank go on to gh', async () => {
      const gh = ghGives(' test-token-gh-1 ')
      const env = { GITHUB_TOKEN: ' \t', GH_TOKEN: '\r\n' }
      await expect(lookup({ env, ghToken: gh })).resolves.toBe('test-token-gh-1')
      expect(gh).toHaveBeenCalledTimes(1)
    })

    it('an env value that is not a string is skipped', async () => {
      const gh = ghGives('test-token-gh-1')
      const env = { GITHUB_TOKEN: 123, GH_TOKEN: { toString: () => 'x' } } as unknown as Env
      await expect(lookup({ env, ghToken: gh })).resolves.toBe('test-token-gh-1')
      expect(gh).toHaveBeenCalledTimes(1)
    })
  })
})

describe('item 4: readGhToken runs gh auth token', () => {
  it('GH_TOKEN_TIMEOUT_MS is 5000', () => {
    expect(GH_TOKEN_TIMEOUT_MS).toBe(5000)
  })

  it('calls execFile with gh, auth token, a 5000 ms timeout and no shell', async () => {
    answer(null, 'test-token-gh-1\n')
    await readGhToken()
    expect(execFileMock).toHaveBeenCalledTimes(1)
    expect(execFileMock).toHaveBeenCalledWith(
      'gh',
      ['auth', 'token'],
      expect.objectContaining({ timeout: 5000 }),
      expect.any(Function),
    )
    const options = execFileMock.mock.calls[0]?.[2] as { shell?: unknown }
    expect(options.shell ?? false).toBe(false)
  })

  it.each(['test-token-gh-1', 'test-token-gh-1\n'])('gives the stdout %j', async (stdout) => {
    answer(null, stdout)
    await expect(readGhToken()).resolves.toBe(stdout)
  })

  it('gives the stdout when gh also writes to stderr', async () => {
    answer(null, 'test-token-gh-1\n', 'a warning from gh\n')
    await expect(readGhToken()).resolves.toBe('test-token-gh-1\n')
  })

  it('gives null when gh exits with an error', async () => {
    answer(exitError('not logged in to any hosts'))
    await expect(readGhToken()).resolves.toBeNull()
  })

  it('gives null on an error even when there is stdout', async () => {
    answer(exitError('failed'), 'test-token-gh-1\n')
    await expect(readGhToken()).resolves.toBeNull()
  })

  it('gives null when gh times out', async () => {
    answer(timeoutError(), 'test-token-gh-1')
    await expect(readGhToken()).resolves.toBeNull()
  })

  it('gives null when there is no gh', async () => {
    answer(noGhError())
    await expect(readGhToken()).resolves.toBeNull()
  })

  it('gives null when execFile throws', async () => {
    execFileMock.mockImplementation(() => {
      throw new TypeError('bad spawn')
    })
    await expect(readGhToken()).resolves.toBeNull()
    expect(execFileMock).toHaveBeenCalledTimes(1)
  })

  it('runs gh again on each call', async () => {
    answer(null, 'test-token-gh-1\n')
    await readGhToken()
    await readGhToken()
    expect(execFileMock).toHaveBeenCalledTimes(2)
  })

  it('is the default ghToken: its trimmed stdout is the token', async () => {
    answer(null, '  test-token-gh-3\n')
    await expect(findToken({ env: {} })).resolves.toBe('test-token-gh-3')
  })

  it.each([
    ['an exit error', exitError('not logged in')],
    ['a timeout', timeoutError()],
    ['no gh', noGhError()],
  ])('as the default ghToken, %s gives the no-token error', async (_case, error) => {
    answer(error)
    expectNoTokenError(await rejectionOf(findToken({ env: {} })))
  })

  it('as the default ghToken, a blank stdout gives the no-token error', async () => {
    answer(null, ' \n')
    expectNoTokenError(await rejectionOf(findToken({ env: {} })))
  })
})

describe('item 5: the cache', () => {
  it('a second getToken gives the first token and reads no env, even with new options', async () => {
    const first = ghGives('test-token-gh-1')
    await expect(
      getToken({ env: { GITHUB_TOKEN: 'test-token-env-1' }, ghToken: first }),
    ).resolves.toBe('test-token-env-1')
    const { env, reads } = watchedEnv({ GITHUB_TOKEN: 'test-token-env-2' })
    const second = ghGives('test-token-gh-2')
    await expect(getToken({ env, ghToken: second })).resolves.toBe('test-token-env-1')
    expect(reads).toEqual([])
    expect(first).not.toHaveBeenCalled()
    expect(second).not.toHaveBeenCalled()
  })

  it('a token from gh is cached: gh runs once', async () => {
    const gh = ghGives('test-token-gh-1')
    await expect(getToken({ env: {}, ghToken: gh })).resolves.toBe('test-token-gh-1')
    await expect(getToken({ env: {}, ghToken: gh })).resolves.toBe('test-token-gh-1')
    const other = ghGives('test-token-gh-2')
    const { env, reads } = watchedEnv({ GH_TOKEN: 'test-token-env-2' })
    await expect(getToken({ env, ghToken: other })).resolves.toBe('test-token-gh-1')
    expect(gh).toHaveBeenCalledTimes(1)
    expect(other).not.toHaveBeenCalled()
    expect(reads).toEqual([])
  })

  it('getToken with no options gives the cached token', async () => {
    await getToken({ env: { GH_TOKEN: 'test-token-env-2' }, ghToken: ghGives(null) })
    vi.stubEnv('GITHUB_TOKEN', 'test-token-env-9')
    vi.stubEnv('GH_TOKEN', 'test-token-env-9')
    await expect(getToken()).resolves.toBe('test-token-env-2')
    expect(execFileMock).not.toHaveBeenCalled()
  })

  it('two calls at once share one lookup: gh runs once', async () => {
    const answerGh = deferred<string | null>()
    const gh = vi.fn<GhToken>(() => answerGh.promise)
    const other = ghGives('test-token-gh-2')
    const one = getToken({ env: {}, ghToken: gh })
    const two = getToken({ env: { GITHUB_TOKEN: 'test-token-env-1' }, ghToken: other })
    answerGh.resolve('test-token-gh-1')
    await expect(one).resolves.toBe('test-token-gh-1')
    await expect(two).resolves.toBe('test-token-gh-1')
    expect(gh).toHaveBeenCalledTimes(1)
    expect(other).not.toHaveBeenCalled()
  })

  it('two calls at once share a failed lookup, and both fail', async () => {
    const answerGh = deferred<string | null>()
    const gh = vi.fn<GhToken>(() => answerGh.promise)
    const one = rejectionOf(getToken({ env: {}, ghToken: gh }))
    const two = rejectionOf(getToken({ env: {}, ghToken: gh }))
    answerGh.resolve(null)
    expectNoTokenError(await one)
    expectNoTokenError(await two)
    expect(gh).toHaveBeenCalledTimes(1)
  })

  it('a failed lookup is not cached: the next call looks again', async () => {
    const none = ghGives(null)
    expectNoTokenError(await rejectionOf(getToken({ env: {}, ghToken: none })))
    const gh = ghGives('test-token-gh-1')
    await expect(getToken({ env: {}, ghToken: gh })).resolves.toBe('test-token-gh-1')
    expect(gh).toHaveBeenCalledTimes(1)
    await expect(getToken({ env: { GITHUB_TOKEN: 'test-token-env-1' } })).resolves.toBe(
      'test-token-gh-1',
    )
  })

  it('a failed lookup is not cached: an env token found next time wins', async () => {
    expectNoTokenError(await rejectionOf(getToken({ env: {}, ghToken: ghGives(null) })))
    const env = { GH_TOKEN: 'test-token-env-2' }
    await expect(getToken({ env, ghToken: ghGives(null) })).resolves.toBe('test-token-env-2')
  })

  it('clearTokenCache makes the next call look again', async () => {
    await expect(getToken({ env: { GITHUB_TOKEN: 'test-token-env-1' } })).resolves.toBe(
      'test-token-env-1',
    )
    clearTokenCache()
    const gh = ghGives('test-token-gh-1')
    await expect(getToken({ env: { GH_TOKEN: 'test-token-env-2' }, ghToken: gh })).resolves.toBe(
      'test-token-env-2',
    )
    clearTokenCache()
    await expect(getToken({ env: {}, ghToken: gh })).resolves.toBe('test-token-gh-1')
    expect(gh).toHaveBeenCalledTimes(1)
  })

  it('clearTokenCache with no cache does not throw', () => {
    expect(() => {
      clearTokenCache()
      clearTokenCache()
    }).not.toThrow()
  })

  it('clearTokenCache forgets a running lookup; its token does not come back later', async () => {
    const answerGh = deferred<string | null>()
    const old = getToken({ env: {}, ghToken: vi.fn<GhToken>(() => answerGh.promise) })
    clearTokenCache()
    await expect(getToken({ env: { GITHUB_TOKEN: 'test-token-env-1' } })).resolves.toBe(
      'test-token-env-1',
    )
    answerGh.resolve('test-token-gh-1')
    await expect(old).resolves.toBe('test-token-gh-1')
    const gh = ghGives('test-token-gh-2')
    await expect(getToken({ env: {}, ghToken: gh })).resolves.toBe('test-token-env-1')
    expect(gh).not.toHaveBeenCalled()
  })

  it('a forgotten lookup that fails later does not drop the new cached token', async () => {
    const answerGh = deferred<string | null>()
    const old = rejectionOf(getToken({ env: {}, ghToken: vi.fn<GhToken>(() => answerGh.promise) }))
    clearTokenCache()
    await expect(getToken({ env: { GITHUB_TOKEN: 'test-token-env-1' } })).resolves.toBe(
      'test-token-env-1',
    )
    answerGh.resolve(null)
    expectNoTokenError(await old)
    const gh = ghGives('test-token-gh-2')
    const env = { GITHUB_TOKEN: 'test-token-env-2' }
    await expect(getToken({ env, ghToken: gh })).resolves.toBe('test-token-env-1')
    expect(gh).not.toHaveBeenCalled()
  })

  it('findToken has no cache', async () => {
    await expect(findToken({ env: { GITHUB_TOKEN: 'test-token-env-1' } })).resolves.toBe(
      'test-token-env-1',
    )
    await expect(findToken({ env: { GITHUB_TOKEN: 'test-token-env-2' } })).resolves.toBe(
      'test-token-env-2',
    )
    const gh = ghGives('test-token-gh-1')
    await expect(findToken({ env: {}, ghToken: gh })).resolves.toBe('test-token-gh-1')
    await expect(findToken({ env: {}, ghToken: gh })).resolves.toBe('test-token-gh-1')
    expect(gh).toHaveBeenCalledTimes(2)
  })

  it('findToken does not fill the getToken cache', async () => {
    await findToken({ env: { GITHUB_TOKEN: 'test-token-env-1' } })
    await expect(getToken({ env: { GITHUB_TOKEN: 'test-token-env-2' } })).resolves.toBe(
      'test-token-env-2',
    )
  })
})

describe('item 6: no logging', () => {
  const SECRET = 'test-token-secret-6'

  /** Spies on every way to write to stdout or stderr and gives what was written. */
  function watchOutput(): () => unknown[][] {
    const spies = [
      vi.spyOn(process.stdout, 'write').mockImplementation(() => true),
      vi.spyOn(process.stderr, 'write').mockImplementation(() => true),
      vi.spyOn(console, 'log').mockImplementation(() => undefined),
      vi.spyOn(console, 'info').mockImplementation(() => undefined),
      vi.spyOn(console, 'warn').mockImplementation(() => undefined),
      vi.spyOn(console, 'error').mockImplementation(() => undefined),
      vi.spyOn(console, 'debug').mockImplementation(() => undefined),
    ]
    return () => spies.flatMap((spy) => spy.mock.calls as unknown[][])
  }

  /** Checks that an error holds the secret nowhere: message, cause, stack or fields. */
  function expectNoSecret(err: unknown): void {
    expect(err).toBeInstanceOf(Error)
    const error = err as Error
    expect(error.message).not.toContain(SECRET)
    expect(error.cause).toBeUndefined()
    expect(String(error.stack)).not.toContain(SECRET)
    expect(inspect(error, { depth: 10, showHidden: true })).not.toContain(SECRET)
  }

  describe.each(LOOKUPS)('%s', (_name, lookup) => {
    it('a lookup that finds a token in the env writes nothing', async () => {
      const written = watchOutput()
      await expect(lookup({ env: { GITHUB_TOKEN: SECRET } })).resolves.toBe(SECRET)
      expect(written()).toEqual([])
    })

    it('a lookup that finds a token from gh writes nothing', async () => {
      const written = watchOutput()
      await expect(lookup({ env: {}, ghToken: ghGives(`${SECRET}\n`) })).resolves.toBe(SECRET)
      expect(written()).toEqual([])
    })

    it('a lookup that fails writes nothing', async () => {
      const written = watchOutput()
      expectNoTokenError(await rejectionOf(lookup({ env: {}, ghToken: ghGives(null) })))
      expect(written()).toEqual([])
    })

    it('a gh that throws an error holding a token: the error does not hold it', async () => {
      const written = watchOutput()
      const gh = vi.fn<GhToken>(() => {
        throw new Error(`gh failed for ${SECRET}`)
      })
      const err = await rejectionOf(lookup({ env: {}, ghToken: gh }))
      expectNoTokenError(err)
      expectNoSecret(err)
      expect(written()).toEqual([])
    })

    it('a gh that rejects with an error holding a token: the error does not hold it', async () => {
      const written = watchOutput()
      const gh = vi.fn<GhToken>(() =>
        Promise.reject(Object.assign(new Error(`gh failed: ${SECRET}`), { token: SECRET })),
      )
      const err = await rejectionOf(lookup({ env: {}, ghToken: gh }))
      expectNoTokenError(err)
      expectNoSecret(err)
      expect(written()).toEqual([])
    })

    it('a gh that rejects with a string holding a token: the error does not hold it', async () => {
      const written = watchOutput()
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- a gh fake may reject with any value
      const gh = vi.fn<GhToken>(() => Promise.reject(`gh failed: ${SECRET}`))
      const err = await rejectionOf(lookup({ env: {}, ghToken: gh }))
      expectNoTokenError(err)
      expectNoSecret(err)
      expect(written()).toEqual([])
    })

    it('the default gh failing with a token in its error and stderr: no leak', async () => {
      const written = watchOutput()
      answer(exitError(`bad token ${SECRET}`), SECRET, `bad token ${SECRET}\n`)
      const err = await rejectionOf(lookup({ env: {} }))
      expectNoTokenError(err)
      expectNoSecret(err)
      expect(written()).toEqual([])
    })
  })

  it('readGhToken writes nothing when it works or fails', async () => {
    const written = watchOutput()
    answer(null, `${SECRET}\n`)
    await expect(readGhToken()).resolves.toBe(`${SECRET}\n`)
    answer(exitError(`bad token ${SECRET}`), '', `bad token ${SECRET}\n`)
    await expect(readGhToken()).resolves.toBeNull()
    execFileMock.mockImplementation(() => {
      throw new Error(`spawn failed ${SECRET}`)
    })
    await expect(readGhToken()).resolves.toBeNull()
    expect(written()).toEqual([])
  })
})

describe('item 7: core exports', () => {
  it('src/core/index.ts gives the same exports as token.ts', () => {
    expect(core.getToken).toBe(token.getToken)
    expect(core.findToken).toBe(token.findToken)
    expect(core.readGhToken).toBe(token.readGhToken)
    expect(core.clearTokenCache).toBe(token.clearTokenCache)
    expect(core.TOKEN_ENV_KEYS).toBe(token.TOKEN_ENV_KEYS)
    expect(core.GH_TOKEN_TIMEOUT_MS).toBe(token.GH_TOKEN_TIMEOUT_MS)
    expect(core.NO_TOKEN_MESSAGE).toBe(token.NO_TOKEN_MESSAGE)
  })

  it('each function is a function', () => {
    for (const fn of [core.getToken, core.findToken, core.readGhToken, core.clearTokenCache]) {
      expect(typeof fn).toBe('function')
    }
  })

  it('the core exports work as the module ones do', async () => {
    const options: core.TokenOptions = {
      env: { GH_TOKEN: 'test-token-env-2' },
      ghToken: ghGives(null),
    }
    await expect(core.findToken(options)).resolves.toBe('test-token-env-2')
    await expect(core.getToken(options)).resolves.toBe('test-token-env-2')
    core.clearTokenCache()
    await expect(core.getToken({ env: { GITHUB_TOKEN: 'test-token-env-1' } })).resolves.toBe(
      'test-token-env-1',
    )
    expect(core.TOKEN_ENV_KEYS).toEqual(['GITHUB_TOKEN', 'GH_TOKEN'])
    expect(core.GH_TOKEN_TIMEOUT_MS).toBe(5000)
    expect(core.NO_TOKEN_MESSAGE).toBe(NO_TOKEN_MESSAGE)
  })

  it('the older core exports are still there', () => {
    expect(typeof core.HydraError).toBe('function')
    expect(typeof core.runPlace).toBe('function')
    expect(typeof core.checkCommand).toBe('function')
  })
})
