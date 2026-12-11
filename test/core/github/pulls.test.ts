// Acceptance tests for HL-309 items 1 to 8: the five pull request calls of the real GitHub client.
// The cases come from .hydraloop/specs/HL-309/spec.md.
//
// No test calls GitHub, the network or a real gh, and no test waits for real time. Each client
// gets a fake fetch that gives a fresh Response per answer, a fake sleep that records its waits,
// a fixed now and a made-up token. The global fetch is a spy and getToken is wrapped in a spy, so
// a call that falls back to a default shows.
//
// The type checks of item 8 run in `npm run typecheck`, not in vitest.
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import type * as core from '../../../src/core/index.js'
import { HydraError } from '../../../src/core/errors.js'
import { createClient } from '../../../src/core/github/client.js'
import type {
  ClientOptions,
  GitHubClient,
  MergeMethod,
  MergeOptions,
  NewPullRequest,
  PullRequestListState,
  PullRequestQuery,
} from '../../../src/core/github/client.js'
import { GitHubApiError } from '../../../src/core/github/request.js'
import type { Fetch, Sleep } from '../../../src/core/github/request.js'
import type { MergeResult, PullRequest } from '../../../src/core/github/types.js'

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
/** The same now in seconds, as x-ratelimit-reset gives it. */
const NOW_S = NOW / 1000
const TOKEN = 'test-token-1'
/** A marker put in bad input and in odd answers, so a test can check an error does not echo it. */
const PROBE = 'probe7'

const ORIGIN = 'https://api.github.com'
/** The pulls path of the repo o/r. */
const P = '/repos/o/r/pulls'
const P7 = `${P}/7`
/** The merge path of PR 7. */
const M7 = `${P7}/merge`

/** The line a write's error ends with when a try got a 5xx or a network error. */
const MAY = ' The change may have gone through; check before you try again.'

/** Made-up shas: 40 lower-case hex digits each. */
const HEAD_SHA = '0123456789abcdef0123456789abcdef01234567'
const BASE_SHA = 'aaaaaaaaaabbbbbbbbbbccccccccccdddddddddd'
const MERGE_SHA = 'fedcba9876543210fedcba9876543210fedcba98'

const BRANCH_RULE = 'must be a branch name with no :, white space or control character'
const OPEN_INPUT = 'openPullRequest: input must be an object'
const OPEN_HEAD = `openPullRequest: input.head ${BRANCH_RULE}`
const OPEN_BASE = `openPullRequest: input.base ${BRANCH_RULE}`
const OPEN_TITLE = 'openPullRequest: input.title must be text that is not blank'
const OPEN_BODY = 'openPullRequest: input.body must be text'
const OPEN_DRAFT = 'openPullRequest: input.draft must be true or false'
const GET_NUMBER = 'getPullRequest: number must be a whole number of 1 or more'
const LIST_QUERY = 'listPullRequests: query must be an object'
const LIST_STATE = 'listPullRequests: query.state must be open, closed or all'
const LIST_HEAD = `listPullRequests: query.head ${BRANCH_RULE}`
const READY_NUMBER = 'markReady: number must be a whole number of 1 or more'
const MERGE_NUMBER = 'mergePullRequest: number must be a whole number of 1 or more'
const MERGE_OPTIONS = 'mergePullRequest: options must be an object'
const MERGE_SHA_RULE = 'mergePullRequest: options.sha must be 40 lower-case hex digits'
const MERGE_TITLE = 'mergePullRequest: options.title must be text that is not blank'
const MERGE_METHOD = 'mergePullRequest: options.method must be merge, squash or rebase'

/** The markReady error when GitHub leaves PR 7 a draft. */
const LEFT_DRAFT =
  'GitHub left #7 a draft: the REST API cannot mark a pull request ready. Mark it ready on github.com.'

/** The merge misfit for PR 7. */
const MERGE_MISFIT = `GitHub sent a merge answer HydraLoop cannot read for PUT ${M7}.`

/** The 12 keys of PullRequest, in type order. */
const PR_KEYS = [
  'number',
  'title',
  'state',
  'draft',
  'merged',
  'merged_at',
  'head_ref',
  'head_sha',
  'base_ref',
  'labels',
  'mergeable',
  'mergeable_state',
]

/** A REST pull request as GitHub sends it from a GET, with many keys the client leaves out. */
const REST_PR: Readonly<Record<string, unknown>> = Object.freeze({
  url: 'https://api.github.com/repos/o/r/pulls/7',
  id: 3001,
  node_id: 'PR_test_node_7',
  html_url: 'https://github.com/o/r/pull/7',
  number: 7,
  state: 'open',
  locked: false,
  title: 'HL-309: PR calls',
  user: { login: 'test-bot', id: 1, type: 'Bot' },
  body: 'Closes #56',
  labels: [
    { id: 11, name: 'task', color: 'ededed', default: false, description: '' },
    { id: 13, name: 'loop-go', color: '1d76db', default: false, description: 'Starts a run' },
  ],
  milestone: null,
  draft: false,
  created_at: '2026-12-11T10:00:00Z',
  updated_at: '2026-12-11T11:00:00Z',
  closed_at: null,
  merged_at: null,
  merge_commit_sha: MERGE_SHA,
  head: {
    label: 'o:hl/309-pr-calls',
    ref: 'hl/309-pr-calls',
    sha: HEAD_SHA,
    user: { login: 'o' },
    repo: { full_name: 'o/r' },
  },
  base: {
    label: 'o:main',
    ref: 'main',
    sha: BASE_SHA,
    user: { login: 'o' },
    repo: { full_name: 'o/r' },
  },
  author_association: 'OWNER',
  merged: false,
  mergeable: true,
  rebaseable: true,
  mergeable_state: 'clean',
  merged_by: null,
  comments: 0,
  commits: 3,
  additions: 10,
  deletions: 2,
  changed_files: 4,
})

/** The PullRequest the client gives for REST_PR. */
const PULL: PullRequest = {
  number: 7,
  title: 'HL-309: PR calls',
  state: 'open',
  draft: false,
  merged: false,
  merged_at: null,
  head_ref: 'hl/309-pr-calls',
  head_sha: HEAD_SHA,
  base_ref: 'main',
  labels: ['task', 'loop-go'],
  mergeable: true,
  mergeable_state: 'clean',
}

/** REST_PR with these fields set. */
function restPr(fields: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...REST_PR, ...fields }
}

/** REST_PR with these keys taken out. */
function restWithout(...keys: string[]): Record<string, unknown> {
  const copy = restPr()
  for (const key of keys) delete copy[key]
  return copy
}

/** PULL with these fields set. */
function pull(fields: Partial<PullRequest> = {}): PullRequest {
  return { ...PULL, ...fields }
}

/**
 * A list item numbered n, as GitHub sends it from the list call: no merged, mergeable,
 * mergeable_state, rebaseable or counts.
 */
function restListItem(n: number): Record<string, unknown> {
  const item = restPr({
    id: 3000 + n,
    number: n,
    title: `HL-${n}: task`,
    head: { ref: `hl/${n}-task`, sha: HEAD_SHA },
  })
  for (const key of [
    'merged',
    'mergeable',
    'rebaseable',
    'mergeable_state',
    'merged_by',
    'comments',
    'commits',
    'additions',
    'deletions',
    'changed_files',
  ]) {
    delete item[key]
  }
  return item
}

/** The PullRequest for restListItem(n). */
function pullN(n: number): PullRequest {
  return pull({
    number: n,
    title: `HL-${n}: task`,
    head_ref: `hl/${n}-task`,
    mergeable: null,
    mergeable_state: '',
  })
}

/** The JSON text of REST_PR with the value of key written as this raw JSON text. */
function rawWith(key: string, raw: string): string {
  const mark = '@@raw-mark@@'
  return JSON.stringify(restPr({ [key]: mark })).replace(`"${mark}"`, raw)
}

/** The good input of item 1. */
function goodInput(): Record<string, unknown> {
  return {
    head: 'hl/309-pr-calls',
    base: 'main',
    title: 'HL-309: PR calls',
    body: 'Closes #56',
  }
}

/** The body text the good input sends. */
const OPEN_BODY_TEXT =
  '{"title":"HL-309: PR calls","head":"hl/309-pr-calls","base":"main","body":"Closes #56","draft":false}'

/** The good merge options of item 6. */
function goodMerge(): Record<string, unknown> {
  return { sha: HEAD_SHA, title: 'HL-309: PR calls (#454)' }
}

/** The body text the good merge options send. */
const MERGE_BODY_TEXT = `{"merge_method":"squash","commit_title":"HL-309: PR calls (#454)","sha":"${HEAD_SHA}"}`

/** A 200 merge answer as GitHub sends it. */
function merged(): Answer {
  return json(200, { sha: MERGE_SHA, merged: true, message: 'Pull Request successfully merged' })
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

/** A 403 rate limit whose reset is 10 seconds after NOW. */
function limited(): Answer {
  return json(
    403,
    { message: 'API rate limit exceeded for user ID 1.' },
    { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW_S + 10) },
  )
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

function makeSetup(repo: string, login: string | undefined, answers: Answer[]): Setup {
  const fetch = fakeFetch(...answers)
  const sleep = vi.fn<Sleep>(() => Promise.resolve())
  const token = vi.fn<() => Promise<string>>(() => Promise.resolve(TOKEN))
  const debug = vi.fn<(message: string) => void>()
  const options: ClientOptions = {
    fetch,
    sleep,
    now: () => NOW,
    token,
    log: { debug },
    ...(login === undefined ? {} : { login }),
  }
  return {
    client: createClient({ repo }, options),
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

/** The fakes and a client for o/r with no login. */
function setup(...answers: Answer[]): Setup {
  return makeSetup('o/r', undefined, answers)
}

type CallName =
  'openPullRequest' | 'getPullRequest' | 'listPullRequests' | 'markReady' | 'mergePullRequest'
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

/** The PR misfit: fixed message, the place, tries 0, no marker. */
function expectPullMisfit(err: unknown, place: Place): void {
  expectApiError(
    err,
    `GitHub sent a pull request HydraLoop cannot read for ${place.method} ${place.path}.`,
    place,
    0,
  )
  expect((err as Error).message.toLowerCase()).not.toContain(PROBE)
}

/** The merge misfit for PR 7: fixed message, PUT, the merge path, tries 0, no marker. */
function expectMergeMisfit(err: unknown, status: number): void {
  expectApiError(err, MERGE_MISFIT, { status, method: 'PUT', path: M7 }, 0)
  expect((err as Error).message.toLowerCase()).not.toContain(PROBE)
}

/** No cause rides along. */
function expectNoCause(err: unknown): void {
  expect(Object.hasOwn(err as object, 'cause')).toBe(false)
  expect((err as Error).cause).toBeUndefined()
}

/** The value is this PullRequest: exactly the 12 keys in type order, frozen, labels frozen. */
function expectPull(value: unknown, want: PullRequest): void {
  expect(value).toEqual(want)
  const got = value as PullRequest
  expect(Object.keys(got)).toEqual(PR_KEYS)
  expect(Object.isFrozen(got)).toBe(true)
  expect(Array.isArray(got.labels)).toBe(true)
  expect(Object.isFrozen(got.labels)).toBe(true)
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

/** A Proxy over the target whose getOwnPropertyDescriptor trap throws for every key. */
function descriptorTrapThrows<T extends object>(target: T): T {
  return new Proxy(target, {
    getOwnPropertyDescriptor(): never {
      throw new Error(PROBE)
    },
  })
}

/** A Proxy over the target whose getOwnPropertyDescriptor trap throws for this key only. */
function descriptorTrapThrowsOn<T extends object>(target: T, key: string): T {
  return new Proxy(target, {
    getOwnPropertyDescriptor(inner, k): PropertyDescriptor | undefined {
      if (k === key) throw new Error(PROBE)
      return Reflect.getOwnPropertyDescriptor(inner, k)
    },
  })
}

/** A revoked Proxy over the target: any step on it throws. */
function revoked(target: object): object {
  const { proxy, revoke } = Proxy.revocable(target, {})
  revoke()
  return proxy
}

/** The object with these own keys, and key inherited from its prototype with this value. */
function inherited(
  key: string,
  value: unknown,
  own: Record<string, unknown>,
): Record<string, unknown> {
  const copy = { ...own }
  delete copy[key]
  return Object.assign(Object.create({ [key]: value }) as Record<string, unknown>, copy)
}

/** The object with key taken out. */
function without(key: string, own: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...own }
  delete copy[key]
  return copy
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

describe('item 1: openPullRequest', () => {
  it('sends one POST of the pulls path with the body in key order and gives the mapped PR', async () => {
    const t = setup(json(201, restPr()))
    const result = await t.client.openPullRequest({
      head: 'hl/309-pr-calls',
      base: 'main',
      title: 'HL-309: PR calls',
      body: 'Closes #56',
    })
    expectPull(result, PULL)
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ method: 'POST', origin: ORIGIN, path: P, paramCount: 0 })
    expect(sent[0]?.body).toBe(OPEN_BODY_TEXT)
  })

  it('sends "draft":true with draft: true', async () => {
    const t = setup(json(201, restPr({ draft: true })))
    const result = await t.client.openPullRequest({
      ...goodInput(),
      draft: true,
    } as unknown as NewPullRequest)
    expectPull(result, pull({ draft: true }))
    expect(t.sent()[0]?.body).toBe(
      '{"title":"HL-309: PR calls","head":"hl/309-pr-calls","base":"main","body":"Closes #56","draft":true}',
    )
  })

  it('sends "draft":false with draft: false or draft: undefined', async () => {
    const t = setup(json(201, restPr()), json(201, restPr()))
    await loose(t.client).openPullRequest({ ...goodInput(), draft: false })
    await loose(t.client).openPullRequest({ ...goodInput(), draft: undefined })
    expect(t.sent().map((s) => s.body)).toEqual([OPEN_BODY_TEXT, OPEN_BODY_TEXT])
  })

  it('sends title, head, base, body, draft in that order, whatever the input order', async () => {
    const t = setup(json(201, restPr()))
    await loose(t.client).openPullRequest({
      draft: false,
      body: 'Closes #56',
      title: 'HL-309: PR calls',
      base: 'main',
      head: 'hl/309-pr-calls',
    })
    expect(t.sent()[0]?.body).toBe(OPEN_BODY_TEXT)
  })

  it('does not send an extra input key', async () => {
    const t = setup(json(201, restPr()))
    await loose(t.client).openPullRequest({
      ...goodInput(),
      labels: ['task'],
      maintainer_can_modify: true,
      issue: 56,
      [PROBE]: PROBE,
    })
    const sent = t.sent()
    expect(sent[0]?.body).toBe(OPEN_BODY_TEXT)
    expect(sent[0]?.body).not.toContain(PROBE)
  })

  it('sends a 502 once and rejects with status 502 and the "may have gone through" ending', async () => {
    const t = setup(empty(502), json(201, restPr()))
    const err = await rejectionOf(() =>
      t.client.openPullRequest(goodInput() as unknown as NewPullRequest),
    )
    expectApiError(
      err,
      `GitHub answered 502 to POST ${P}.${MAY}`,
      { status: 502, method: 'POST', path: P },
      1,
    )
    expect((err as Error).message.endsWith(MAY.trim())).toBe(true)
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('maps the answer with POST of the pulls path and the answer status', async () => {
    const t = setup(json(201, restPr({ number: PROBE })))
    expectPullMisfit(
      await rejectionOf(() => t.client.openPullRequest(goodInput() as unknown as NewPullRequest)),
      { status: 201, method: 'POST', path: P },
    )
  })
})

describe('item 2: openPullRequest argument checks', () => {
  const good = goodInput

  /** The good input with key set to value. */
  const withKey = (key: string, value: unknown): Record<string, unknown> => ({
    ...good(),
    [key]: value,
  })

  /** The bad branch values of head and base, each with a name. */
  const badBranches: [string, unknown][] = [
    ["''", ''],
    ['o:feature', 'o:feature'],
    ['a b', 'a b'],
    ['a tab', 'a\tb'],
    ['a line break', 'a\nb'],
    ['a no-break space', 'a\u00a0b'],
    ['a line separator', 'a\u2028b'],
    ['U+0000', 'a\u0000b'],
    ['U+001F', 'a\u001fb'],
    ['U+007F', 'a\u007fb'],
    ['a number', 7],
    ['null', null],
    ['true', true],
    ['an array', ['main']],
  ]

  const cases: [string, unknown, string][] = [
    ['input null', null, OPEN_INPUT],
    ['input an array', [good()], OPEN_INPUT],
    ['input a string', PROBE, OPEN_INPUT],
    ['input a number', 7, OPEN_INPUT],
    ['input a revoked Proxy', revoked(good()), OPEN_INPUT],

    ['head missing', without('head', good()), OPEN_HEAD],
    ['head undefined', withKey('head', undefined), OPEN_HEAD],
    ...badBranches.map(([name, value]): [string, unknown, string] => [
      `head ${name}`,
      withKey('head', value),
      OPEN_HEAD,
    ]),
    ['head inherited', inherited('head', 'x', good()), OPEN_HEAD],
    ['head a getter that throws', throwingKey('head', without('head', good())), OPEN_HEAD],
    ['a Proxy whose getOwnPropertyDescriptor trap throws', descriptorTrapThrows(good()), OPEN_HEAD],
    ['head: the trap throws on head only', descriptorTrapThrowsOn(good(), 'head'), OPEN_HEAD],

    ['base missing', without('base', good()), OPEN_BASE],
    ['base undefined', withKey('base', undefined), OPEN_BASE],
    ...badBranches.map(([name, value]): [string, unknown, string] => [
      `base ${name}`,
      withKey('base', value),
      OPEN_BASE,
    ]),
    ['base inherited', inherited('base', 'main', good()), OPEN_BASE],
    ['base a getter that throws', throwingKey('base', without('base', good())), OPEN_BASE],
    ['base: the trap throws on base only', descriptorTrapThrowsOn(good(), 'base'), OPEN_BASE],

    ['title missing', without('title', good()), OPEN_TITLE],
    ["title ''", withKey('title', ''), OPEN_TITLE],
    ["title '  '", withKey('title', '  '), OPEN_TITLE],
    ['title a tab and a line break', withKey('title', '\t\n'), OPEN_TITLE],
    ['title a number', withKey('title', 7), OPEN_TITLE],
    ['title null', withKey('title', null), OPEN_TITLE],
    ['title inherited', inherited('title', 'T', good()), OPEN_TITLE],
    ['title a getter that throws', throwingKey('title', without('title', good())), OPEN_TITLE],

    ['body missing', without('body', good()), OPEN_BODY],
    ['body null', withKey('body', null), OPEN_BODY],
    ['body a number', withKey('body', 7), OPEN_BODY],
    ['body inherited', inherited('body', 'b', good()), OPEN_BODY],
    ['body a getter that throws', throwingKey('body', without('body', good())), OPEN_BODY],

    ["draft 'yes'", withKey('draft', 'yes'), OPEN_DRAFT],
    ['draft 1', withKey('draft', 1), OPEN_DRAFT],
    ['draft null', withKey('draft', null), OPEN_DRAFT],
    ["draft 'false'", withKey('draft', 'false'), OPEN_DRAFT],
    ['draft a getter that throws', throwingKey('draft', good()), OPEN_DRAFT],

    ["first failure: head '' and base ''", { ...good(), head: '', base: '' }, OPEN_HEAD],
    [
      'first failure: base, title, body and draft all bad',
      { head: 'x', base: 'a:b', title: '', body: 7, draft: PROBE },
      OPEN_BASE,
    ],
    [
      'first failure: title, body and draft bad',
      { head: 'x', base: 'y', title: ' ', body: null, draft: PROBE },
      OPEN_TITLE,
    ],
    [
      'first failure: body and draft bad',
      { head: 'x', base: 'y', title: 'T', draft: PROBE },
      OPEN_BODY,
    ],
  ]

  it.each(cases)('%s rejects before the token is read', async (_name, input, message) => {
    const t = setup(json(201, restPr()))
    expectTypeError(await rejectionOf(() => loose(t.client).openPullRequest(input)), message)
    expectNothingSent(t)
  })

  it('rejects no argument with the input message before the token is read', async () => {
    const t = setup(json(201, restPr()))
    expectTypeError(await rejectionOf(() => loose(t.client).openPullRequest()), OPEN_INPUT)
    expectNothingSent(t)
  })

  it("takes body: '' and sends it", async () => {
    const t = setup(json(201, restPr({ body: '' })))
    expectPull(await loose(t.client).openPullRequest(withKey('body', '')), PULL)
    expect(t.sent()[0]?.body).toBe(
      '{"title":"HL-309: PR calls","head":"hl/309-pr-calls","base":"main","body":"","draft":false}',
    )
  })

  it('takes branches with /, . and non-ASCII letters and sends them as they are', async () => {
    const t = setup(json(201, restPr()))
    const head = 'hl/\u00e9-1'
    const base = 'release/v1.2'
    await loose(t.client).openPullRequest({ ...good(), head, base })
    expect(t.sent()[0]?.body).toBe(
      JSON.stringify({
        title: 'HL-309: PR calls',
        head,
        base,
        body: 'Closes #56',
        draft: false,
      }),
    )
  })
})

describe('item 3: getPullRequest and the mapping', () => {
  it('sends one GET of the PR path with no body and gives the mapped PR', async () => {
    const t = setup(json(200, restPr()))
    expectPull(await t.client.getPullRequest(7), PULL)
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'GET',
      origin: ORIGIN,
      path: P7,
      paramCount: 0,
      body: undefined,
    })
  })

  it('gives exactly the 12 fields in type order, frozen, and leaves extra keys out', async () => {
    const t = setup(json(200, restPr({ [PROBE]: PROBE })))
    const result = await t.client.getPullRequest(7)
    expectPull(result, PULL)
    for (const key of [
      'url',
      'id',
      'node_id',
      'user',
      'body',
      'head',
      'base',
      'merge_commit_sha',
      'rebaseable',
      PROBE,
    ]) {
      expect(Object.hasOwn(result, key)).toBe(false)
    }
    expect(JSON.stringify(result)).not.toContain(PROBE)
  })

  it('gives the 12 fields in type order whatever the answer order', async () => {
    const reversed = Object.fromEntries(Object.entries(restPr()).reverse())
    const t = setup(json(200, reversed))
    expectPull(await t.client.getPullRequest(7), PULL)
  })

  const fits: [string, Record<string, unknown>, Partial<PullRequest>][] = [
    ['no draft', restWithout('draft'), { draft: false }],
    ['draft true', restPr({ draft: true }), { draft: true }],
    ['no merged_at', restWithout('merged_at'), { merged_at: null, merged: false }],
    [
      'merged_at a string',
      restPr({ state: 'closed', merged_at: '2026-12-11T12:00:00Z' }),
      { state: 'closed', merged_at: '2026-12-11T12:00:00Z', merged: true },
    ],
    [
      'merged true but merged_at null (merged comes from merged_at)',
      restPr({ merged: true, merged_at: null }),
      { merged: false, merged_at: null },
    ],
    [
      'merged false but merged_at a string (merged comes from merged_at)',
      restPr({ merged: false, merged_at: '2026-12-11T12:00:00Z' }),
      { merged: true, merged_at: '2026-12-11T12:00:00Z' },
    ],
    ['no labels', restWithout('labels'), { labels: [] }],
    ['labels empty', restPr({ labels: [] }), { labels: [] }],
    ['labels as strings', restPr({ labels: ['task', 'P0'] }), { labels: ['task', 'P0'] }],
    [
      'labels as strings and objects',
      restPr({ labels: ['P0', { name: 'loop-go', color: '1d76db' }] }),
      { labels: ['P0', 'loop-go'] },
    ],
    ['no mergeable', restWithout('mergeable'), { mergeable: null }],
    ['mergeable null', restPr({ mergeable: null }), { mergeable: null }],
    ['mergeable false', restPr({ mergeable: false }), { mergeable: false }],
    ['no mergeable_state', restWithout('mergeable_state'), { mergeable_state: '' }],
    ['mergeable_state dirty', restPr({ mergeable_state: 'dirty' }), { mergeable_state: 'dirty' }],
    [
      'all five optional keys missing',
      restWithout('draft', 'merged_at', 'labels', 'mergeable', 'mergeable_state'),
      {
        draft: false,
        merged_at: null,
        merged: false,
        labels: [],
        mergeable: null,
        mergeable_state: '',
      },
    ],
    ['state closed', restPr({ state: 'closed' }), { state: 'closed' }],
    ['title empty', restPr({ title: '' }), { title: '' }],
    [
      'head and base with only ref and sha',
      restPr({ head: { ref: 'x', sha: 'y' }, base: { ref: 'z' } }),
      { head_ref: 'x', head_sha: 'y', base_ref: 'z' },
    ],
    ['the largest safe number', restPr({ number: 2 ** 53 - 1 }), { number: 2 ** 53 - 1 }],
  ]

  it.each(fits)('maps %s', async (_name, answer, want) => {
    const t = setup(json(200, answer))
    expectPull(await t.client.getPullRequest(7), pull(want))
  })

  const misfits: [string, unknown][] = [
    ['null', null],
    ['an array', [restPr()]],
    ['a string', PROBE],
    ['a number', 7],
    ['no number', restWithout('number')],
    ['number 0', restPr({ number: 0 })],
    ['number 1.5', restPr({ number: 1.5 })],
    ['number as text', restPr({ number: '7' })],
    ['number 2**53', restPr({ number: 2 ** 53 })],
    ['no title', restWithout('title')],
    ['title a number', restPr({ title: 1 })],
    ['title null', restPr({ title: null })],
    ['no state', restWithout('state')],
    ['state merged', restPr({ state: 'merged' })],
    ['state OPEN', restPr({ state: 'OPEN' })],
    ["draft 'false'", restPr({ draft: 'false' })],
    ['draft null', restPr({ draft: null })],
    ['merged_at a number', restPr({ merged_at: 7 })],
    ['merged_at false', restPr({ merged_at: false })],
    ['no head', restWithout('head')],
    ['head null', restPr({ head: null })],
    ['head a string', restPr({ head: PROBE })],
    ['head without sha', restPr({ head: { ref: 'x' } })],
    ['head without ref', restPr({ head: { sha: HEAD_SHA } })],
    ['head.ref a number', restPr({ head: { ref: 7, sha: HEAD_SHA } })],
    ['head.sha null', restPr({ head: { ref: 'x', sha: null } })],
    ['no base', restWithout('base')],
    ['base null', restPr({ base: null })],
    ['base without ref', restPr({ base: { sha: BASE_SHA } })],
    ['base.ref a number', restPr({ base: { ref: 7 } })],
    ['labels a string', restPr({ labels: PROBE })],
    ['labels null', restPr({ labels: null })],
    ['labels an object', restPr({ labels: { name: 'task' } })],
    ['a label item without a name', restPr({ labels: [{ color: 'ededed' }] })],
    ['a label name a number', restPr({ labels: [{ name: 1 }] })],
    ['a label item a number', restPr({ labels: ['task', 1] })],
    ['a label item null', restPr({ labels: [null] })],
    ["mergeable 'yes'", restPr({ mergeable: 'yes' })],
    ['mergeable_state null', restPr({ mergeable_state: null })],
    ['mergeable_state a number', restPr({ mergeable_state: 1 })],
  ]

  it.each(misfits)('refuses an answer with %s', async (_name, answer) => {
    const t = setup(json(200, answer))
    expectPullMisfit(await rejectionOf(() => t.client.getPullRequest(7)), {
      status: 200,
      method: 'GET',
      path: P7,
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  const rawMisfits: [string, string][] = [
    [
      'head only under a __proto__ key',
      `${JSON.stringify(restWithout('head')).slice(0, -1)},"__proto__":{"head":{"ref":"x","sha":"${HEAD_SHA}"}}}`,
    ],
    [
      'head.sha only under a __proto__ key of head',
      rawWith('head', `{"ref":"x","__proto__":{"sha":"${HEAD_SHA}"}}`),
    ],
    [
      'base.ref only under a __proto__ key of base',
      rawWith('base', '{"__proto__":{"ref":"main"}}'),
    ],
    [
      'number only under a __proto__ key',
      `${JSON.stringify(restWithout('number')).slice(0, -1)},"__proto__":{"number":7}}`,
    ],
    ['a label name only under a __proto__ key', rawWith('labels', '[{"__proto__":{"name":"x"}}]')],
  ]

  it.each(rawMisfits)('refuses an answer with %s', async (_name, raw) => {
    const t = setup(text(200, raw))
    expectPullMisfit(await rejectionOf(() => t.client.getPullRequest(7)), {
      status: 200,
      method: 'GET',
      path: P7,
    })
  })

  it('gives the status of the answer in a misfit', async () => {
    const t = setup(json(203, { number: PROBE }))
    expectPullMisfit(await rejectionOf(() => t.client.getPullRequest(7)), {
      status: 203,
      method: 'GET',
      path: P7,
    })
  })

  it.each([
    ['0', 0],
    ['1.5', 1.5],
    ["'7'", '7'],
    ['null', null],
    ['-1', -1],
    ['NaN', NaN],
    ['2**53', 2 ** 53],
    ['undefined', undefined],
  ])('rejects the number %s before the token is read', async (_name, number) => {
    const t = setup(json(200, restPr()))
    expectTypeError(await rejectionOf(() => loose(t.client).getPullRequest(number)), GET_NUMBER)
    expectNothingSent(t)
  })
})

describe('item 4: listPullRequests', () => {
  it('sends GET of the pulls path with exactly state=open and per_page=100', async () => {
    const t = setup(json(200, [restListItem(1)]))
    const result = await t.client.listPullRequests()
    expect(result).toHaveLength(1)
    expectPull(result[0], pullN(1))
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'GET',
      origin: ORIGIN,
      path: P,
      params: { state: 'open', per_page: '100' },
      paramCount: 2,
      body: undefined,
    })
  })

  it('sends state=all, head=o:<head> and per_page=100 for { state: all, head }', async () => {
    const t = setup(json(200, []))
    await t.client.listPullRequests({ state: 'all', head: 'hl/309-pr-calls' })
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]?.path).toBe(P)
    expect(sent[0]?.params).toEqual({
      state: 'all',
      head: 'o:hl/309-pr-calls',
      per_page: '100',
    })
    expect(sent[0]?.paramCount).toBe(3)
  })

  it.each([
    ['{}', {}, { state: 'open', per_page: '100' }],
    ['state undefined', { state: undefined }, { state: 'open', per_page: '100' }],
    ['state closed', { state: 'closed' }, { state: 'closed', per_page: '100' }],
    ['state open', { state: 'open' }, { state: 'open', per_page: '100' }],
    ['head only', { head: 'x' }, { state: 'open', head: 'o:x', per_page: '100' }],
    ['head undefined', { head: undefined }, { state: 'open', per_page: '100' }],
    [
      'other keys, which are not sent',
      { sort: 'updated', direction: 'asc', base: 'main', per_page: 5, page: 3, [PROBE]: 1 },
      { state: 'open', per_page: '100' },
    ],
  ])('sends the right query for %s', async (_name, query, params) => {
    const t = setup(json(200, []))
    await loose(t.client).listPullRequests(query)
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]?.params).toEqual(params)
    expect(sent[0]?.paramCount).toBe(Object.keys(params).length)
  })

  it('names the repo owner of client.repo in head and the path', async () => {
    const t = makeSetup('Test-Org/repo.x', undefined, [json(200, [])])
    await t.client.listPullRequests({ head: 'feature' })
    const sent = t.sent()
    expect(sent[0]?.path).toBe('/repos/Test-Org/repo.x/pulls')
    expect(sent[0]?.params).toEqual({ state: 'open', head: 'Test-Org:feature', per_page: '100' })
  })

  it('follows a next link and gives the mapped PRs of both pages in GitHub order', async () => {
    const page2 = `${ORIGIN}${P}?state=open&per_page=100&page=2`
    const t = setup(
      json(200, [restListItem(3), restListItem(1)], {
        link: `<${page2}>; rel="next", <${page2}>; rel="last"`,
      }),
      json(200, [restListItem(2)]),
    )
    const result = await t.client.listPullRequests()
    expect(result).toHaveLength(3)
    expectPull(result[0], pullN(3))
    expectPull(result[1], pullN(1))
    expectPull(result[2], pullN(2))
    for (const item of result) {
      expect(item.mergeable).toBeNull()
      expect(item.mergeable_state).toBe('')
    }
    const sent = t.sent()
    expect(sent.map((s) => s.method)).toEqual(['GET', 'GET'])
    expect(sent[1]?.url).toBe(page2)
  })

  it('gives a new plain array each call', async () => {
    const t = setup(json(200, []), json(200, []))
    const a = await t.client.listPullRequests()
    const b = await t.client.listPullRequests()
    expect(a).toEqual([])
    expect(Array.isArray(a)).toBe(true)
    expect(Object.getPrototypeOf(a)).toBe(Array.prototype)
    expect(a).not.toBe(b)
  })

  it.each([
    ['a string', PROBE],
    ['null', null],
    ['an array', []],
    ['a bad number', { ...restListItem(2), number: PROBE }],
    ['a bad label', { ...restListItem(2), labels: [{ name: 1 }] }],
    ['no head', without('head', restListItem(2))],
  ])(
    'refuses a list item that is %s with GET of the pulls path and status 200',
    async (_n, bad) => {
      const t = setup(json(200, [restListItem(1), bad]))
      expectPullMisfit(await rejectionOf(() => t.client.listPullRequests()), {
        status: 200,
        method: 'GET',
        path: P,
      })
    },
  )

  it('names the pulls path, not the page path, for a misfit on page 2', async () => {
    const page2 = `${ORIGIN}${P}?state=open&per_page=100&page=2`
    const t = setup(
      json(200, [restListItem(1)], { link: `<${page2}>; rel="next"` }),
      json(200, [{ ...restListItem(2), state: PROBE }]),
    )
    expectPullMisfit(await rejectionOf(() => t.client.listPullRequests()), {
      status: 200,
      method: 'GET',
      path: P,
    })
  })

  const cases: [string, unknown, string][] = [
    ['query null', null, LIST_QUERY],
    ['query an array', [], LIST_QUERY],
    ['query a revoked Proxy', revoked({}), LIST_QUERY],
    ['query a string', PROBE, LIST_QUERY],
    ["state 'merged'", { state: 'merged' }, LIST_STATE],
    ["state 'OPEN'", { state: 'OPEN' }, LIST_STATE],
    ['state null', { state: null }, LIST_STATE],
    ['state a getter that throws', throwingKey('state'), LIST_STATE],
    ["head ''", { head: '' }, LIST_HEAD],
    ["head 'o:x'", { head: 'o:x' }, LIST_HEAD],
    ["head 'a b'", { head: 'a b' }, LIST_HEAD],
    ['head with U+0000', { head: 'a\u0000b' }, LIST_HEAD],
    ['head a number', { head: 7 }, LIST_HEAD],
    ['head null', { head: null }, LIST_HEAD],
    ['head a getter that throws', throwingKey('head', { state: 'open' }), LIST_HEAD],
    ['first failure: state and head bad', { state: 'merged', head: '' }, LIST_STATE],
  ]

  it.each(cases)('%s rejects before the token is read', async (_name, query, message) => {
    const t = setup(json(200, []))
    expectTypeError(await rejectionOf(() => loose(t.client).listPullRequests(query)), message)
    expectNothingSent(t)
  })
})

describe('item 5: markReady', () => {
  it('sends one PATCH of the PR path with {"draft":false} and gives the mapped PR', async () => {
    const t = setup(json(200, restPr({ draft: false })))
    expectPull(await t.client.markReady(7), PULL)
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ method: 'PATCH', origin: ORIGIN, path: P7, paramCount: 0 })
    expect(sent[0]?.body).toBe('{"draft":false}')
  })

  it('resolves when the answer has no draft key (missing gives false)', async () => {
    const t = setup(json(200, restWithout('draft')))
    expectPull(await t.client.markReady(7), PULL)
  })

  it('rejects when GitHub leaves the PR a draft', async () => {
    const t = setup(json(200, restPr({ draft: true })))
    const err = await rejectionOf(() => t.client.markReady(7))
    expectApiError(err, LEFT_DRAFT, { status: 200, method: 'PATCH', path: P7 }, 0)
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('gives the status of the answer in the draft error', async () => {
    const t = setup(json(203, restPr({ draft: true })))
    const err = await rejectionOf(() => t.client.markReady(7))
    expectApiError(err, LEFT_DRAFT, { status: 203, method: 'PATCH', path: P7 }, 0)
  })

  it('names the number it was given in the draft error', async () => {
    const t = setup(json(200, restPr({ number: 12, draft: true })))
    const err = await rejectionOf(() => t.client.markReady(12))
    expectApiError(
      err,
      'GitHub left #12 a draft: the REST API cannot mark a pull request ready. Mark it ready on github.com.',
      { status: 200, method: 'PATCH', path: `${P}/12` },
      0,
    )
  })

  it('rejects a 422 with the error from request as it is', async () => {
    const t = setup(json(422, { message: 'Validation Failed' }))
    const err = await rejectionOf(() => t.client.markReady(7))
    expectApiError(
      err,
      `GitHub answered 422 to PATCH ${P7}: Validation Failed.`,
      { status: 422, method: 'PATCH', path: P7 },
      1,
    )
  })

  it('rejects a 404 with the error from request as it is', async () => {
    const t = setup(json(404, { message: 'Not Found' }))
    const err = await rejectionOf(() => t.client.markReady(7))
    expectApiError(
      err,
      `GitHub answered 404 to PATCH ${P7}: Not Found.`,
      { status: 404, method: 'PATCH', path: P7 },
      1,
    )
  })

  it('sends the PATCH twice after a 502, waits 2000 ms and resolves', async () => {
    const t = setup(empty(502), json(200, restPr()))
    expectPull(await t.client.markReady(7), PULL)
    const sent = t.sent()
    expect(sent.map((s) => s.method)).toEqual(['PATCH', 'PATCH'])
    expect(sent.map((s) => s.body)).toEqual(['{"draft":false}', '{"draft":false}'])
    expect(t.waits()).toEqual([2000])
  })

  it('maps the answer with PATCH of the PR path: a misfit gives the PR misfit', async () => {
    const t = setup(json(200, restPr({ head: null })))
    expectPullMisfit(await rejectionOf(() => t.client.markReady(7)), {
      status: 200,
      method: 'PATCH',
      path: P7,
    })
  })

  it('gives the misfit, not the draft error, for a draft answer it cannot read', async () => {
    const t = setup(json(200, restPr({ draft: true, state: PROBE })))
    expectPullMisfit(await rejectionOf(() => t.client.markReady(7)), {
      status: 200,
      method: 'PATCH',
      path: P7,
    })
  })

  it.each([
    ['0', 0],
    ['1.5', 1.5],
    ["'7'", '7'],
    ['null', null],
    ['undefined', undefined],
  ])('rejects the number %s before the token is read', async (_name, number) => {
    const t = setup(json(200, restPr()))
    expectTypeError(await rejectionOf(() => loose(t.client).markReady(number)), READY_NUMBER)
    expectNothingSent(t)
  })
})

describe('item 6: mergePullRequest', () => {
  it('sends one PUT of the merge path with the body in key order and gives a frozen { sha }', async () => {
    const t = setup(merged())
    const result = await t.client.mergePullRequest(7, {
      sha: HEAD_SHA,
      title: 'HL-309: PR calls (#454)',
    })
    expect(result).toEqual({ sha: MERGE_SHA })
    expect(Object.keys(result)).toEqual(['sha'])
    expect(Object.isFrozen(result)).toBe(true)
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ method: 'PUT', origin: ORIGIN, path: M7, paramCount: 0 })
    expect(sent[0]?.body).toBe(MERGE_BODY_TEXT)
  })

  it.each([
    ['rebase', 'rebase'],
    ['merge', 'merge'],
    ['squash', 'squash'],
    ['undefined', undefined],
  ])('sends the merge method for method %s', async (_name, method) => {
    const t = setup(merged())
    await loose(t.client).mergePullRequest(7, { ...goodMerge(), method })
    expect(t.sent()[0]?.body).toBe(
      `{"merge_method":"${method ?? 'squash'}","commit_title":"HL-309: PR calls (#454)","sha":"${HEAD_SHA}"}`,
    )
  })

  it('sends merge_method, commit_title, sha in that order and no other key', async () => {
    const t = setup(merged())
    await loose(t.client).mergePullRequest(7, {
      [PROBE]: PROBE,
      commit_message: PROBE,
      merge_method: 'merge',
      title: 'HL-309: PR calls (#454)',
      sha: HEAD_SHA,
    })
    const body = t.sent()[0]?.body
    expect(body).toBe(MERGE_BODY_TEXT)
    expect(body).not.toContain(PROBE)
  })

  it('gives the answer sha as it is, and no other answer key', async () => {
    const t = setup(json(200, { sha: 'abc', merged: true, message: PROBE, [PROBE]: 1 }))
    const result = await t.client.mergePullRequest(7, goodMerge() as unknown as MergeOptions)
    expect(result).toEqual({ sha: 'abc' })
    expect(Object.keys(result)).toEqual(['sha'])
    expect(Object.isFrozen(result)).toBe(true)
  })

  it('rejects a 405 with "it is not mergeable" and GitHub line, tries 1, no cause', async () => {
    const t = setup(json(405, { message: 'Pull Request is not mergeable' }))
    const err = await rejectionOf(() =>
      t.client.mergePullRequest(7, goodMerge() as unknown as MergeOptions),
    )
    expectApiError(
      err,
      'GitHub did not merge #7: it is not mergeable. GitHub answered 405 to PUT /repos/o/r/pulls/7/merge: Pull Request is not mergeable.',
      { status: 405, method: 'PUT', path: M7 },
      1,
    )
    expectNoCause(err)
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('rejects a 409 with "the head changed since the check", status 409', async () => {
    const t = setup(
      json(409, { message: 'Head branch was modified. Review and try the merge again.' }),
    )
    const err = await rejectionOf(() =>
      t.client.mergePullRequest(7, goodMerge() as unknown as MergeOptions),
    )
    expectApiError(
      err,
      'GitHub did not merge #7: the head changed since the check. GitHub answered 409 to PUT /repos/o/r/pulls/7/merge: Head branch was modified. Review and try the merge again.',
      { status: 409, method: 'PUT', path: M7 },
      1,
    )
    expectNoCause(err)
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('rejects a 405 with no body with the line request gives', async () => {
    const t = setup(empty(405))
    const err = await rejectionOf(() =>
      t.client.mergePullRequest(7, goodMerge() as unknown as MergeOptions),
    )
    expectApiError(
      err,
      `GitHub did not merge #7: it is not mergeable. GitHub answered 405 to PUT ${M7}.`,
      { status: 405, method: 'PUT', path: M7 },
      1,
    )
    expectNoCause(err)
  })

  it('keeps the tries of the first error: a 405 after a rate-limit wait has tries 2', async () => {
    const t = setup(limited(), json(405, { message: 'Pull Request is not mergeable' }))
    const err = await rejectionOf(() =>
      t.client.mergePullRequest(7, goodMerge() as unknown as MergeOptions),
    )
    expectApiError(
      err,
      `GitHub did not merge #7: it is not mergeable. GitHub answered 405 to PUT ${M7}: Pull Request is not mergeable.`,
      { status: 405, method: 'PUT', path: M7 },
      2,
    )
    expectNoCause(err)
    expect(t.waits()).toEqual([11000])
  })

  it('rejects a 200 with merged: false', async () => {
    const t = setup(json(200, { sha: MERGE_SHA, merged: false, message: PROBE }))
    const err = await rejectionOf(() =>
      t.client.mergePullRequest(7, goodMerge() as unknown as MergeOptions),
    )
    expectApiError(
      err,
      'GitHub did not merge #7: it answered merged false.',
      { status: 200, method: 'PUT', path: M7 },
      0,
    )
    expect((err as Error).message).not.toContain(PROBE)
  })

  it('gives the status of the answer for merged: false', async () => {
    const t = setup(json(202, { sha: MERGE_SHA, merged: false }))
    const err = await rejectionOf(() =>
      t.client.mergePullRequest(7, goodMerge() as unknown as MergeOptions),
    )
    expectApiError(
      err,
      'GitHub did not merge #7: it answered merged false.',
      { status: 202, method: 'PUT', path: M7 },
      0,
    )
  })

  const misfits: [string, unknown][] = [
    ['null', null],
    ['an array', [{ sha: MERGE_SHA, merged: true }]],
    ['a string', PROBE],
    ['merged missing', { sha: MERGE_SHA }],
    ["merged 'true'", { sha: MERGE_SHA, merged: 'true' }],
    ['merged null', { sha: MERGE_SHA, merged: null }],
    ['sha missing', { merged: true }],
    ['sha a number', { sha: 7, merged: true }],
    ['sha null', { sha: null, merged: true }],
    ['merged false and no sha', { merged: false }],
  ]

  it.each(misfits)('rejects a 200 answer with %s as the merge misfit', async (_name, answer) => {
    const t = setup(json(200, answer))
    expectMergeMisfit(
      await rejectionOf(() => t.client.mergePullRequest(7, goodMerge() as unknown as MergeOptions)),
      200,
    )
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['merged only under a __proto__ key', `{"sha":"${MERGE_SHA}","__proto__":{"merged":true}}`],
    ['sha only under a __proto__ key', '{"merged":true,"__proto__":{"sha":"abc"}}'],
  ])('rejects a 200 answer with %s as the merge misfit', async (_name, raw) => {
    const t = setup(text(200, raw))
    expectMergeMisfit(
      await rejectionOf(() => t.client.mergePullRequest(7, goodMerge() as unknown as MergeOptions)),
      200,
    )
  })

  it('rejects an empty 200 as the merge misfit', async () => {
    const t = setup(empty(200))
    expectMergeMisfit(
      await rejectionOf(() => t.client.mergePullRequest(7, goodMerge() as unknown as MergeOptions)),
      200,
    )
  })

  it('gives the status of the answer in the merge misfit', async () => {
    const t = setup(json(201, { merged: true }))
    expectMergeMisfit(
      await rejectionOf(() => t.client.mergePullRequest(7, goodMerge() as unknown as MergeOptions)),
      201,
    )
  })

  it('sends a 502 once and rejects with status 502 and the "may have gone through" ending', async () => {
    const t = setup(empty(502), merged())
    const err = await rejectionOf(() =>
      t.client.mergePullRequest(7, goodMerge() as unknown as MergeOptions),
    )
    expectApiError(
      err,
      `GitHub answered 502 to PUT ${M7}.${MAY}`,
      { status: 502, method: 'PUT', path: M7 },
      1,
    )
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('sends once on a network error and rejects with status null and the same ending', async () => {
    const t = setup(new Error(PROBE), merged())
    const err = await rejectionOf(() =>
      t.client.mergePullRequest(7, goodMerge() as unknown as MergeOptions),
    )
    expectApiError(
      err,
      `Could not reach GitHub for PUT ${M7}.${MAY}`,
      { status: null, method: 'PUT', path: M7 },
      1,
    )
    expect((err as Error).message).not.toContain(PROBE)
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('rejects a 403 with no rate-limit headers with the error from request as it is', async () => {
    const t = setup(json(403, { message: 'Resource not accessible by integration' }))
    const err = await rejectionOf(() =>
      t.client.mergePullRequest(7, goodMerge() as unknown as MergeOptions),
    )
    expectApiError(
      err,
      `GitHub answered 403 to PUT ${M7}: Resource not accessible by integration.`,
      { status: 403, method: 'PUT', path: M7 },
      1,
    )
    expect((err as Error).message).not.toContain('did not merge')
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('rejects a 404 with the error from request as it is', async () => {
    const t = setup(json(404, { message: 'Not Found' }))
    const err = await rejectionOf(() =>
      t.client.mergePullRequest(7, goodMerge() as unknown as MergeOptions),
    )
    expectApiError(
      err,
      `GitHub answered 404 to PUT ${M7}: Not Found.`,
      { status: 404, method: 'PUT', path: M7 },
      1,
    )
  })
})

describe('item 7: mergePullRequest argument checks', () => {
  const good = goodMerge

  /** The good options with key set to value. */
  const withKey = (key: string, value: unknown): Record<string, unknown> => ({
    ...good(),
    [key]: value,
  })

  const cases: [string, unknown[], string][] = [
    ['number 0', [0, good()], MERGE_NUMBER],
    ['number 1.5', [1.5, good()], MERGE_NUMBER],
    ["number '7'", ['7', good()], MERGE_NUMBER],
    ['number null', [null, good()], MERGE_NUMBER],
    ['no arguments', [], MERGE_NUMBER],

    ['options missing', [7], MERGE_OPTIONS],
    ['options null', [7, null], MERGE_OPTIONS],
    ['options an array', [7, [good()]], MERGE_OPTIONS],
    ['options a string', [7, PROBE], MERGE_OPTIONS],
    ['options a revoked Proxy', [7, revoked(good())], MERGE_OPTIONS],

    ['sha missing', [7, without('sha', good())], MERGE_SHA_RULE],
    ['sha undefined', [7, withKey('sha', undefined)], MERGE_SHA_RULE],
    ['sha 39 digits', [7, withKey('sha', HEAD_SHA.slice(0, 39))], MERGE_SHA_RULE],
    ['sha 41 digits', [7, withKey('sha', `${HEAD_SHA}0`)], MERGE_SHA_RULE],
    ['sha upper-case hex', [7, withKey('sha', HEAD_SHA.toUpperCase())], MERGE_SHA_RULE],
    ['sha with g in it', [7, withKey('sha', `g${HEAD_SHA.slice(1)}`)], MERGE_SHA_RULE],
    ['sha with a line break after it', [7, withKey('sha', `${HEAD_SHA}\n`)], MERGE_SHA_RULE],
    ['sha a number', [7, withKey('sha', 1234567)], MERGE_SHA_RULE],
    ['sha null', [7, withKey('sha', null)], MERGE_SHA_RULE],
    ['sha inherited', [7, inherited('sha', HEAD_SHA, good())], MERGE_SHA_RULE],
    ['sha a getter that throws', [7, throwingKey('sha', without('sha', good()))], MERGE_SHA_RULE],
    [
      'options a Proxy whose getOwnPropertyDescriptor trap throws',
      [7, descriptorTrapThrows(good())],
      MERGE_SHA_RULE,
    ],

    ['title missing', [7, without('title', good())], MERGE_TITLE],
    ["title ''", [7, withKey('title', '')], MERGE_TITLE],
    ["title ' '", [7, withKey('title', ' ')], MERGE_TITLE],
    ['title a number', [7, withKey('title', 7)], MERGE_TITLE],
    ['title inherited', [7, inherited('title', 'T', good())], MERGE_TITLE],
    [
      'title a getter that throws',
      [7, throwingKey('title', without('title', good()))],
      MERGE_TITLE,
    ],

    ["method 'fast-forward'", [7, withKey('method', 'fast-forward')], MERGE_METHOD],
    ["method 'SQUASH'", [7, withKey('method', 'SQUASH')], MERGE_METHOD],
    ['method null', [7, withKey('method', null)], MERGE_METHOD],
    ['method a getter that throws', [7, throwingKey('method', good())], MERGE_METHOD],

    ['first failure: number 0 and options null', [0, null], MERGE_NUMBER],
    ["first failure: sha 'x' and title ''", [7, { sha: 'x', title: '' }], MERGE_SHA_RULE],
    [
      'first failure: title and method bad',
      [7, { sha: HEAD_SHA, title: '', method: PROBE }],
      MERGE_TITLE,
    ],
  ]

  it.each(cases)('%s rejects before the token is read', async (_name, args, message) => {
    const t = setup(merged())
    expectTypeError(await rejectionOf(() => loose(t.client).mergePullRequest(...args)), message)
    expectNothingSent(t)
  })
})

describe('item 8: the PR calls pass the client options on, and the types', () => {
  /** Each call with good arguments, the answers it needs, and the requests it sends. */
  const runs: [string, (c: GitHubClient) => Promise<unknown>, () => Answer[], string[]][] = [
    [
      'openPullRequest',
      (c) => c.openPullRequest(goodInput() as unknown as NewPullRequest),
      () => [json(201, restPr())],
      ['POST'],
    ],
    ['getPullRequest', (c) => c.getPullRequest(7), () => [json(200, restPr())], ['GET']],
    [
      'listPullRequests',
      (c) => c.listPullRequests({ head: 'hl/309-pr-calls' }),
      () => [json(200, [restListItem(1)])],
      ['GET'],
    ],
    ['markReady', (c) => c.markReady(7), () => [json(200, restPr())], ['PATCH']],
    [
      'mergePullRequest',
      (c) => c.mergePullRequest(7, goodMerge() as unknown as MergeOptions),
      () => [merged()],
      ['PUT'],
    ],
  ]

  it.each(runs)(
    '%s sends the token as Authorization: Bearer',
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

  it.each(runs)(
    '%s waits out a rate limit through the fake sleep and the fixed now',
    async (_name, run, answers, methods) => {
      const t = setup(limited(), ...answers())
      await run(t.client)
      expect(t.waits()).toEqual([11000])
      expect(t.lines()).toHaveLength(1)
      expect(t.sent().map((s) => s.method)).toEqual([methods[0], ...methods])
    },
  )

  it('getPullRequest waits 2000 ms after a 503 through the fake sleep and logs one debug line', async () => {
    const t = setup(empty(503), json(200, restPr()))
    expectPull(await t.client.getPullRequest(7), PULL)
    expect(t.waits()).toEqual([2000])
    expect(t.lines()).toHaveLength(1)
    expect(t.sent().map((s) => s.method)).toEqual(['GET', 'GET'])
  })

  it('sends the login in no URL, header or body', async () => {
    const login = 'test-bot-probe'
    const t = makeSetup('o/r', login, [
      json(201, restPr()),
      json(200, restPr()),
      json(200, [restListItem(1)]),
      json(200, restPr()),
      merged(),
    ])
    for (const [, run] of runs) await run(t.client)
    const sent = t.sent()
    expect(sent).toHaveLength(5)
    for (const s of sent) {
      expect(s.url).not.toContain(login)
      expect(JSON.stringify(s.headers)).not.toContain(login)
      expect(s.body ?? '').not.toContain(login)
    }
  })

  it('the client from createClient has the 5 new calls as functions', () => {
    const client = createClient({ repo: 'o/r' })
    for (const call of [
      'openPullRequest',
      'getPullRequest',
      'listPullRequests',
      'markReady',
      'mergePullRequest',
    ] as const) {
      expect(typeof client[call]).toBe('function')
    }
  })

  it('has the input and output types of design.md', () => {
    expectTypeOf<PullRequestListState>().toEqualTypeOf<'open' | 'closed' | 'all'>()
    expectTypeOf<MergeMethod>().toEqualTypeOf<'merge' | 'squash' | 'rebase'>()
    expectTypeOf<NewPullRequest>().toEqualTypeOf<{
      readonly head: string
      readonly base: string
      readonly title: string
      readonly body: string
      readonly draft?: boolean
    }>()
    expectTypeOf<PullRequestQuery>().toEqualTypeOf<{
      readonly state?: PullRequestListState
      readonly head?: string
    }>()
    expectTypeOf<MergeOptions>().toEqualTypeOf<{
      readonly sha: string
      readonly title: string
      readonly method?: MergeMethod
    }>()
    expectTypeOf<MergeResult>().toEqualTypeOf<{ readonly sha: string }>()
  })

  it('GitHubClient has the 5 PR calls of design.md', () => {
    expectTypeOf<GitHubClient['openPullRequest']>().toEqualTypeOf<
      (input: NewPullRequest) => Promise<PullRequest>
    >()
    expectTypeOf<GitHubClient['getPullRequest']>().toEqualTypeOf<
      (number: number) => Promise<PullRequest>
    >()
    expectTypeOf<GitHubClient['listPullRequests']>().toEqualTypeOf<
      (query?: PullRequestQuery) => Promise<PullRequest[]>
    >()
    expectTypeOf<GitHubClient['markReady']>().toEqualTypeOf<
      (number: number) => Promise<PullRequest>
    >()
    expectTypeOf<GitHubClient['mergePullRequest']>().toEqualTypeOf<
      (number: number, options: MergeOptions) => Promise<MergeResult>
    >()
  })

  it('the core barrel exports the new types', () => {
    expectTypeOf<core.MergeResult>().toEqualTypeOf<MergeResult>()
    expectTypeOf<core.NewPullRequest>().toEqualTypeOf<NewPullRequest>()
    expectTypeOf<core.PullRequestQuery>().toEqualTypeOf<PullRequestQuery>()
    expectTypeOf<core.MergeOptions>().toEqualTypeOf<MergeOptions>()
    expectTypeOf<core.PullRequestListState>().toEqualTypeOf<PullRequestListState>()
    expectTypeOf<core.MergeMethod>().toEqualTypeOf<MergeMethod>()
    expectTypeOf<core.GitHubClient['mergePullRequest']>().toEqualTypeOf<
      (number: number, options: core.MergeOptions) => Promise<core.MergeResult>
    >()
    expectTypeOf<core.GitHubClient['openPullRequest']>().toEqualTypeOf<
      (input: core.NewPullRequest) => Promise<core.PullRequest>
    >()
    expectTypeOf<core.GitHubClient['listPullRequests']>().toEqualTypeOf<
      (query?: core.PullRequestQuery) => Promise<core.PullRequest[]>
    >()
  })

  it('takes typed calls with await', async () => {
    const t = setup(
      json(201, restPr()),
      json(200, restPr()),
      json(200, [restListItem(1)]),
      json(200, restPr()),
      merged(),
    )
    const input: NewPullRequest = {
      head: 'hl/309-pr-calls',
      base: 'main',
      title: 'HL-309: PR calls',
      body: 'Closes #56',
      draft: false,
    }
    const query: PullRequestQuery = { state: 'all', head: 'hl/309-pr-calls' }
    const options: MergeOptions = { sha: HEAD_SHA, title: 'T', method: 'squash' }
    const opened: PullRequest = await t.client.openPullRequest(input)
    const got: PullRequest = await t.client.getPullRequest(opened.number)
    const listed: PullRequest[] = await t.client.listPullRequests(query)
    const ready: PullRequest = await t.client.markReady(got.number)
    const result: MergeResult = await t.client.mergePullRequest(ready.number, options)
    expect(listed).toHaveLength(1)
    expect(result.sha).toBe(MERGE_SHA)
  })
})
