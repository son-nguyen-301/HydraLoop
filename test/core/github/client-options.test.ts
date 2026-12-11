// Acceptance tests for HL-306 item 9: createClient checks the type of fetch, sleep, now, token
// and log, and turns a getter that throws into the fixed TypeError of its key. The cases come
// from .hydraloop/specs/HL-306/spec.md.
//
// No test calls GitHub or reads a real token. Every option is a spy, the global fetch is a spy,
// and getToken is wrapped in a spy, so a call to any of them shows. Every value is made up.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { HydraError } from '../../../src/core/errors.js'
import { createClient } from '../../../src/core/github/client.js'
import type { ClientOptions, GitHubClient } from '../../../src/core/github/client.js'
import { RestGitHubClient } from '../../../src/core/github/rest-client.js'
import type { Fetch, Sleep } from '../../../src/core/github/request.js'

// getToken is the default token. Wrap it in a spy so a read through the default shows too.
const { getTokenSpy } = vi.hoisted(() => ({ getTokenSpy: vi.fn() }))

vi.mock('../../../src/core/github/token.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../src/core/github/token.js')>()
  getTokenSpy.mockImplementation(() => Promise.resolve('test-token-env-1'))
  return { ...real, getToken: getTokenSpy }
})

/** A marker put in bad values, so a test can check that an error does not echo it. */
const PROBE = 'probe7'

const CONFIG_MESSAGE = 'createClient: config.repo must be owner/name'
const LOGIN_MESSAGE = 'createClient: options.login must be a GitHub login'
const LOG_MESSAGE = 'createClient: options.log must have a debug function'

/** The four options that must be functions. */
const FUNCTION_KEYS = ['fetch', 'sleep', 'now', 'token'] as const

function functionMessage(key: string): string {
  return `createClient: options.${key} must be a function`
}

interface Spies {
  readonly fetch: Mock<Fetch>
  readonly sleep: Mock<Sleep>
  readonly now: Mock<() => number>
  readonly token: Mock<() => Promise<string>>
  readonly debug: Mock<(message: string) => void>
  readonly globalFetch: Mock<Fetch>
}

let spies: Spies

/** Options with a spy for each of the five request options, then extra. */
function spyOptions(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    fetch: spies.fetch,
    sleep: spies.sleep,
    now: spies.now,
    token: spies.token,
    log: { debug: spies.debug },
    ...extra,
  }
}

/** Fails the test if any spy, the global fetch or getToken was called. */
function expectNothingCalled(): void {
  expect(spies.fetch).not.toHaveBeenCalled()
  expect(spies.sleep).not.toHaveBeenCalled()
  expect(spies.now).not.toHaveBeenCalled()
  expect(spies.token).not.toHaveBeenCalled()
  expect(spies.debug).not.toHaveBeenCalled()
  expect(spies.globalFetch).not.toHaveBeenCalled()
  expect(getTokenSpy).not.toHaveBeenCalled()
}

/** createClient with any values, past the types. */
function build(config: unknown, options?: unknown): GitHubClient {
  return (createClient as (config: unknown, options?: unknown) => GitHubClient)(config, options)
}

/** What the call throws, or undefined when it does not throw. */
function thrownBy(run: () => unknown): unknown {
  try {
    run()
  } catch (err) {
    return err
  }
  return undefined
}

/** The error a getter throws, so a test can check it does not come through. */
class GetterError extends Error {}

/** An object with these keys whose key has a getter that throws a GetterError. */
function throwingKey(key: string, base: Record<string, unknown> = {}): Record<string, unknown> {
  return Object.defineProperty({ ...base }, key, {
    get(): never {
      throw new GetterError(PROBE)
    },
    enumerable: true,
  })
}

/** A TypeError (not a HydraError, not the getter's error) with exactly this message. */
function expectTypeError(err: unknown, message: string): void {
  expect(err).toBeInstanceOf(TypeError)
  expect(err).not.toBeInstanceOf(HydraError)
  expect(err).not.toBeInstanceOf(GetterError)
  const text = (err as Error).message
  expect(text).toBe(message)
  expect(text.toLowerCase()).not.toContain(PROBE)
}

/** The client as a RestGitHubClient, so its options can be read. */
function asRest(client: GitHubClient): RestGitHubClient {
  expect(client).toBeInstanceOf(RestGitHubClient)
  return client as RestGitHubClient
}

beforeEach(() => {
  spies = {
    fetch: vi.fn<Fetch>(() => Promise.reject(new Error('fetch must not be called'))),
    sleep: vi.fn<Sleep>(() => Promise.resolve()),
    now: vi.fn(() => 1_800_000_000_000),
    token: vi.fn(() => Promise.resolve('test-token-1')),
    debug: vi.fn<(message: string) => void>(),
    globalFetch: vi.fn<Fetch>(() => Promise.reject(new Error('fetch must not be called'))),
  }
  vi.stubGlobal('fetch', spies.globalFetch)
  vi.stubEnv('GITHUB_TOKEN', 'test-token-env-1')
  vi.stubEnv('GH_TOKEN', 'test-token-env-2')
  getTokenSpy.mockClear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('item 9: fetch, sleep, now and token must be functions', () => {
  const notFunctions: [string, unknown][] = [
    ['a string', PROBE],
    ['an empty string', ''],
    ['a number', 7],
    ['0', 0],
    ['null', null],
    ['an object', { call: PROBE }],
    ['an array', [() => PROBE]],
    ['true', true],
    ['a symbol', Symbol(PROBE)],
    ['a bigint', 7n],
  ]

  for (const key of FUNCTION_KEYS) {
    it.each(notFunctions)(`refuses ${key} as %s`, (_name, value) => {
      const err = thrownBy(() => build({ repo: 'o/r' }, spyOptions({ [key]: value })))
      expectTypeError(err, functionMessage(key))
      expectNothingCalled()
    })

    it(`refuses ${key} whose getter throws, with the fixed message`, () => {
      const err = thrownBy(() => build({ repo: 'o/r' }, throwingKey(key, spyOptions())))
      expectTypeError(err, functionMessage(key))
      expectNothingCalled()
    })

    it(`takes ${key} as an async function and as a class`, () => {
      const asyncFn = async (): Promise<string> => {
        await Promise.resolve()
        return 'test-token-1'
      }
      class Fake {}
      for (const value of [asyncFn, Fake]) {
        const client = asRest(build({ repo: 'o/r' }, { [key]: value }))
        expect((client.options as Record<string, unknown>)[key]).toBe(value)
      }
      expectNothingCalled()
    })
  }

  it('checks the keys in the order fetch, sleep, now, token, log, login', () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ login: '', log: null, token: 1, now: 1, sleep: 1, fetch: 1 }, functionMessage('fetch')],
      [{ login: '', log: null, token: 1, now: 1, sleep: 1 }, functionMessage('sleep')],
      [{ login: '', log: null, token: 1, now: 1 }, functionMessage('now')],
      [{ login: '', log: null, token: 1 }, functionMessage('token')],
      [{ login: '', log: null }, LOG_MESSAGE],
      [{ login: '' }, LOGIN_MESSAGE],
    ]
    for (const [options, message] of cases) {
      expectTypeError(
        thrownBy(() => build({ repo: 'o/r' }, options)),
        message,
      )
    }
    expectNothingCalled()
  })

  it('checks config and the options object first', () => {
    expectTypeError(
      thrownBy(() => build({ repo: '' }, { fetch: PROBE })),
      CONFIG_MESSAGE,
    )
    expectTypeError(
      thrownBy(() => build({ repo: 'o/r' }, Object.assign([], { fetch: PROBE }))),
      'createClient: options must be an object',
    )
  })

  it('does not check an option that is undefined or inherited', () => {
    const options = Object.assign(
      Object.create({
        fetch: PROBE,
        sleep: 1,
        now: null,
        token: {},
        log: null,
        login: '',
      }) as object,
      { fetch: undefined, log: undefined },
    )
    const client = asRest(build({ repo: 'o/r' }, options))
    expect(Object.keys(client.options)).toEqual([])
  })
})

describe('item 9: log must have a debug function', () => {
  const badLogs: [string, unknown][] = [
    ['null', null],
    ['a string', PROBE],
    ['a number', 7],
    ['true', true],
    ['an object with no debug', {}],
    ['an object with another call', { info: () => undefined }],
    ['an object whose debug is a string', { debug: PROBE }],
    ['an object whose debug is null', { debug: null }],
    ['an object whose debug is an object', { debug: { call: () => undefined } }],
    ['a function with no debug', () => undefined],
    ['an object whose inherited debug is a string', Object.create({ debug: PROBE }) as object],
    ['an object with no prototype and no debug', Object.create(null) as object],
  ]

  it.each(badLogs)('refuses a log that is %s', (_name, log) => {
    const err = thrownBy(() => build({ repo: 'o/r' }, spyOptions({ log })))
    expectTypeError(err, LOG_MESSAGE)
    expectNothingCalled()
  })

  it('refuses a log whose getter throws, with the fixed message', () => {
    const err = thrownBy(() => build({ repo: 'o/r' }, throwingKey('log', spyOptions())))
    expectTypeError(err, LOG_MESSAGE)
    expectNothingCalled()
  })

  it('refuses a log whose debug getter throws, with the fixed message', () => {
    const err = thrownBy(() => build({ repo: 'o/r' }, spyOptions({ log: throwingKey('debug') })))
    expectTypeError(err, LOG_MESSAGE)
    expectNothingCalled()
  })

  it('refuses a log whose inherited debug getter throws, with the fixed message', () => {
    const log = Object.create(throwingKey('debug')) as object
    const err = thrownBy(() => build({ repo: 'o/r' }, spyOptions({ log })))
    expectTypeError(err, LOG_MESSAGE)
    expectNothingCalled()
  })

  it('takes a log whose debug is inherited, an instance of a class, and keeps it as given', () => {
    class Logger {
      debug(message: string): void {
        spies.debug(message)
      }
    }
    const log = new Logger()
    const client = asRest(build({ repo: 'o/r' }, spyOptions({ log })))
    expect(client.options.log).toBe(log)
    expectNothingCalled()
  })

  it('takes a function with a debug function and keeps it as given', () => {
    const log = Object.assign(() => undefined, { debug: spies.debug })
    const client = asRest(build({ repo: 'o/r' }, spyOptions({ log })))
    expect(client.options.log).toBe(log)
    expectNothingCalled()
  })

  it('takes a log with no prototype and an own debug', () => {
    const log = Object.assign(Object.create(null) as object, { debug: spies.debug })
    const client = asRest(build({ repo: 'o/r' }, spyOptions({ log })))
    expect(client.options.log).toBe(log)
    expectNothingCalled()
  })
})

describe('item 9: a getter that throws on config.repo or login', () => {
  it('turns a getter on config.repo that throws into the config message', () => {
    const err = thrownBy(() => build(throwingKey('repo'), spyOptions()))
    expectTypeError(err, CONFIG_MESSAGE)
    expectNothingCalled()
  })

  it('turns a getter on login that throws into the login message', () => {
    const err = thrownBy(() => build({ repo: 'o/r' }, throwingKey('login', spyOptions())))
    expectTypeError(err, LOGIN_MESSAGE)
    expectNothingCalled()
  })
})

describe('item 9: a good set of options', () => {
  it('still builds a client that keeps each option as given', () => {
    const given = spyOptions({ login: 'test-bot' })
    const client = asRest(build({ repo: 'o/r' }, given))
    expect(client.repo).toEqual({ owner: 'o', name: 'r' })
    const copy = client.options
    expect(Object.isFrozen(copy)).toBe(true)
    expect(Object.keys(copy).sort()).toEqual(['fetch', 'log', 'login', 'now', 'sleep', 'token'])
    expect(copy.fetch).toBe(spies.fetch)
    expect(copy.sleep).toBe(spies.sleep)
    expect(copy.now).toBe(spies.now)
    expect(copy.token).toBe(spies.token)
    expect(copy.log).toBe(given.log)
    expect(copy.login).toBe('test-bot')
    expectNothingCalled()
  })

  it('still builds a client with typed options', () => {
    const options: ClientOptions = {
      fetch: spies.fetch,
      sleep: spies.sleep,
      now: spies.now,
      token: spies.token,
      log: { debug: spies.debug },
    }
    expect(createClient({ repo: 'o/r' }, options)).toBeInstanceOf(RestGitHubClient)
    expect(createClient({ repo: 'o/r' })).toBeInstanceOf(RestGitHubClient)
    expectNothingCalled()
  })
})
