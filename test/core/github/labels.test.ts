// Acceptance tests for HL-307 items 1 to 7: the four label calls of the real GitHub client and
// the HydraLoop label set. The cases come from .hydraloop/specs/HL-307/spec.md.
//
// No test calls GitHub, the network or a real gh, and no test waits for real time. Each client
// gets a fake fetch that gives a fresh Response per answer, a fake sleep that records its waits,
// a fixed now and a made-up token. The global fetch is a spy and getToken is wrapped in a spy, so
// a call that falls back to a default shows.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import * as core from '../../../src/core/index.js'
import { HydraError } from '../../../src/core/errors.js'
import { createClient } from '../../../src/core/github/client.js'
import type { ClientOptions, GitHubClient } from '../../../src/core/github/client.js'
import { HYDRALOOP_LABELS } from '../../../src/core/github/labels.js'
import { GitHubApiError } from '../../../src/core/github/request.js'
import type { Fetch, Sleep } from '../../../src/core/github/request.js'
import type { Label } from '../../../src/core/github/types.js'

// getToken is the default token. Wrap it in a spy so a read through the default shows, and no
// test can run the real gh.
const { getTokenSpy } = vi.hoisted(() => ({ getTokenSpy: vi.fn() }))

vi.mock('../../../src/core/github/token.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../src/core/github/token.js')>()
  getTokenSpy.mockImplementation(() => Promise.resolve('test-token-env-1'))
  return { ...real, getToken: getTokenSpy }
})

/** A fixed now on a whole second, in ms. */
const NOW = 1_800_000_000_000
const TOKEN = 'test-token-1'
/** A marker put in bad input and in odd answers, so a test can check an error does not echo it. */
const PROBE = 'probe7'

const ORIGIN = 'https://api.github.com'
/** The repo labels path of the repo o/r. */
const LP = '/repos/o/r/labels'
/** The labels path of issue 7. */
const IL7 = '/repos/o/r/issues/7/labels'
/** Page 2 of the repo labels. */
const PAGE2 = `${ORIGIN}${LP}?per_page=100&page=2`

/** The line a write's error ends with when a try got a 5xx or a network error. */
const MAY = ' The change may have gone through; check before you try again.'

const ADD_NUMBER = 'addLabels: number must be a whole number of 1 or more'
const ADD_NAMES = 'addLabels: names must be a list of label names'
const REMOVE_NUMBER = 'removeLabel: number must be a whole number of 1 or more'
const REMOVE_NAME = 'removeLabel: name must be a label name, not . or ..'
const ENSURE_SET = 'ensureLabels: set must be a list of labels'
const ENSURE_NAME = 'ensureLabels: each label name must be text that is not empty'
const ENSURE_COLOR = 'ensureLabels: each label color must be six hex digits with no #'
const ENSURE_DESCRIPTION = 'ensureLabels: each label description must be text'

/** The misfit message of the label mapping. */
const LABEL_MISFIT = `GitHub sent a label HydraLoop cannot read for GET ${LP}.`

/** The 3 keys of Label, in type order. */
const LABEL_KEYS = ['name', 'color', 'description']

/** The label set of the spec table, in order. */
const TABLE: readonly Label[] = [
  { name: 'loop-go', color: '1d76db', description: 'Starts the next HydraLoop run' },
  {
    name: 'found-by-loop',
    color: 'c5def5',
    description: 'Opened by a HydraLoop run during triage',
  },
  {
    name: 'task',
    color: 'fbca04',
    description: 'One piece of work a run can take from pick to merge',
  },
  {
    name: 'manual',
    color: 'e99695',
    description: 'Needs the owner: a live check or a manual step',
  },
  { name: 'P0', color: 'b60205', description: 'Priority 0: do first' },
  { name: 'P1', color: 'd93f0b', description: 'Priority 1: high' },
  {
    name: 'P2',
    color: 'fbca04',
    description: 'Priority 2: normal (no priority label counts as P2)',
  },
  { name: 'P3', color: '0e8a16', description: 'Priority 3: low' },
  { name: 'pin', color: 'f9d0c4', description: 'Puts the issue at the top of its priority group' },
  {
    name: 'size:small',
    color: 'c2e0c6',
    description: 'One area; no new route, page or migration; no decision change',
  },
  { name: 'size:feature', color: 'bfd4f2', description: 'New behaviour, no new or changed screen' },
  {
    name: 'size:full',
    color: 'd4c5f9',
    description: 'A new or changed screen, a migration, a new service or a decision change',
  },
  {
    name: 'parked',
    color: 'cfd3d7',
    description: "Waits on the owner's answer before the task goes on",
  },
]

/** The label of TABLE with this name, as a new object. */
function label(name: string): Label {
  const found = TABLE.find((l) => l.name === name)
  if (found === undefined) throw new Error(`no label ${name} in the table`)
  return { ...found }
}

/** A REST label as GitHub sends it, with keys the client leaves out. */
function restLabel(
  name: string,
  color: string,
  description: unknown,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: 100,
    node_id: 'LA_test_node',
    url: `https://api.github.com/repos/o/r/labels/${encodeURIComponent(name)}`,
    name,
    color,
    default: false,
    description,
    ...extra,
  }
}

/** The JSON text of a label body as ensureLabels sends it: name, color, description. */
function labelBody(l: Label): string {
  return JSON.stringify({ name: l.name, color: l.color, description: l.description })
}

/** Folds only A-Z to a-z, as the spec does (D-039). */
function foldAscii(text: string): string {
  return text.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32))
}

// One answer of the fake fetch: a function that builds a fresh Response (a body reads only
// once), or an error to reject with.
type Answer = (() => Response) | Error

/** A JSON answer. */
function json(status: number, body: unknown, headers: Record<string, string> = {}): Answer {
  return () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
    })
}

/** A text answer, JSON or not. */
function text(status: number, body: string): Answer {
  return () =>
    new Response(body, { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
}

/** An answer with no body. */
function empty(status: number): Answer {
  return () => new Response(null, { status })
}

/** A 201 for a created label. */
function created(l: Label): Answer {
  return json(201, restLabel(l.name, l.color, l.description))
}

/** A fake fetch that gives the answers in order, then rejects. */
function fakeFetch(...answers: Answer[]): Mock<Fetch> {
  let next = 0
  return vi.fn<Fetch>(() => {
    const answer = answers[next]
    next += 1
    if (answer === undefined) {
      return Promise.reject(new Error('the fake fetch has no more answers'))
    }
    if (answer instanceof Error) {
      return Promise.reject(answer)
    }
    return Promise.resolve(answer())
  })
}

/** One request the fake fetch got. */
interface Sent {
  readonly method: string | undefined
  readonly url: string
  readonly origin: string
  readonly path: string
  /** The query, decoded through URL searchParams. */
  readonly params: Record<string, string>
  /** How many query params there are, so a repeated one shows. */
  readonly paramCount: number
  /** Header names in lower case. */
  readonly headers: Record<string, string>
  /** The body text, or undefined when there is none. */
  readonly body: string | undefined
}

interface Setup {
  readonly client: GitHubClient
  readonly fetch: Mock<Fetch>
  readonly sleep: Mock<Sleep>
  readonly token: Mock<() => Promise<string>>
  readonly debug: Mock<(message: string) => void>
  /** The requests, in order. */
  sent(): Sent[]
  /** The waits sleep got, in ms. */
  waits(): number[]
  /** The debug lines, in order. */
  lines(): string[]
}

/** The fakes and a client for o/r that uses them. */
function setup(...answers: Answer[]): Setup {
  const fetch = fakeFetch(...answers)
  const sleep = vi.fn<Sleep>(() => Promise.resolve())
  const token = vi.fn<() => Promise<string>>(() => Promise.resolve(TOKEN))
  const debug = vi.fn<(message: string) => void>()
  const options: ClientOptions = { fetch, sleep, now: () => NOW, token, log: { debug } }
  return {
    client: createClient({ repo: 'o/r' }, options),
    fetch,
    sleep,
    token,
    debug,
    sent: () =>
      fetch.mock.calls.map(([url, init]) => {
        const parsed = new URL(url)
        const body = init.body
        return {
          method: init.method,
          url,
          origin: parsed.origin,
          path: parsed.pathname,
          params: Object.fromEntries(parsed.searchParams.entries()),
          paramCount: [...parsed.searchParams.keys()].length,
          headers: Object.fromEntries(new Headers(init.headers).entries()),
          body: typeof body === 'string' ? body : body == null ? undefined : '<not text>',
        }
      }),
    waits: () => sleep.mock.calls.map((call) => call[0]),
    lines: () => debug.mock.calls.map((call) => call[0]),
  }
}

type CallName = 'addLabels' | 'removeLabel' | 'listRepoLabels' | 'ensureLabels'
type Loose = Record<CallName, (...args: unknown[]) => unknown>

/** The client's calls as functions that take anything, past the types. */
function loose(client: GitHubClient): Loose {
  return client as unknown as Loose
}

/**
 * Runs the call, checks it did not throw and gave a promise that rejects, and gives what it
 * rejects with.
 */
async function rejectionOf(run: () => unknown): Promise<unknown> {
  let result: unknown
  expect(() => {
    result = run()
  }).not.toThrow()
  expect(result).toBeInstanceOf(Promise)
  const outcome = await (result as Promise<unknown>).then(
    () => ({ resolved: true as const }),
    (err: unknown) => ({ resolved: false as const, err }),
  )
  expect(outcome.resolved).toBe(false)
  return outcome.resolved ? undefined : outcome.err
}

/** A TypeError (not a HydraError) with exactly this message, which does not echo the marker. */
function expectTypeError(err: unknown, message: string): void {
  expect(err).toBeInstanceOf(TypeError)
  expect(err).not.toBeInstanceOf(HydraError)
  const msg = (err as Error).message
  expect(msg).toBe(message)
  expect(msg.toLowerCase()).not.toContain(PROBE)
}

/** Nothing was sent and no token was read, through the options or the defaults. */
function expectNothingSent(t: Setup): void {
  expect(t.token).not.toHaveBeenCalled()
  expect(t.fetch).not.toHaveBeenCalled()
  expect(t.sleep).not.toHaveBeenCalled()
  expect(globalFetch).not.toHaveBeenCalled()
  expect(getTokenSpy).not.toHaveBeenCalled()
}

interface Place {
  readonly status: number | null
  readonly method: string
  readonly path: string
}

/** A GitHubApiError, GITHUB_ERROR, exit 21, with this message and place. */
function expectApiError(err: unknown, message: string, place: Place, tries: number): void {
  expect(err).toBeInstanceOf(GitHubApiError)
  const error = err as GitHubApiError
  expect(error.code).toBe('GITHUB_ERROR')
  expect(error.exitCode).toBe(21)
  expect({
    message: error.message,
    status: error.status,
    method: error.method,
    path: error.path,
    tries: error.tries,
  }).toEqual({ message, ...place, tries })
}

/** The label misfit: fixed message, GET of the labels path, status 200, tries 0, no marker. */
function expectLabelMisfit(err: unknown): void {
  expectApiError(err, LABEL_MISFIT, { status: 200, method: 'GET', path: LP }, 0)
  expect((err as Error).message.toLowerCase()).not.toContain(PROBE)
}

/** The value is this Label: exactly the 3 keys in type order, frozen. */
function expectLabel(value: unknown, want: Label): void {
  expect(value).toEqual(want)
  expect(Object.keys(value as object)).toEqual(LABEL_KEYS)
  expect(Object.isFrozen(value)).toBe(true)
}

/** An object whose key has a getter that throws. */
function throwingKey(key: string, base: Record<string, unknown> = {}): Record<string, unknown> {
  return Object.defineProperty({ ...base }, key, {
    get(): never {
      throw new Error(PROBE)
    },
    enumerable: true,
  })
}

/** A Proxy over the target whose getOwnPropertyDescriptor trap throws. */
function descriptorTrapThrows<T extends object>(target: T): T {
  return new Proxy(target, {
    getOwnPropertyDescriptor(): never {
      throw new Error(PROBE)
    },
  })
}

/** A Proxy over the target whose get trap throws. */
function getTrapThrows<T extends object>(target: T): T {
  return new Proxy(target, {
    get(): never {
      throw new Error(PROBE)
    },
  })
}

/** A revoked Proxy over the target: any step on it throws. */
function revoked(target: object): object {
  const { proxy, revoke } = Proxy.revocable(target, {})
  revoke()
  return proxy
}

/** A Proxy over the list whose length read throws; other reads go through. */
function lengthThrows(list: unknown[]): unknown[] {
  return new Proxy(list, {
    get(target, key, receiver): unknown {
      if (key === 'length') throw new Error(PROBE)
      return Reflect.get(target, key, receiver) as unknown
    },
  })
}

/** A list of length 2 with a hole at index 0. */
function sparse(item: unknown): unknown[] {
  const list: unknown[] = []
  list[1] = item
  return list
}

/**
 * ['task', 'P0'] whose item 0 gives 'task' on the first read and '' after, and whose iterator
 * throws. reads() counts the reads of item 0.
 */
function readOnce(): { list: string[]; reads: () => number } {
  const list = ['task', 'P0']
  let count = 0
  Object.defineProperty(list, 0, {
    get(): string {
      count += 1
      return count === 1 ? 'task' : ''
    },
    enumerable: true,
  })
  Object.defineProperty(list, Symbol.iterator, {
    value: () => {
      throw new Error('the iterator must not be used')
    },
  })
  return { list, reads: () => count }
}

let globalFetch: Mock<Fetch>

beforeEach(() => {
  globalFetch = vi.fn<Fetch>(() => Promise.reject(new Error('the global fetch must not be called')))
  vi.stubGlobal('fetch', globalFetch)
  vi.stubEnv('GITHUB_TOKEN', 'test-token-env-1')
  vi.stubEnv('GH_TOKEN', 'test-token-env-2')
  getTokenSpy.mockClear()
})

afterEach(() => {
  expect(globalFetch).not.toHaveBeenCalled()
  expect(getTokenSpy).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('item 1: ensureLabels', () => {
  /** The repo labels of the main case: task with an edited color, p0, loop-go, over two pages. */
  function repoPages(): Answer[] {
    return [
      json(
        200,
        [
          restLabel('task', '000000', 'edited by the owner', { id: 1 }),
          restLabel('p0', 'b60205', null, { id: 2 }),
        ],
        { link: `<${PAGE2}>; rel="next", <${PAGE2}>; rel="last"` },
      ),
      json(200, [restLabel('loop-go', '1d76db', 'Starts the next HydraLoop run', { id: 3 })]),
    ]
  }

  it('lists the repo labels once over two pages and creates only P1 and pin', async () => {
    const set = [label('task'), label('P0'), label('P1'), label('pin')]
    const t = setup(...repoPages(), created(label('P1')), created(label('pin')))
    const result = await t.client.ensureLabels(set)
    expect(result).toEqual(['P1', 'pin'])

    const sent = t.sent()
    expect(sent.map((s) => s.method)).toEqual(['GET', 'GET', 'POST', 'POST'])
    expect(sent[0]).toMatchObject({
      origin: ORIGIN,
      path: LP,
      params: { per_page: '100' },
      paramCount: 1,
      body: undefined,
    })
    expect(sent[1]?.url).toBe(PAGE2)
    expect(sent[1]?.body).toBeUndefined()
    expect(sent[2]).toMatchObject({ origin: ORIGIN, path: LP, paramCount: 0 })
    expect(sent[2]?.body).toBe('{"name":"P1","color":"d93f0b","description":"Priority 1: high"}')
    expect(sent[3]).toMatchObject({ origin: ORIGIN, path: LP, paramCount: 0 })
    expect(sent[3]?.body).toBe(
      '{"name":"pin","color":"f9d0c4","description":"Puts the issue at the top of its priority group"}',
    )
    expect(t.fetch).toHaveBeenCalledTimes(4)
  })

  it('never sends a PATCH and never a POST for task or P0: the edited color stays', async () => {
    const set = [label('task'), label('P0'), label('P1'), label('pin')]
    const t = setup(...repoPages(), created(label('P1')), created(label('pin')))
    await t.client.ensureLabels(set)
    const sent = t.sent()
    expect(sent.filter((s) => s.method === 'PATCH')).toEqual([])
    expect(sent.filter((s) => s.method === 'DELETE')).toEqual([])
    for (const s of sent) {
      expect(s.path).toBe(LP)
      expect(s.body ?? '').not.toContain('"task"')
      expect(s.body ?? '').not.toContain('"P0"')
      expect(s.body ?? '').not.toContain('000000')
    }
  })

  it('gives a new array of the created names in set order, spelled as in the set', async () => {
    const t = setup(
      json(200, [restLabel('p1', 'd93f0b', '')]),
      created(label('pin')),
      created(label('P3')),
    )
    const result = await t.client.ensureLabels([label('pin'), label('P1'), label('P3')])
    expect(result).toEqual(['pin', 'P3'])
    expect(Array.isArray(result)).toBe(true)
    expect(Object.getPrototypeOf(result)).toBe(Array.prototype)
    expect(t.sent().map((s) => s.body)).toEqual([
      undefined,
      labelBody(label('pin')),
      labelBody(label('P3')),
    ])
  })

  it('counts a repo label that differs only in A-Z case as there, both ways', async () => {
    const t = setup(json(200, [restLabel('PIN', 'f9d0c4', ''), restLabel('size:SMALL', 'x', '')]))
    expect(await t.client.ensureLabels([label('pin'), label('size:small')])).toEqual([])
    expect(t.sent().map((s) => s.method)).toEqual(['GET'])
  })

  it('creates a name that is in the set twice (pin, PIN) once, with the first spelling', async () => {
    const t = setup(json(200, []), created(label('pin')))
    const pinUpper: Label = { name: 'PIN', color: '000000', description: 'second' }
    const result = await t.client.ensureLabels([label('pin'), pinUpper])
    expect(result).toEqual(['pin'])
    const sent = t.sent()
    expect(sent.map((s) => s.method)).toEqual(['GET', 'POST'])
    expect(sent[1]?.body).toBe(labelBody(label('pin')))
  })

  it('does not match a set name with the Kelvin sign to a repo label with k', async () => {
    const kelvin: Label = { name: '\u212Aelvin', color: 'ededed', description: '' }
    const t = setup(json(200, [restLabel('kelvin', 'ededed', '')]), created(kelvin))
    expect(await t.client.ensureLabels([kelvin])).toEqual(['\u212Aelvin'])
    const sent = t.sent()
    expect(sent.map((s) => s.method)).toEqual(['GET', 'POST'])
    expect(sent[1]?.body).toBe(labelBody(kelvin))
  })

  it('does not match a set name with k to a repo label with the Kelvin sign', async () => {
    const plain: Label = { name: 'kelvin', color: 'ededed', description: '' }
    const t = setup(json(200, [restLabel('\u212Aelvin', 'ededed', '')]), created(plain))
    expect(await t.client.ensureLabels([plain])).toEqual(['kelvin'])
  })

  it('creates both of a set name with the Kelvin sign and one with K', async () => {
    const a: Label = { name: '\u212Aelvin', color: 'ededed', description: '' }
    const b: Label = { name: 'Kelvin', color: 'ededed', description: '' }
    const t = setup(json(200, []), created(a), created(b))
    expect(await t.client.ensureLabels([a, b])).toEqual(['\u212Aelvin', 'Kelvin'])
  })

  it('sends nothing, reads no token and resolves [] for an empty set', async () => {
    const t = setup(json(200, []))
    expect(await t.client.ensureLabels([])).toEqual([])
    expectNothingSent(t)
  })

  it('sends only the GET and resolves [] when every label is there', async () => {
    const t = setup(json(200, [restLabel('task', '000000', ''), restLabel('p1', '000000', null)]))
    expect(await t.client.ensureLabels([label('task'), label('P1')])).toEqual([])
    expect(t.sent().map((s) => s.method)).toEqual(['GET'])
  })

  it('sends a 502 on a POST once, rejects with may have gone through, and does not resend an earlier label', async () => {
    const t = setup(
      json(200, []),
      created(label('P1')),
      empty(502),
      created(label('pin')),
      created(label('P1')),
    )
    const err = await rejectionOf(() => t.client.ensureLabels([label('P1'), label('pin')]))
    expectApiError(
      err,
      `GitHub answered 502 to POST ${LP}.${MAY}`,
      { status: 502, method: 'POST', path: LP },
      1,
    )
    const sent = t.sent()
    expect(sent.map((s) => s.method)).toEqual(['GET', 'POST', 'POST'])
    expect(sent[1]?.body).toBe(labelBody(label('P1')))
    expect(sent[2]?.body).toBe(labelBody(label('pin')))
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('rejects a failed list with its own GitHubApiError and sends no POST', async () => {
    const t = setup(json(404, { message: 'Not Found' }), created(label('P1')))
    const err = await rejectionOf(() => t.client.ensureLabels([label('P1')]))
    expectApiError(
      err,
      `GitHub answered 404 to GET ${LP}?per_page=100: Not Found.`,
      { status: 404, method: 'GET', path: `${LP}?per_page=100` },
      1,
    )
    expect(t.sent().map((s) => s.method)).toEqual(['GET'])
  })

  it('rejects a repo label it cannot read with the label misfit and sends no POST', async () => {
    const t = setup(json(200, [restLabel('task', 'fbca04', ''), { name: 1 }]))
    expectLabelMisfit(await rejectionOf(() => t.client.ensureLabels([label('P1')])))
    expect(t.sent().map((s) => s.method)).toEqual(['GET'])
  })

  it('does not read the POST answer', async () => {
    const t = setup(json(200, []), empty(201), json(201, PROBE))
    expect(await t.client.ensureLabels([label('P1'), label('P2')])).toEqual(['P1', 'P2'])
  })

  it('sends name, color and description in that order, as read, and no other key', async () => {
    const t = setup(json(200, []), created(label('P1')))
    const item = {
      id: 9,
      description: 'Priority 1: high',
      default: true,
      color: 'D93F0B',
      name: 'P1',
    }
    expect(await loose(t.client).ensureLabels([item])).toEqual(['P1'])
    expect(t.sent()[1]?.body).toBe(
      '{"name":"P1","color":"D93F0B","description":"Priority 1: high"}',
    )
  })

  it('lists through its own code: a replaced listRepoLabels does not change what counts as there', async () => {
    const t = setup(json(200, [restLabel('P1', 'd93f0b', '')]), created(label('pin')))
    const replaced = vi.fn(() => Promise.resolve([] as Label[]))
    Object.defineProperty(t.client, 'listRepoLabels', { value: replaced })
    expect(await t.client.ensureLabels([label('P1'), label('pin')])).toEqual(['pin'])
    expect(replaced).not.toHaveBeenCalled()
    expect(t.sent().map((s) => s.method)).toEqual(['GET', 'POST'])
  })
})

describe('item 2: ensureLabels argument checks', () => {
  const good = (): Record<string, unknown> => ({ name: 'P1', color: 'd93f0b', description: '' })
  const withKey = (key: string, value: unknown): Record<string, unknown> => ({
    ...good(),
    [key]: value,
  })
  const without = (key: string): Record<string, unknown> => {
    const item = good()
    delete item[key]
    return item
  }

  const badArgs: [string, unknown[], string][] = [
    ['no argument', [], ENSURE_SET],
    ['set undefined', [undefined], ENSURE_SET],
    ['set null', [null], ENSURE_SET],
    ['set an object', [{ 0: good(), length: 1 }], ENSURE_SET],
    ['set a plain object', [good()], ENSURE_SET],
    ['set a string', [PROBE], ENSURE_SET],
    ['an item null', [[null]], ENSURE_SET],
    ['an item an array', [[[PROBE, 'd93f0b', '']]], ENSURE_SET],
    ['an item a string', [[PROBE]], ENSURE_SET],
    ['an item a number', [[7]], ENSURE_SET],
    ['a hole in the set', [sparse(good())], ENSURE_SET],
    ['a name that is empty', [[withKey('name', '')]], ENSURE_NAME],
    ['a name that is a number', [[withKey('name', 7)]], ENSURE_NAME],
    ['a name that is null', [[withKey('name', null)]], ENSURE_NAME],
    ['no name', [[without('name')]], ENSURE_NAME],
    ['a name as a String object', [[withKey('name', new String(PROBE))]], ENSURE_NAME],
    ['a color with #', [[withKey('color', '#1d76db')]], ENSURE_COLOR],
    ['a color of 5 digits', [[withKey('color', '1d76d')]], ENSURE_COLOR],
    ['a color with a g', [[withKey('color', '1d76dg')]], ENSURE_COLOR],
    ['a color of 7 digits', [[withKey('color', '1D76DB0')]], ENSURE_COLOR],
    ['a color that is empty', [[withKey('color', '')]], ENSURE_COLOR],
    ['a color that is a number', [[withKey('color', 0x1d76db)]], ENSURE_COLOR],
    ['a color with a line break', [[withKey('color', '1d76db\n')]], ENSURE_COLOR],
    ['a color probe7', [[withKey('color', PROBE)]], ENSURE_COLOR],
    ['no color', [[without('color')]], ENSURE_COLOR],
    ['a description null', [[withKey('description', null)]], ENSURE_DESCRIPTION],
    ['no description', [[without('description')]], ENSURE_DESCRIPTION],
    ['a description that is a number', [[withKey('description', 7)]], ENSURE_DESCRIPTION],
    [
      'an inherited name',
      [
        [
          Object.assign(Object.create({ name: 'x' }) as object, {
            color: '1d76db',
            description: '',
          }),
        ],
      ],
      ENSURE_NAME,
    ],
    [
      'an inherited color',
      [
        [
          Object.assign(Object.create({ color: '1d76db' }) as object, {
            name: 'x',
            description: '',
          }),
        ],
      ],
      ENSURE_COLOR,
    ],
    [
      'an inherited description',
      [
        [
          Object.assign(Object.create({ description: '' }) as object, {
            name: 'x',
            color: '1d76db',
          }),
        ],
      ],
      ENSURE_DESCRIPTION,
    ],
    ['a getter that throws on name', [[throwingKey('name', good())]], ENSURE_NAME],
    ['a getter that throws on color', [[throwingKey('color', good())]], ENSURE_COLOR],
    [
      'a getter that throws on description',
      [[throwingKey('description', good())]],
      ENSURE_DESCRIPTION,
    ],
    [
      'a Proxy item whose getOwnPropertyDescriptor trap throws',
      [[descriptorTrapThrows(good())]],
      ENSURE_NAME,
    ],
    ['a revoked Proxy as set', [revoked([good()])], ENSURE_SET],
    ['a revoked Proxy as an item', [[revoked(good())]], ENSURE_SET],
    ['a Proxy set whose length getter throws', [lengthThrows([good()])], ENSURE_SET],
    ['a Proxy set whose every read throws', [getTrapThrows([good()])], ENSURE_SET],
  ]

  it.each(badArgs)('refuses %s before the token is read', async (_name, args, message) => {
    const t = setup(json(200, []), created(label('P1')))
    expectTypeError(await rejectionOf(() => loose(t.client).ensureLabels(...args)), message)
    expectNothingSent(t)
  })

  it.each([
    ['name, then color', [{ name: '', color: 'x' }], ENSURE_NAME],
    ['color, then a bad item 1', [{ name: 'a', color: 'x', description: '' }, null], ENSURE_COLOR],
    [
      'description, then a bad item 1',
      [{ name: 'a', color: '1d76db', description: 1 }, PROBE],
      ENSURE_DESCRIPTION,
    ],
    ['item 0 null, then item 1 with no name', [null, { name: '' }], ENSURE_SET],
    ['name written last', [{ description: 1, color: 'x', name: '' }], ENSURE_NAME],
  ])('the first failure wins: %s', async (_name, set, message) => {
    const t = setup()
    expectTypeError(await rejectionOf(() => loose(t.client).ensureLabels(set)), message)
    expectNothingSent(t)
  })

  it('sends nothing when only the last item is bad', async () => {
    const t = setup(json(200, []), created(label('P1')), created(label('P2')))
    const set = [label('P1'), label('P2'), { name: 'x', color: 'zzzzzz', description: '' }]
    expectTypeError(await rejectionOf(() => loose(t.client).ensureLabels(set)), ENSURE_COLOR)
    expectNothingSent(t)
  })

  it('takes upper-case hex 1D76DB and sends it as it is', async () => {
    const item: Label = { name: 'x', color: '1D76DB', description: '' }
    const t = setup(json(200, []), created(item))
    expect(await t.client.ensureLabels([item])).toEqual(['x'])
    expect(t.sent()[1]?.body).toBe('{"name":"x","color":"1D76DB","description":""}')
  })

  it('takes an empty description and a name with spaces and a colon', async () => {
    const item: Label = { name: 'size: big one', color: 'abcdef', description: '' }
    const t = setup(json(200, []), created(item))
    expect(await t.client.ensureLabels([item])).toEqual(['size: big one'])
  })
})

describe('item 3: listRepoLabels', () => {
  it('sends one GET of the labels path with per_page=100 and nothing else', async () => {
    const t = setup(json(200, [restLabel('task', 'fbca04', 'One piece')]))
    const result = await t.client.listRepoLabels()
    expect(result).toEqual([{ name: 'task', color: 'fbca04', description: 'One piece' }])
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'GET',
      origin: ORIGIN,
      path: LP,
      params: { per_page: '100' },
      paramCount: 1,
      body: undefined,
    })
  })

  it('ignores any argument', async () => {
    const t = setup(json(200, []))
    expect(await loose(t.client).listRepoLabels(PROBE, { per_page: 5, page: 3 })).toEqual([])
    expect(t.sent()[0]).toMatchObject({ path: LP, params: { per_page: '100' }, paramCount: 1 })
  })

  it('follows a next link and gives the items of both pages in order', async () => {
    const t = setup(
      json(200, [restLabel('b', '000000', ''), restLabel('a', '111111', '')], {
        link: `<${PAGE2}>; rel="next"`,
      }),
      json(200, [restLabel('c', '222222', 'x')]),
    )
    const result = await t.client.listRepoLabels()
    expect(result.map((l) => l.name)).toEqual(['b', 'a', 'c'])
    const sent = t.sent()
    expect(sent.map((s) => s.method)).toEqual(['GET', 'GET'])
    expect(sent[1]?.url).toBe(PAGE2)
  })

  it('gives frozen labels with exactly name, color, description, extra keys left out', async () => {
    const t = setup(
      json(200, [
        restLabel('task', 'fbca04', 'One piece', { probe7: PROBE }),
        restLabel('P0', 'B60205', null),
        { color: 'ededed', name: 'pin' },
        { description: 'd', color: '', name: 'x' },
      ]),
    )
    const result = await t.client.listRepoLabels()
    expect(result).toHaveLength(4)
    expectLabel(result[0], { name: 'task', color: 'fbca04', description: 'One piece' })
    expectLabel(result[1], { name: 'P0', color: 'B60205', description: '' })
    expectLabel(result[2], { name: 'pin', color: 'ededed', description: '' })
    expectLabel(result[3], { name: 'x', color: '', description: 'd' })
  })

  it('gives a new plain array on each call', async () => {
    const t = setup(json(200, []), json(200, []))
    const one = await t.client.listRepoLabels()
    const two = await t.client.listRepoLabels()
    expect(Array.isArray(one)).toBe(true)
    expect(Object.getPrototypeOf(one)).toBe(Array.prototype)
    expect(one).not.toBe(two)
  })

  const misfits: [string, unknown][] = [
    ['an item that is a string', PROBE],
    ['an item that is a number', 7],
    ['an item that is null', null],
    ['an item that is an array', [PROBE, 'ededed', '']],
    ['no name', { color: 'ededed', description: PROBE }],
    ['a name that is a number', restLabel('x', 'ededed', '', { name: 7 })],
    ['a name that is null', restLabel('x', 'ededed', '', { name: null })],
    ['no color', { name: PROBE, description: '' }],
    ['a color that is null', restLabel(PROBE, 'x', '', { color: null })],
    ['a color that is a number', restLabel(PROBE, 'x', '', { color: 1 })],
    ['a description that is a number', restLabel(PROBE, 'ededed', 7)],
    ['a description that is false', restLabel(PROBE, 'ededed', false)],
    ['a description that is an object', restLabel(PROBE, 'ededed', { text: PROBE })],
  ]

  it.each(misfits)('refuses %s', async (_name, item) => {
    const t = setup(json(200, [restLabel('task', 'fbca04', ''), item]))
    expectLabelMisfit(await rejectionOf(() => t.client.listRepoLabels()))
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    [
      'a name only under a __proto__ key',
      '[{"color":"ededed","description":"","__proto__":{"name":"probe7"}}]',
    ],
    [
      'a color only under a __proto__ key',
      '[{"name":"probe7","description":"","__proto__":{"color":"ededed"}}]',
    ],
  ])('refuses %s from JSON.parse', async (_name, raw) => {
    const t = setup(text(200, raw))
    expectLabelMisfit(await rejectionOf(() => t.client.listRepoLabels()))
  })

  it('names the list path, not the page path, for a misfit on page 2', async () => {
    const t = setup(
      json(200, [restLabel('a', 'ededed', '')], { link: `<${PAGE2}>; rel="next"` }),
      json(200, [{ name: PROBE }]),
    )
    expectLabelMisfit(await rejectionOf(() => t.client.listRepoLabels()))
  })
})

describe('item 4: addLabels', () => {
  it("sends one POST of {labels: ['task', 'P0']} to the issue labels path and resolves undefined", async () => {
    const t = setup(json(200, [restLabel('task', 'fbca04', ''), restLabel('P0', 'b60205', '')]))
    expect(await t.client.addLabels(7, ['task', 'P0'])).toBeUndefined()
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'POST',
      origin: ORIGIN,
      path: IL7,
      paramCount: 0,
      body: '{"labels":["task","P0"]}',
    })
  })

  it('sends a name with a comma as it is', async () => {
    const t = setup(json(200, []))
    await t.client.addLabels(7, ['a,b', 'size: small'])
    expect(t.sent()[0]?.body).toBe('{"labels":["a,b","size: small"]}')
  })

  it('does not read the answer', async () => {
    const t = setup(text(200, JSON.stringify(PROBE)))
    expect(await t.client.addLabels(7, ['task'])).toBeUndefined()
  })

  it('sends the POST again after a 502, as it is idempotent, and resolves', async () => {
    const t = setup(empty(502), json(200, []))
    expect(await t.client.addLabels(7, ['task', 'P0'])).toBeUndefined()
    const sent = t.sent()
    expect(sent.map((s) => s.method)).toEqual(['POST', 'POST'])
    expect(sent.map((s) => s.body)).toEqual([
      '{"labels":["task","P0"]}',
      '{"labels":["task","P0"]}',
    ])
    expect(t.waits()).toEqual([2000])
  })

  it('writes a large number in plain digits', async () => {
    const t = setup(json(200, []))
    await t.client.addLabels(2 ** 53 - 1, ['task'])
    expect(t.sent()[0]?.path).toBe('/repos/o/r/issues/9007199254740991/labels')
  })

  it('sends nothing, reads no token and resolves undefined for an empty list', async () => {
    const t = setup(json(200, []))
    expect(await t.client.addLabels(7, [])).toBeUndefined()
    expectNothingSent(t)
  })

  it('reads each name once, by index, not through the iterator', async () => {
    const t = setup(json(200, []))
    const names = readOnce()
    await t.client.addLabels(7, names.list)
    expect(names.reads()).toBe(1)
    expect(t.sent()[0]?.body).toBe('{"labels":["task","P0"]}')
  })

  const badArgs: [string, unknown[], string][] = [
    ['number 0', [0, ['task']], ADD_NUMBER],
    ['number -1', [-1, ['task']], ADD_NUMBER],
    ['number 1.5', [1.5, ['task']], ADD_NUMBER],
    ["number '7'", ['7', ['task']], ADD_NUMBER],
    ['number null', [null, ['task']], ADD_NUMBER],
    ['number NaN', [NaN, ['task']], ADD_NUMBER],
    ['number 2**53', [2 ** 53, ['task']], ADD_NUMBER],
    ['number 7n', [7n, ['task']], ADD_NUMBER],
    ['no arguments', [], ADD_NUMBER],
    ['names missing', [7], ADD_NAMES],
    ['names a string', [7, PROBE], ADD_NAMES],
    ['names null', [7, null], ADD_NAMES],
    ['names like an array', [7, { 0: 'task', length: 1 }], ADD_NAMES],
    ['an empty name', [7, ['task', '']], ADD_NAMES],
    ['a number item', [7, ['task', 1]], ADD_NAMES],
    ['a null item', [7, [null]], ADD_NAMES],
    ['a sparse array', [7, sparse('task')], ADD_NAMES],
    ['a Proxy whose get trap throws', [7, getTrapThrows(['task'])], ADD_NAMES],
    ['a Proxy whose length read throws', [7, lengthThrows(['task'])], ADD_NAMES],
    ['a revoked Proxy', [7, revoked(['task'])], ADD_NAMES],
    ['a bad number and bad names', [0, null], ADD_NUMBER],
  ]

  it.each(badArgs)('refuses %s before the token is read', async (_name, args, message) => {
    const t = setup(json(200, []))
    expectTypeError(await rejectionOf(() => loose(t.client).addLabels(...args)), message)
    expectNothingSent(t)
  })

  it('refuses an item whose getter throws inside a real array', async () => {
    const t = setup(json(200, []))
    const names: unknown[] = ['task', 'P0']
    Object.defineProperty(names, 1, {
      get(): never {
        throw new Error(PROBE)
      },
    })
    expectTypeError(await rejectionOf(() => loose(t.client).addLabels(7, names)), ADD_NAMES)
    expectNothingSent(t)
  })
})

describe('item 5: removeLabel', () => {
  it('sends one DELETE of the encoded name with no body and resolves undefined', async () => {
    const t = setup(json(200, [restLabel('task', 'fbca04', '')]))
    expect(await t.client.removeLabel(7, 'size:small')).toBeUndefined()
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'DELETE',
      url: `${ORIGIN}${IL7}/size%3Asmall`,
      paramCount: 0,
      body: undefined,
    })
  })

  it('sends a b/c as a%20b%2Fc', async () => {
    const t = setup(empty(204))
    await t.client.removeLabel(7, 'a b/c')
    expect(t.sent()[0]?.url).toBe(`${ORIGIN}${IL7}/a%20b%2Fc`)
  })

  it('takes the name ... and sends it as ...', async () => {
    const t = setup(json(200, []))
    expect(await t.client.removeLabel(7, '...')).toBeUndefined()
    expect(t.sent()[0]?.url).toBe(`${ORIGIN}${IL7}/...`)
  })

  it('resolves undefined on a 404: the label was not there', async () => {
    const t = setup(json(404, { message: 'Label does not exist' }))
    expect(await t.client.removeLabel(7, 'task')).toBeUndefined()
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('rejects a 403 with no rate-limit headers with GitHubApiError status 403', async () => {
    const t = setup(json(403, { message: 'Must have admin rights to Repository.' }))
    const err = await rejectionOf(() => t.client.removeLabel(7, 'task'))
    expect(err).toBeInstanceOf(GitHubApiError)
    expect(err).toMatchObject({ status: 403, method: 'DELETE', path: `${IL7}/task` })
  })

  it('sends the DELETE again after a 503', async () => {
    const t = setup(empty(503), json(200, []))
    expect(await t.client.removeLabel(7, 'task')).toBeUndefined()
    expect(t.sent().map((s) => s.method)).toEqual(['DELETE', 'DELETE'])
    expect(t.waits()).toEqual([2000])
  })

  const badArgs: [string, unknown[], string][] = [
    ['number 0', [0, 'task'], REMOVE_NUMBER],
    ['number 1.5', [1.5, 'task'], REMOVE_NUMBER],
    ["number '7'", ['7', 'task'], REMOVE_NUMBER],
    ['number null', [null, 'task'], REMOVE_NUMBER],
    ['no arguments', [], REMOVE_NUMBER],
    ['a name that is empty', [7, ''], REMOVE_NAME],
    ['the name .', [7, '.'], REMOVE_NAME],
    ['the name ..', [7, '..'], REMOVE_NAME],
    ['a lone surrogate', [7, '\uD800'], REMOVE_NAME],
    ['a name that is a number', [7, 7], REMOVE_NAME],
    ['a name that is null', [7, null], REMOVE_NAME],
    ['no name', [7], REMOVE_NAME],
    ['a name as a String object', [7, new String(PROBE)], REMOVE_NAME],
    ['a bad number and a bad name', [0, '..'], REMOVE_NUMBER],
  ]

  it.each(badArgs)('refuses %s before the token is read', async (_name, args, message) => {
    const t = setup(json(200, []))
    expectTypeError(await rejectionOf(() => loose(t.client).removeLabel(...args)), message)
    expectNothingSent(t)
  })
})

describe('item 6: the label calls pass the client options on', () => {
  const runs: [string, (c: GitHubClient) => Promise<unknown>, () => Answer[], string[]][] = [
    ['addLabels', (c) => c.addLabels(7, ['task']), () => [json(200, [])], ['POST']],
    ['removeLabel', (c) => c.removeLabel(7, 'task'), () => [json(200, [])], ['DELETE']],
    ['listRepoLabels', (c) => c.listRepoLabels(), () => [json(200, [])], ['GET']],
    [
      'ensureLabels',
      (c) => c.ensureLabels([label('P1')]),
      () => [json(200, []), created(label('P1'))],
      ['GET', 'POST'],
    ],
  ]

  it.each(runs)(
    '%s sends the token as Authorization: Bearer on every fetch',
    async (_name, run, answers, methods) => {
      const t = setup(...answers())
      await run(t.client)
      const sent = t.sent()
      expect(sent.map((s) => s.method)).toEqual(methods)
      for (const s of sent) {
        expect(s.headers.authorization).toBe(`Bearer ${TOKEN}`)
        expect(s.origin).toBe(ORIGIN)
      }
      expect(t.token).toHaveBeenCalled()
    },
  )

  it('listRepoLabels waits 2000 ms through the fake sleep after a 503, then sends the GET again', async () => {
    const t = setup(empty(503), json(200, [restLabel('task', 'fbca04', '')]))
    expect(await t.client.listRepoLabels()).toEqual([
      { name: 'task', color: 'fbca04', description: '' },
    ])
    expect(t.waits()).toEqual([2000])
    expect(t.lines()).toHaveLength(1)
    expect(t.sent().map((s) => s.method)).toEqual(['GET', 'GET'])
  })
})

describe('item 7: the HydraLoop label set', () => {
  it('is the frozen list of the 13 labels of the table, in order', () => {
    expect(Array.isArray(HYDRALOOP_LABELS)).toBe(true)
    expect(Object.isFrozen(HYDRALOOP_LABELS)).toBe(true)
    expect(HYDRALOOP_LABELS).toHaveLength(13)
    expect(HYDRALOOP_LABELS).toEqual(TABLE)
  })

  it('has each label frozen with exactly name, color, description', () => {
    expect(HYDRALOOP_LABELS).toHaveLength(13)
    for (const item of HYDRALOOP_LABELS) {
      expect(Object.keys(item)).toEqual(LABEL_KEYS)
      expect(Object.isFrozen(item)).toBe(true)
    }
  })

  it('passes the ensureLabels checks: all 13 are created on an empty repo', async () => {
    const t = setup(json(200, []), ...HYDRALOOP_LABELS.map((l) => created(l)))
    const result = await t.client.ensureLabels(HYDRALOOP_LABELS)
    expect(result).toEqual(TABLE.map((l) => l.name))
    const posts = t.sent().filter((s) => s.method === 'POST')
    expect(posts.map((s) => s.body)).toEqual(TABLE.map((l) => labelBody(l)))
  })

  it('has six hex digits with no # in each color', () => {
    expect(HYDRALOOP_LABELS).toHaveLength(13)
    for (const item of HYDRALOOP_LABELS) {
      expect(item.color).toMatch(/^[0-9a-fA-F]{6}$/)
    }
  })

  it('has no two names the same with A-Z folded', () => {
    expect(HYDRALOOP_LABELS).toHaveLength(13)
    const folded = HYDRALOOP_LABELS.map((l) => foldAscii(l.name))
    expect(new Set(folded).size).toBe(HYDRALOOP_LABELS.length)
  })

  it("has each description 100 characters or less (GitHub's limit)", () => {
    expect(HYDRALOOP_LABELS).toHaveLength(13)
    for (const item of HYDRALOOP_LABELS) {
      expect(typeof item.description).toBe('string')
      expect([...item.description].length).toBeLessThanOrEqual(100)
    }
  })

  it('is exported by the core barrel as the same array', () => {
    expect(core.HYDRALOOP_LABELS).toBe(HYDRALOOP_LABELS)
  })
})
