// Acceptance tests for HL-305 items 3 to 8: createClient and the empty real client. The cases
// come from .hydraloop/specs/HL-305/spec.md.
//
// No test calls GitHub or reads a real token. Every option is a spy, the global fetch is a spy,
// and getToken is wrapped in a spy, so a call to any of them shows. Every value is made up.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import * as core from '../../../src/core/index.js'
import { HydraError } from '../../../src/core/errors.js'
import * as clientModule from '../../../src/core/github/client.js'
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

const CONFIG_MESSAGE = 'createClient: config.repo must be owner/name'
const OPTIONS_MESSAGE = 'createClient: options must be an object'
const LOGIN_MESSAGE = 'createClient: options.login must be a GitHub login'

/** The 9 calls and the task that builds each one. */
const CALLS = [
  ['listIssues', 'HL-306'],
  ['getIssue', 'HL-306'],
  ['createIssue', 'HL-306'],
  ['updateIssue', 'HL-306'],
  ['closeIssue', 'HL-306'],
  ['addLabels', 'HL-307'],
  ['removeLabel', 'HL-307'],
  ['listRepoLabels', 'HL-307'],
  ['ensureLabels', 'HL-307'],
] as const

type CallName = (typeof CALLS)[number][0]

/** Typed arguments for each call, as a command would pass them. */
const TYPED_ARGS: Record<CallName, unknown[]> = {
  listIssues: [{ state: 'open', labels: ['task'], milestone: 2 }],
  getIssue: [7],
  createIssue: [{ title: 'HL-999: a task', body: 'text', labels: ['task'], milestone: 1 }],
  updateIssue: [7, { title: 'x', body: 'y', labels: [], milestone: null }, { force: true }],
  closeIssue: [7, 'not_planned'],
  addLabels: [7, ['task', 'P0']],
  removeLabel: [7, 'task'],
  listRepoLabels: [],
  ensureLabels: [[{ name: 'task', color: 'ededed', description: '' }]],
}

/** Odd arguments: none of them fits a call. */
const ODD_ARGS: readonly (readonly unknown[])[] = [
  [],
  [undefined],
  [null],
  [null, null, null],
  ['probe7', {}, []],
  [-1.5, Symbol('probe7'), 1n],
  [NaN, () => 1, new Date(0)],
  [
    {
      get state(): never {
        throw new Error('probe7')
      },
    },
  ],
  [Object.create(null) as object, 'x'.repeat(10_000)],
]

interface Spies {
  readonly fetch: Mock<Fetch>
  readonly sleep: Mock<Sleep>
  readonly now: Mock<() => number>
  readonly token: Mock<() => Promise<string>>
  readonly debug: Mock<(message: string) => void>
  readonly globalFetch: Mock<Fetch>
}

let spies: Spies

/** Options with a spy for each of the five request options. */
function spyOptions(extra: Record<string, unknown> = {}): ClientOptions {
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

/** What the call throws, or undefined when it does not throw. */
function thrownBy(run: () => unknown): unknown {
  try {
    run()
  } catch (err) {
    return err
  }
  return undefined
}

/** createClient with any values, past the types. */
function build(config: unknown, options?: unknown): GitHubClient {
  return (createClient as (config: unknown, options?: unknown) => GitHubClient)(config, options)
}

/** A TypeError (not a HydraError) with exactly this message, which does not hold the value. */
function expectTypeError(err: unknown, message: string, value?: unknown): void {
  expect(err).toBeInstanceOf(TypeError)
  expect(err).not.toBeInstanceOf(HydraError)
  const text = (err as TypeError).message
  expect(text).toBe(message)
  expect(text.toLowerCase()).not.toContain('probe7')
  if (typeof value === 'string' && value !== '' && !message.includes(value)) {
    expect(text).not.toContain(value)
  }
}

/**
 * The client's call as a function that takes anything. By default it runs with the client as
 * this; with a thisArg (undefined for a detached call) it runs with that.
 */
function callOf(
  client: GitHubClient,
  call: CallName,
  thisArg: { readonly value: unknown } = { value: client },
): (...args: unknown[]) => unknown {
  const fn = (client as unknown as Record<CallName, (...args: unknown[]) => unknown>)[call]
  return (...args: unknown[]) => fn.apply(thisArg.value, args)
}

/**
 * Calls it, checks it did not throw and gave a promise, and gives what the promise rejects with.
 * thisArg as in callOf.
 */
async function rejectionOf(
  client: GitHubClient,
  call: CallName,
  args: readonly unknown[],
  thisArg?: { readonly value: unknown },
) {
  let result: unknown
  expect(() => {
    result = callOf(client, call, thisArg)(...args)
  }).not.toThrow()
  expect(result).toBeInstanceOf(Promise)
  const outcome = await (result as Promise<unknown>).then(
    (value) => ({ resolved: true as const, value }),
    (err: unknown) => ({ resolved: false as const, err }),
  )
  expect(outcome.resolved).toBe(false)
  return outcome.resolved ? undefined : outcome.err
}

/** A HydraError, code INTERNAL, exit 22, with exactly this message. */
function expectNotBuilt(err: unknown, call: CallName, task: string): void {
  expect(err).toBeInstanceOf(HydraError)
  const error = err as HydraError
  expect(error.code).toBe('INTERNAL')
  expect(error.exitCode).toBe(22)
  expect(error.message).toBe(`GitHubClient.${call} is not built yet (${task}).`)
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

describe('item 3: config', () => {
  const badConfigs: [string, unknown][] = [
    ['null', null],
    ['undefined', undefined],
    ['an array', [['repo', 'o/r']]],
    ['an array with a repo key', Object.assign(['o'], { repo: 'o/r' })],
    ['a string', 'o/r'],
    ['a number', 42],
    ['an object with no repo', {}],
    ['an object with another key', { repository: 'o/r' }],
    ['an inherited repo', Object.create({ repo: 'o/r' }) as object],
    ['a function with an own repo', Object.assign(function config() {}, { repo: 'a/b' })],
    ['an arrow function with an own repo', Object.assign(() => 'a/b', { repo: 'a/b' })],
  ]

  it.each(badConfigs)('refuses %s', (_name, config) => {
    const err = thrownBy(() => build(config, spyOptions()))
    expectTypeError(err, CONFIG_MESSAGE, config)
    expectNothingCalled()
  })

  const badRepos: unknown[] = [
    '',
    'a',
    'a/b/c',
    ' a/b',
    'a/b ',
    'a/b\nc',
    './b',
    '../b',
    'a/.',
    'a/..',
    42,
    null,
    undefined,
    ['o/r'],
    { owner: 'o', name: 'r' },
    'probe7',
    'probe7/x/y',
    ' probe7/x',
    'probe7/x ',
    'probe7/x\ny',
    '../probe7',
    'probe7/..',
    'probe7 /x',
    'probe7/\u00e9',
  ]

  it.each(badRepos)('refuses the repo %j', (repo) => {
    const err = thrownBy(() => build({ repo }, spyOptions()))
    expectTypeError(err, CONFIG_MESSAGE, repo)
    expectNothingCalled()
  })

  it('checks config before options', () => {
    expectTypeError(
      thrownBy(() => build(null, null)),
      CONFIG_MESSAGE,
    )
    expectTypeError(
      thrownBy(() => build({ repo: 'probe7' }, 'probe7')),
      CONFIG_MESSAGE,
    )
    expectTypeError(
      thrownBy(() => build({ repo: '' }, { login: '' })),
      CONFIG_MESSAGE,
    )
  })

  it('takes a config with more keys, such as a full RepoConfig', () => {
    const client = build({ repo: 'o/r', base_branch: 'main', limits: { daily: 3 } })
    expect(client.repo).toEqual({ owner: 'o', name: 'r' })
  })

  it('takes a config with no prototype', () => {
    const config = Object.assign(Object.create(null) as object, { repo: 'o/r' })
    expect(build(config).repo).toEqual({ owner: 'o', name: 'r' })
  })
})

describe('item 4: options', () => {
  const badOptions: [string, unknown][] = [
    ['null', null],
    ['an array', []],
    ['an array with a login key', Object.assign([], { login: 'probe7' })],
    ['a string', 'probe7'],
    ['a number', 42],
    ['true', true],
    ['a function', () => undefined],
    ['a function with an own login', Object.assign(function options() {}, { login: 'test-bot' })],
    ['a function with the five options', Object.assign(() => undefined, { fetch: () => 1 })],
  ]

  it.each(badOptions)('refuses %s', (_name, options) => {
    const err = thrownBy(() => build({ repo: 'o/r' }, options))
    expectTypeError(err, OPTIONS_MESSAGE, options)
    expectNothingCalled()
  })

  const badLogins: [string, unknown][] = [
    ['empty', ''],
    ['101 characters', 'a'.repeat(101)],
    ['101 characters with a marker', 'probe7'.padEnd(101, 'x')],
    ['with a space', 'probe7 x'],
    ['only a space', ' '],
    ['with a tab', 'probe7\tx'],
    ['with a line break', 'probe7\nx'],
    ['with a carriage return', 'probe7\rx'],
    ['with a non-ASCII character', 'probe7\u00e9'],
    ['with U+007F', 'probe7\u007f'],
    ['with U+0000', 'probe7\u0000'],
    ['with U+2028', 'probe7\u2028'],
    ['a number', 42],
    ['null', null],
    ['an object', { login: 'probe7' }],
    ['a String object', new String('probe7')],
  ]

  it.each(badLogins)('refuses a login %s', (_name, login) => {
    const err = thrownBy(() => build({ repo: 'o/r' }, spyOptions({ login })))
    expectTypeError(err, LOGIN_MESSAGE, login)
    expectNothingCalled()
  })

  it('checks options before login', () => {
    expectTypeError(
      thrownBy(() => build({ repo: 'o/r' }, Object.assign([], { login: '' }))),
      OPTIONS_MESSAGE,
    )
  })

  const goodLogins: [string, string][] = [
    ['of 1 character', 'a'],
    ['of 100 visible ASCII characters', '!'.repeat(50) + '~'.repeat(50)],
    ['of every visible ASCII character', visibleAscii().slice(0, 94)],
    ['with brackets', 'test-bot[bot]'],
  ]

  it.each(goodLogins)('takes a login %s', (_name, login) => {
    const client = asRest(build({ repo: 'o/r' }, spyOptions({ login })))
    expect(client.options.login).toBe(login)
    expectNothingCalled()
  })

  it('takes no options, undefined and {}', () => {
    expect(asRest(createClient({ repo: 'o/r' })).options).toEqual({})
    expect(asRest(createClient({ repo: 'o/r' }, undefined)).options).toEqual({})
    expect(asRest(createClient({ repo: 'o/r' }, {})).options).toEqual({})
    expectNothingCalled()
  })

  it('takes an own login: undefined', () => {
    const client = asRest(createClient({ repo: 'o/r' }, { login: undefined }))
    expect(Object.keys(client.options)).toEqual([])
  })

  it('does not check an inherited login', () => {
    const options = Object.create({ login: '' }) as ClientOptions
    const client = asRest(createClient({ repo: 'o/r' }, options))
    expect(Object.keys(client.options)).toEqual([])
  })

  it('takes options with no prototype', () => {
    const options = Object.assign(Object.create(null) as object, { login: 'bot' })
    expect(asRest(build({ repo: 'o/r' }, options)).options).toEqual({ login: 'bot' })
  })
})

describe('item 5: the client it gives', () => {
  it('gives a RestGitHubClient with a frozen repo split at the /', () => {
    const client = createClient({ repo: 'o/r' })
    expect(client).toBeInstanceOf(RestGitHubClient)
    expect(client.repo).toEqual({ owner: 'o', name: 'r' })
    expect(Object.keys(client.repo).sort()).toEqual(['name', 'owner'])
    expect(Object.isFrozen(client.repo)).toBe(true)
  })

  it.each([
    ['my.org/re-po_1', 'my.org', 're-po_1'],
    ['My.Org/Re-Po_1', 'My.Org', 'Re-Po_1'],
    ['A/b', 'A', 'b'],
    ['.a/..b', '.a', '..b'],
    ['_/-', '_', '-'],
  ])('splits %s with its case kept', (repo, owner, name) => {
    const client = createClient({ repo })
    expect(client.repo).toEqual({ owner, name })
    expect(Object.isFrozen(client.repo)).toBe(true)
  })

  it('keeps only the six own options, as given, in a frozen copy', () => {
    const given = {
      ...spyOptions({ login: 'test-bot' }),
      idempotent: false,
      probe7: 'x',
    }
    const client = asRest(build({ repo: 'o/r' }, given))
    const copy = client.options
    expect(copy).not.toBe(given)
    expect(Object.isFrozen(copy)).toBe(true)
    expect(Object.keys(copy).sort()).toEqual(['fetch', 'log', 'login', 'now', 'sleep', 'token'])
    expect(copy.fetch).toBe(spies.fetch)
    expect(copy.sleep).toBe(spies.sleep)
    expect(copy.now).toBe(spies.now)
    expect(copy.token).toBe(spies.token)
    expect(copy.log).toBe(given.log)
    expect(copy.login).toBe('test-bot')
    expect('idempotent' in copy).toBe(false)
    expect('probe7' in copy).toBe(false)
    expectNothingCalled()
  })

  it('leaves out an option that is undefined', () => {
    const client = asRest(
      createClient(
        { repo: 'o/r' },
        {
          fetch: undefined,
          sleep: spies.sleep,
          now: undefined,
          token: undefined,
          log: undefined,
          login: undefined,
        },
      ),
    )
    expect(Object.keys(client.options)).toEqual(['sleep'])
    expect(client.options.sleep).toBe(spies.sleep)
  })

  it('leaves out an inherited option', () => {
    const options = Object.assign(
      Object.create({ fetch: spies.fetch, login: 'test-bot' }) as object,
      {
        token: spies.token,
      },
    )
    const client = asRest(build({ repo: 'o/r' }, options))
    expect(Object.keys(client.options)).toEqual(['token'])
    expect(client.options.token).toBe(spies.token)
  })

  it('gives a copy that later changes to the given object do not reach', () => {
    const given: Record<string, unknown> = { token: spies.token }
    const client = asRest(build({ repo: 'o/r' }, given))
    given.token = undefined
    given.fetch = spies.fetch
    expect(client.options.token).toBe(spies.token)
    expect(client.options.fetch).toBeUndefined()
  })

  it('gives a frozen empty copy with no options', () => {
    const copy = asRest(createClient({ repo: 'o/r' })).options
    expect(Object.keys(copy)).toEqual([])
    expect(Object.isFrozen(copy)).toBe(true)
  })

  it('gives a new client on each call', () => {
    const one = createClient({ repo: 'o/r' })
    const two = createClient({ repo: 'o/r' })
    expect(one).not.toBe(two)
    expect(one.repo).not.toBe(two.repo)
  })
})

describe('item 6: no token, no fetch, no option', () => {
  it('reads no token and calls no fetch and no option when it builds the client', () => {
    createClient({ repo: 'o/r' }, spyOptions({ login: 'test-bot' }))
    createClient({ repo: 'o/r' })
    expectNothingCalled()
  })

  it('reads no token and calls no fetch and no option on each of the 9 calls', async () => {
    const client = createClient({ repo: 'o/r' }, spyOptions({ login: 'test-bot' }))
    for (const [call] of CALLS) {
      await rejectionOf(client, call, TYPED_ARGS[call])
    }
    expectNothingCalled()
  })

  it('reads no token through getToken and calls no global fetch with no options', async () => {
    const client = createClient({ repo: 'o/r' })
    for (const [call] of CALLS) {
      await rejectionOf(client, call, TYPED_ARGS[call])
    }
    expectNothingCalled()
  })
})

describe('item 7: the empty real client', () => {
  it('has the 9 calls', () => {
    const client = createClient({ repo: 'o/r' })
    for (const [call] of CALLS) {
      expect(typeof client[call]).toBe('function')
    }
  })

  it.each(CALLS)('%s rejects with INTERNAL naming %s', async (call, task) => {
    const client = createClient({ repo: 'o/r' }, spyOptions())
    expectNotBuilt(await rejectionOf(client, call, TYPED_ARGS[call]), call, task)
  })

  it.each(CALLS)('%s rejects the same way with no arguments or odd ones', async (call, task) => {
    const client = createClient({ repo: 'o/r' }, spyOptions())
    for (const args of ODD_ARGS) {
      expectNotBuilt(await rejectionOf(client, call, args), call, task)
    }
    expectNothingCalled()
  })

  it.each(CALLS)(
    '%s on a RestGitHubClient built by hand rejects the same way',
    async (call, task) => {
      const client = new RestGitHubClient({ owner: 'o', name: 'r' }, {})
      expectNotBuilt(await rejectionOf(client, call, TYPED_ARGS[call]), call, task)
      expectNotBuilt(await rejectionOf(client, call, []), call, task)
    },
  )

  it.each(CALLS)('%s called detached from its client rejects the same way', async (call, task) => {
    const client = createClient({ repo: 'o/r' }, spyOptions())
    for (const value of [undefined, null, {}, 'probe7']) {
      expectNotBuilt(await rejectionOf(client, call, TYPED_ARGS[call], { value }), call, task)
      expectNotBuilt(await rejectionOf(client, call, [], { value }), call, task)
    }
    expectNothingCalled()
  })

  it('rejects the same way on const f = client.getIssue; f(1)', async () => {
    const client = createClient({ repo: 'o/r' }, spyOptions())
    // eslint-disable-next-line @typescript-eslint/unbound-method -- the spec calls it detached on purpose
    const f = client.getIssue
    let result: Promise<unknown> | undefined
    expect(() => {
      result = f(1)
    }).not.toThrow()
    expect(result).toBeInstanceOf(Promise)
    await expect(result).rejects.toThrow(
      new HydraError('INTERNAL', 'GitHubClient.getIssue is not built yet (HL-306).'),
    )
    expectNothingCalled()
  })

  it('works through the typed calls with await', async () => {
    const client = createClient({ repo: 'o/r' })
    await expect(client.listIssues()).rejects.toThrow(
      new HydraError('INTERNAL', 'GitHubClient.listIssues is not built yet (HL-306).'),
    )
    await expect(client.getIssue(1)).rejects.toBeInstanceOf(HydraError)
    await expect(client.ensureLabels([])).rejects.toMatchObject({
      code: 'INTERNAL',
      message: 'GitHubClient.ensureLabels is not built yet (HL-307).',
    })
  })
})

describe('item 8: the core barrel', () => {
  it('exports createClient, the same function as client.ts', () => {
    expect(typeof core.createClient).toBe('function')
    expect(core.createClient).toBe(clientModule.createClient)
    expect(core.createClient({ repo: 'o/r' })).toBeInstanceOf(RestGitHubClient)
  })

  it('does not export RestGitHubClient', () => {
    expect('RestGitHubClient' in core).toBe(false)
    expect(Object.keys(core)).not.toContain('RestGitHubClient')
    expect(Object.values(core)).not.toContain(RestGitHubClient)
  })
})

/** The 94 visible ASCII characters, U+0021 to U+007E. */
function visibleAscii(): string {
  let text = ''
  for (let code = 0x21; code <= 0x7e; code++) {
    text += String.fromCharCode(code)
  }
  return text
}
