// Acceptance tests for HL-314 items 1 to 5: the milestone calls of the real GitHub client and of
// the fake. The cases come from .hydraloop/specs/HL-314/spec.md.
//
// No test calls GitHub, the network or a real gh, and no test waits for real time. Each client
// gets a fake fetch that gives a fresh Response per answer, a fake sleep that records its waits,
// a fixed now and a made-up token. The global fetch is a spy and getToken is wrapped in a spy, so
// a call that falls back to a default shows.
//
// The time zone tests use Pacific/Pago_Pago (UTC-11) and Pacific/Kiritimati (UTC+14). At
// 2026-12-14T10:30:00Z the date is 2026-12-13 in Pago Pago, 2026-12-14 in UTC and 2026-12-15 in
// Kiritimati, so one instant gives three different todays.
//
// The type checks of item 5 run in `npm run typecheck`, not in vitest.
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { HydraError } from '../../../src/core/errors.js'
import { createClient } from '../../../src/core/github/client.js'
import type {
  ClientOptions,
  CurrentMilestoneOptions,
  GitHubClient,
  IssueListState,
  MilestoneQuery,
  RepoRef,
} from '../../../src/core/github/client.js'
import {
  closeMilestone,
  currentMilestone,
  listMilestones,
  pickCurrentMilestone,
} from '../../../src/core/github/milestones.js'
import type { MilestoneContext } from '../../../src/core/github/milestones.js'
import { GitHubApiError } from '../../../src/core/github/request.js'
import type { Fetch, RequestOptions, Sleep } from '../../../src/core/github/request.js'
import type { Milestone } from '../../../src/core/github/types.js'
import { FakeGitHub } from '../../support/fake-github.js'

// getToken is the default token. Wrap it in a spy so a read through the default shows, and no
// test can run the real gh.
const { getTokenSpy } = vi.hoisted(() => ({ getTokenSpy: vi.fn() }))

vi.mock('../../../src/core/github/token.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../src/core/github/token.js')>()
  getTokenSpy.mockImplementation(() => Promise.resolve('test-token-env-1'))
  return { ...real, getToken: getTokenSpy }
})

/** The instant of the time zone tests: 2026-12-13 in Pago Pago, 12-14 in UTC, 12-15 in Kiritimati. */
const NOW_ISO = '2026-12-14T10:30:00Z'
const NOW = Date.parse(NOW_ISO)
const TOKEN = 'test-token-1'
/** A marker put in bad input and in odd answers, so a test can check an error does not echo it. */
const PROBE = 'probe7'

const KIRITIMATI = 'Pacific/Kiritimati'
const PAGO_PAGO = 'Pacific/Pago_Pago'

const ORIGIN = 'https://api.github.com'
/** The milestones path of the repo o/r. */
const M = '/repos/o/r/milestones'
/** The first page of the open milestones as paginate asks for it. */
const M_OPEN_PAGE = `${M}?state=open&per_page=100`

/** The line a write's error ends with when a try got a 5xx or a network error. */
const MAY = ' The change may have gone through; check before you try again.'

const QUERY_MESSAGE = 'listMilestones: query must be an object'
const STATE_MESSAGE = 'listMilestones: query.state must be open, closed or all'
const OPTIONS_MESSAGE = 'currentMilestone: options must be an object'
const TIME_ZONE_MESSAGE =
  'currentMilestone: options.timeZone must be a time zone such as UTC or Europe/Berlin'
const CLOSE_MESSAGE = 'closeMilestone: number must be a whole number of 1 or more'

/** The 6 keys of Milestone, in type order. */
const MILESTONE_KEYS = ['number', 'title', 'state', 'due_on', 'open_issues', 'closed_issues']

/** A REST milestone as GitHub sends it, with many keys the client leaves out. */
const REST_MILESTONE: Readonly<Record<string, unknown>> = Object.freeze({
  url: 'https://api.github.com/repos/o/r/milestones/3',
  html_url: 'https://github.com/o/r/milestone/3',
  labels_url: 'https://api.github.com/repos/o/r/milestones/3/labels',
  id: 9003,
  node_id: 'MI_test_node_3',
  number: 3,
  title: 'Sprint 3',
  description: 'The third sprint',
  creator: { login: 'test-owner', id: 1, type: 'User', site_admin: false },
  open_issues: 4,
  closed_issues: 8,
  state: 'open',
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-02T10:00:00Z',
  due_on: '2026-12-25T00:00:00Z',
  closed_at: null,
})

/** A REST milestone with this number; the other fields follow from it. */
function rest(number: number, fields: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...REST_MILESTONE,
    url: `https://api.github.com/repos/o/r/milestones/${number}`,
    html_url: `https://github.com/o/r/milestone/${number}`,
    labels_url: `https://api.github.com/repos/o/r/milestones/${number}/labels`,
    id: 9000 + number,
    node_id: `MI_test_node_${number}`,
    number,
    title: `Sprint ${number}`,
    ...fields,
  }
}

/** A REST milestone with this number and due_on. */
function due(number: number, dueOn: string | null, fields: Record<string, unknown> = {}) {
  return rest(number, { due_on: dueOn, ...fields })
}

/** The Milestone the client gives for rest(number), with these fields set. */
function milestone(number: number, fields: Partial<Milestone> = {}): Milestone {
  return {
    number,
    title: `Sprint ${number}`,
    state: 'open',
    due_on: '2026-12-25T00:00:00Z',
    open_issues: 4,
    closed_issues: 8,
    ...fields,
  }
}

/** A Milestone for pickCurrentMilestone. */
function ms(number: number, dueOn: string | null, state: 'open' | 'closed' = 'open'): Milestone {
  return milestone(number, { due_on: dueOn, state })
}

/** The numbers of a list, in order. */
function numbers(list: readonly Milestone[]): number[] {
  return list.map((m) => m.number)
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

/** An answer with no body. */
function empty(status: number): Answer {
  return () => new Response(null, { status })
}

/** A one-page list. */
function list(...items: unknown[]): Answer {
  return json(200, items)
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
  readonly options: ClientOptions
  readonly fetch: Mock<Fetch>
  readonly sleep: Mock<Sleep>
  readonly token: Mock<() => Promise<string>>
  /** The requests, in order. */
  sent(): Sent[]
  /** Each request as [method, path], in order. */
  calls(): [string | undefined, string][]
  /** The waits sleep got, in ms. */
  waits(): number[]
}

function makeSetup(repo: string, now: number, answers: Answer[]): Setup {
  const fetch = fakeFetch(...answers)
  const sleep = vi.fn<Sleep>(() => Promise.resolve())
  const token = vi.fn<() => Promise<string>>(() => Promise.resolve(TOKEN))
  const options: ClientOptions = { fetch, sleep, now: () => now, token }
  const sent = (): Sent[] =>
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
    })
  return {
    client: createClient({ repo }, options),
    options,
    fetch,
    sleep,
    token,
    sent,
    calls: () => sent().map((s) => [s.method, s.path]),
    waits: () => sleep.mock.calls.map((call) => call[0]),
  }
}

/** The fakes and a client for o/r whose clock is NOW. */
function setup(...answers: Answer[]): Setup {
  return makeSetup('o/r', NOW, answers)
}

/** The fakes and a client for o/r whose clock is now. */
function setupAt(now: number, ...answers: Answer[]): Setup {
  return makeSetup('o/r', now, answers)
}

interface Loose {
  listMilestones(...args: unknown[]): unknown
  currentMilestone(...args: unknown[]): unknown
  closeMilestone(...args: unknown[]): unknown
}

/** The client's calls as functions that take anything, past the types. */
function loose(client: GitHubClient | FakeGitHub): Loose {
  return client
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

/** The milestone misfit: fixed message, the place, tries 0, no marker. */
function expectMisfit(err: unknown, place: Place): void {
  expectApiError(
    err,
    `GitHub sent a milestone HydraLoop cannot read for ${place.method} ${place.path}.`,
    place,
    0,
  )
  expect((err as Error).message.toLowerCase()).not.toContain(PROBE)
}

/** The value is this Milestone: exactly the 6 keys in type order, frozen. */
function expectMilestone(value: unknown, want: Milestone): void {
  expect(value).toEqual(want)
  expect(Object.keys(value as object)).toEqual(MILESTONE_KEYS)
  expect(Object.isFrozen(value)).toBe(true)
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

/** Milestones due on 12-13, 12-14 and 12-15 (UTC dates), and one due 12-25. */
const ZONE_LIST = [
  due(1, '2026-12-13T00:00:00Z'),
  due(2, '2026-12-14T00:00:00Z'),
  due(3, '2026-12-15T00:00:00Z'),
  due(4, '2026-12-25T00:00:00Z'),
]

/** The same list as Milestones. */
const ZONE_MILESTONES = [
  ms(1, '2026-12-13T00:00:00Z'),
  ms(2, '2026-12-14T00:00:00Z'),
  ms(3, '2026-12-15T00:00:00Z'),
  ms(4, '2026-12-25T00:00:00Z'),
]

describe('item 1: pickCurrentMilestone, the rule alone', () => {
  it('the nearest open due date wins, in any input order', () => {
    const list = [
      ms(1, '2026-12-25T00:00:00Z'),
      ms(2, '2026-12-20T00:00:00Z'),
      ms(3, '2026-12-31T00:00:00Z'),
    ]
    expect(pickCurrentMilestone(list, NOW, 'UTC')).toEqual(list[1])
    expect(pickCurrentMilestone([...list].reverse(), NOW, 'UTC')).toEqual(list[1])
  })

  it('skips a milestone whose due date is past', () => {
    const list = [ms(1, '2026-12-10T00:00:00Z'), ms(2, '2026-12-20T00:00:00Z')]
    expect(pickCurrentMilestone(list, NOW, 'UTC')).toEqual(list[1])
  })

  it('skips a milestone due yesterday, even an hour before midnight', () => {
    const list = [ms(1, '2026-12-13T23:00:00Z'), ms(2, '2026-12-20T00:00:00Z')]
    expect(pickCurrentMilestone(list, NOW, 'UTC')).toEqual(list[1])
  })

  it('a milestone due today is current, also when its due time is before now', () => {
    const early = [ms(1, '2026-12-14T00:00:00Z'), ms(2, '2026-12-20T00:00:00Z')]
    expect(pickCurrentMilestone(early, NOW, 'UTC')).toEqual(early[0])
    const late = [ms(1, '2026-12-14T23:59:59Z'), ms(2, '2026-12-20T00:00:00Z')]
    expect(pickCurrentMilestone(late, NOW, 'UTC')).toEqual(late[0])
  })

  it('skips a milestone with no due date', () => {
    const list = [ms(1, null), ms(2, '2026-12-20T00:00:00Z')]
    expect(pickCurrentMilestone(list, NOW, 'UTC')).toEqual(list[1])
  })

  it('skips a closed milestone, even when it is the nearest', () => {
    const list = [ms(1, '2026-12-15T00:00:00Z', 'closed'), ms(2, '2026-12-20T00:00:00Z')]
    expect(pickCurrentMilestone(list, NOW, 'UTC')).toEqual(list[1])
  })

  it('equal due dates give the lowest number, by date and not by time', () => {
    const list = [
      ms(5, '2026-12-20T01:00:00Z'),
      ms(3, '2026-12-20T23:00:00Z'),
      ms(4, '2026-12-20T12:00:00Z'),
    ]
    expect(pickCurrentMilestone(list, NOW, 'UTC')).toEqual(list[1])
  })

  it('gives null when none is left', () => {
    expect(pickCurrentMilestone([], NOW, 'UTC')).toBeNull()
    const list = [
      ms(1, '2026-12-01T00:00:00Z'),
      ms(2, null),
      ms(3, '2026-12-20T00:00:00Z', 'closed'),
      ms(4, '2026-12-13T00:00:00Z'),
    ]
    expect(pickCurrentMilestone(list, NOW, 'UTC')).toBeNull()
  })

  it('today follows the time zone: one instant, three todays', () => {
    expect(pickCurrentMilestone(ZONE_MILESTONES, NOW, PAGO_PAGO)?.number).toBe(1)
    expect(pickCurrentMilestone(ZONE_MILESTONES, NOW, 'UTC')?.number).toBe(2)
    expect(pickCurrentMilestone(ZONE_MILESTONES, NOW, KIRITIMATI)?.number).toBe(3)
  })

  it('Kiritimati skips a milestone due today in UTC; Pago Pago keeps one due yesterday in UTC', () => {
    const today = [ms(2, '2026-12-14T00:00:00Z')]
    expect(pickCurrentMilestone(today, NOW, 'UTC')?.number).toBe(2)
    expect(pickCurrentMilestone(today, NOW, KIRITIMATI)).toBeNull()
    const yesterday = [ms(1, '2026-12-13T00:00:00Z')]
    expect(pickCurrentMilestone(yesterday, NOW, 'UTC')).toBeNull()
    expect(pickCurrentMilestone(yesterday, NOW, PAGO_PAGO)?.number).toBe(1)
  })

  it('the due date is the UTC date of due_on, whatever offset due_on has', () => {
    // 2026-12-15T02:00+05:00 is 2026-12-14T21:00Z: due 12-14.
    const east = [ms(7, '2026-12-15T02:00:00+05:00')]
    expect(pickCurrentMilestone(east, NOW, 'UTC')?.number).toBe(7)
    expect(pickCurrentMilestone(east, NOW, KIRITIMATI)).toBeNull()
    // 2026-12-13T23:00-05:00 is 2026-12-14T04:00Z: due 12-14, not 12-13.
    const west = [ms(8, '2026-12-13T23:00:00-05:00')]
    expect(pickCurrentMilestone(west, NOW, 'UTC')?.number).toBe(8)
  })

  it('today moves with now', () => {
    const list = [ms(1, '2026-12-14T00:00:00Z'), ms(2, '2026-12-20T00:00:00Z')]
    expect(pickCurrentMilestone(list, Date.parse('2026-12-14T23:59:59Z'), 'UTC')?.number).toBe(1)
    expect(pickCurrentMilestone(list, Date.parse('2026-12-15T00:00:00Z'), 'UTC')?.number).toBe(2)
    expect(pickCurrentMilestone(list, Date.parse('2026-12-21T00:00:00Z'), 'UTC')).toBeNull()
  })

  it('does not change the list it is given', () => {
    const list = [ms(3, '2026-12-25T00:00:00Z'), ms(1, '2026-12-20T00:00:00Z')]
    const copy = structuredClone(list)
    pickCurrentMilestone(list, NOW, KIRITIMATI)
    expect(list).toEqual(copy)
  })
})

describe('item 1: currentMilestone through a fake fetch and now', () => {
  it('sends one GET of the open milestones with only state=open and per_page=100', async () => {
    const t = setup(list(...ZONE_LIST))
    await t.client.currentMilestone()
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'GET',
      origin: ORIGIN,
      path: M,
      params: { state: 'open', per_page: '100' },
      paramCount: 2,
      body: undefined,
    })
    expect(sent[0]?.headers.authorization).toBe(`Bearer ${TOKEN}`)
  })

  it('the nearest open due date wins and a past one is skipped', async () => {
    const t = setup(
      list(
        due(1, '2026-12-01T00:00:00Z'),
        due(2, '2026-12-31T00:00:00Z'),
        due(3, '2026-12-20T00:00:00Z'),
        due(4, '2026-12-28T00:00:00Z'),
      ),
    )
    expectMilestone(
      await t.client.currentMilestone(),
      milestone(3, { due_on: '2026-12-20T00:00:00Z' }),
    )
  })

  it('a milestone due today is current', async () => {
    const t = setup(list(due(2, '2026-12-14T00:00:00Z'), due(3, '2026-12-20T00:00:00Z')))
    expect((await t.client.currentMilestone())?.number).toBe(2)
  })

  it('skips no due date and a closed one in the answer', async () => {
    const t = setup(
      list(
        due(1, null),
        rest(2, { due_on: '2026-12-15T00:00:00Z', state: 'closed' }),
        due(3, '2026-12-20T00:00:00Z'),
      ),
    )
    expect((await t.client.currentMilestone())?.number).toBe(3)
  })

  it('equal due dates give the lowest number', async () => {
    const t = setup(list(due(9, '2026-12-20T00:00:00Z'), due(6, '2026-12-20T00:00:00Z')))
    expect((await t.client.currentMilestone())?.number).toBe(6)
  })

  it('gives null when none is left, and for an empty list', async () => {
    const t = setup(list(due(1, '2026-12-01T00:00:00Z'), due(2, null)), list())
    expect(await t.client.currentMilestone()).toBeNull()
    expect(await t.client.currentMilestone()).toBeNull()
  })

  it('uses UTC with no options, with an empty object and with timeZone undefined', async () => {
    const t = setup(list(...ZONE_LIST), list(...ZONE_LIST), list(...ZONE_LIST))
    expect((await t.client.currentMilestone())?.number).toBe(2)
    expect((await t.client.currentMilestone({}))?.number).toBe(2)
    expect((await t.client.currentMilestone({ timeZone: undefined }))?.number).toBe(2)
  })

  it('today follows the time zone: the same instant in Pago Pago, UTC and Kiritimati', async () => {
    const t = setup(list(...ZONE_LIST), list(...ZONE_LIST), list(...ZONE_LIST))
    expect((await t.client.currentMilestone({ timeZone: PAGO_PAGO }))?.number).toBe(1)
    expect((await t.client.currentMilestone({ timeZone: 'UTC' }))?.number).toBe(2)
    expect((await t.client.currentMilestone({ timeZone: KIRITIMATI }))?.number).toBe(3)
  })

  it("today follows the client's now", async () => {
    const answers = (): Answer[] => [list(due(2, '2026-12-14T00:00:00Z'), due(5, null))]
    const before = setupAt(Date.parse('2026-12-14T23:59:59Z'), ...answers())
    expect((await before.client.currentMilestone())?.number).toBe(2)
    const after = setupAt(Date.parse('2026-12-15T00:00:00Z'), ...answers())
    expect(await after.client.currentMilestone()).toBeNull()
  })

  it('reads every page before it picks', async () => {
    const page2 = `${ORIGIN}${M}?state=open&per_page=100&page=2`
    const t = setup(
      json(200, [due(1, '2026-12-31T00:00:00Z')], { link: `<${page2}>; rel="next"` }),
      json(200, [due(2, '2026-12-20T00:00:00Z')]),
    )
    expect((await t.client.currentMilestone())?.number).toBe(2)
    expect(t.sent()[1]?.url).toBe(page2)
  })

  it('gives the milestone mapped and frozen, with its counts', async () => {
    const t = setup(list(due(3, '2026-12-20T00:00:00Z', { open_issues: 0, closed_issues: 12 })))
    expectMilestone(
      await t.client.currentMilestone({ timeZone: KIRITIMATI }),
      milestone(3, { due_on: '2026-12-20T00:00:00Z', open_issues: 0, closed_issues: 12 }),
    )
  })

  it('passes a list error through as it is', async () => {
    const t = setup(json(404, { message: 'Not Found' }))
    expectApiError(
      await rejectionOf(() => t.client.currentMilestone()),
      `GitHub answered 404 to GET ${M_OPEN_PAGE}: Not Found.`,
      { status: 404, method: 'GET', path: M_OPEN_PAGE },
      1,
    )
  })

  it('passes a misfit item through as the milestone misfit', async () => {
    const t = setup(list(due(1, '2026-12-20T00:00:00Z'), rest(2, { state: PROBE })))
    expectMisfit(await rejectionOf(() => t.client.currentMilestone()), {
      status: 200,
      method: 'GET',
      path: M,
    })
  })
})

/** Misfit REST milestones, each read through toMilestone. */
const BAD_ITEMS: [string, unknown][] = [
  ['the probe as text', PROBE],
  ['null', null],
  ['a number', 3],
  ['an array', [rest(3)]],
  [
    'no number',
    (() => {
      const item = rest(3)
      delete item.number
      return item
    })(),
  ],
  ['number 0', rest(0)],
  ['number 1.5', rest(1.5)],
  ["number '3'", rest(3, { number: '3' })],
  ['number 2**53', rest(2 ** 53)],
  [
    'no title',
    (() => {
      const item = rest(3)
      delete item.title
      return item
    })(),
  ],
  ['title a number', rest(3, { title: 3 })],
  ['title null', rest(3, { title: null })],
  ['state the probe', rest(3, { state: PROBE })],
  ['state OPEN', rest(3, { state: 'OPEN' })],
  [
    'no state',
    (() => {
      const item = rest(3)
      delete item.state
      return item
    })(),
  ],
  ['due_on the probe', rest(3, { due_on: PROBE })],
  ['due_on a number', rest(3, { due_on: 1_800_000_000_000 })],
  ['due_on an object', rest(3, { due_on: {} })],
  ['open_issues -1', rest(3, { open_issues: -1 })],
  ['open_issues 1.5', rest(3, { open_issues: 1.5 })],
  ["open_issues '4'", rest(3, { open_issues: '4' })],
  [
    'no open_issues',
    (() => {
      const item = rest(3)
      delete item.open_issues
      return item
    })(),
  ],
  ['closed_issues null', rest(3, { closed_issues: null })],
  ['closed_issues 2**53', rest(3, { closed_issues: 2 ** 53 })],
  [
    'no closed_issues',
    (() => {
      const item = rest(3)
      delete item.closed_issues
      return item
    })(),
  ],
]

/** Query values that are not an object. */
/** A Proxy that is revoked: every check on it throws. */
function revoked(): object {
  const { proxy, revoke } = Proxy.revocable({}, {})
  revoke()
  return proxy
}

/** A Proxy whose own-key check throws. */
function ownKeyTrap(): object {
  return new Proxy(
    {},
    {
      getOwnPropertyDescriptor(): PropertyDescriptor {
        throw new Error(PROBE)
      },
    },
  )
}

const BAD_QUERIES: [string, () => unknown][] = [
  ['a revoked Proxy', revoked],
  ['null', () => null],
  ['the text open', () => 'open'],
  ['a number', () => 7],
  ['true', () => true],
  ['an array', () => [{ state: 'open' }]],
  ['the probe', () => PROBE],
]

/** query.state values that are not open, closed or all. */
const BAD_STATES: [string, () => unknown][] = [
  ['a Proxy whose own-key check throws', ownKeyTrap],
  ['the probe', () => ({ state: PROBE })],
  ['OPEN', () => ({ state: 'OPEN' })],
  ['opened', () => ({ state: 'opened' })],
  ['empty text', () => ({ state: '' })],
  ['null', () => ({ state: null })],
  ['a number', () => ({ state: 1 })],
  ['a String object', () => ({ state: new String('open') })],
  ['an array', () => ({ state: ['open'] })],
  [
    'a getter that throws',
    () => ({
      get state(): string {
        throw new Error(PROBE)
      },
    }),
  ],
]

describe('item 2: listMilestones', () => {
  it('sends one GET with state=open by default and gives the mapped milestones', async () => {
    const t = setup(list(rest(3)))
    const result = await t.client.listMilestones()
    expect(result).toHaveLength(1)
    expectMilestone(result[0], milestone(3))
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'GET',
      origin: ORIGIN,
      path: M,
      params: { state: 'open', per_page: '100' },
      paramCount: 2,
      body: undefined,
    })
    expect(sent[0]?.headers.authorization).toBe(`Bearer ${TOKEN}`)
    expect(t.token).toHaveBeenCalled()
  })

  it('sends state=open for an empty query', async () => {
    const t = setup(list())
    await t.client.listMilestones({})
    expect(t.sent()[0]?.params).toEqual({ state: 'open', per_page: '100' })
  })

  it.each(['open', 'closed', 'all'] as const)('sends state=%s and no sort', async (state) => {
    const t = setup(list())
    await t.client.listMilestones({ state })
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]?.params).toEqual({ state, per_page: '100' })
    expect(sent[0]?.paramCount).toBe(2)
  })

  it('reads every page through the Link next and keeps both pages', async () => {
    const page2 = `${ORIGIN}${M}?state=all&per_page=100&page=2`
    const t = setup(
      json(200, [rest(5), rest(2, { state: 'closed' })], {
        link: `<${page2}>; rel="next", <${page2}>; rel="last"`,
      }),
      json(200, [rest(9)]),
    )
    const result = await t.client.listMilestones({ state: 'all' })
    expect(numbers(result)).toEqual([5, 2, 9])
    expect(t.calls()).toEqual([
      ['GET', M],
      ['GET', M],
    ])
    expect(t.sent()[1]?.url).toBe(page2)
  })

  it("keeps GitHub's order: not sorted by number, due date or title", async () => {
    const t = setup(
      list(
        due(7, '2026-12-01T00:00:00Z'),
        due(2, null),
        due(10, '2026-12-31T00:00:00Z'),
        due(1, '2026-12-20T00:00:00Z'),
      ),
    )
    expect(numbers(await t.client.listMilestones())).toEqual([7, 2, 10, 1])
  })

  it('maps each item to exactly the 6 keys, frozen, in a plain array', async () => {
    const t = setup(
      list(
        rest(1, { title: '', state: 'closed', open_issues: 0, closed_issues: 0 }),
        rest(2, { due_on: null }),
        (() => {
          const item = rest(3)
          delete item.due_on
          return item
        })(),
      ),
    )
    const result = await t.client.listMilestones({ state: 'all' })
    expect(Array.isArray(result)).toBe(true)
    expect(Object.isFrozen(result)).toBe(false)
    expectMilestone(
      result[0],
      milestone(1, { title: '', state: 'closed', open_issues: 0, closed_issues: 0 }),
    )
    expectMilestone(result[1], milestone(2, { due_on: null }))
    expectMilestone(result[2], milestone(3, { due_on: null }))
  })

  it('keeps due_on as GitHub sent it', async () => {
    const t = setup(list(due(4, '2026-12-15T02:00:00+05:00')))
    expect((await t.client.listMilestones())[0]?.due_on).toBe('2026-12-15T02:00:00+05:00')
  })

  it('takes the largest safe number and count', async () => {
    const big = 2 ** 53 - 1
    const t = setup(list(rest(big, { open_issues: big, closed_issues: big })))
    const result = await t.client.listMilestones()
    expect(result[0]).toMatchObject({ number: big, open_issues: big, closed_issues: big })
  })

  it('gives [] for an empty list', async () => {
    const t = setup(list())
    expect(await t.client.listMilestones()).toEqual([])
  })

  it('names the repo of client.repo as it is in the path', async () => {
    const t = makeSetup('Test-Org/repo.x', NOW, [list()])
    await t.client.listMilestones()
    expect(t.sent()[0]?.path).toBe('/repos/Test-Org/repo.x/milestones')
  })

  it('sends a GET again after a 502 (GET is retried)', async () => {
    const t = setup(empty(502), list(rest(3)))
    expect(numbers(await t.client.listMilestones())).toEqual([3])
    expect(t.calls()).toEqual([
      ['GET', M],
      ['GET', M],
    ])
    expect(t.waits()).toEqual([2000])
  })

  it('rejects a 404 with the request error as it is', async () => {
    const t = setup(json(404, { message: 'Not Found' }))
    expectApiError(
      await rejectionOf(() => t.client.listMilestones()),
      `GitHub answered 404 to GET ${M_OPEN_PAGE}: Not Found.`,
      { status: 404, method: 'GET', path: M_OPEN_PAGE },
      1,
    )
  })

  it.each(BAD_ITEMS)('fails the whole call on a misfit item (%s)', async (_name, item) => {
    const t = setup(list(rest(1), item))
    expectMisfit(await rejectionOf(() => t.client.listMilestones()), {
      status: 200,
      method: 'GET',
      path: M,
    })
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('fails the whole call on a misfit item of page 2', async () => {
    const page2 = `${ORIGIN}${M}?state=open&per_page=100&page=2`
    const t = setup(
      json(200, [rest(1)], { link: `<${page2}>; rel="next"` }),
      json(200, [rest(2), rest(3, { title: 3 })]),
    )
    expectMisfit(await rejectionOf(() => t.client.listMilestones()), {
      status: 200,
      method: 'GET',
      path: M,
    })
    expect(t.fetch).toHaveBeenCalledTimes(2)
  })

  it('reads own keys only: a number only on the prototype is a misfit', async () => {
    const item = rest(3)
    delete item.number
    const text = `[{"__proto__":{"number":3},${JSON.stringify(item).slice(1)}]`
    const t = setup(() => new Response(text, { status: 200 }))
    expectMisfit(await rejectionOf(() => t.client.listMilestones()), {
      status: 200,
      method: 'GET',
      path: M,
    })
  })

  it.each(BAD_QUERIES)('refuses query %s before the token is read', async (_name, make) => {
    const t = setup(list())
    expectTypeError(await rejectionOf(() => loose(t.client).listMilestones(make())), QUERY_MESSAGE)
    expectNothingSent(t)
  })

  it.each(BAD_STATES)('refuses query.state %s before the token is read', async (_name, make) => {
    const t = setup(list())
    expectTypeError(await rejectionOf(() => loose(t.client).listMilestones(make())), STATE_MESSAGE)
    expectNothingSent(t)
  })
})

/** Options values that are not an object. */
const BAD_OPTIONS: [string, () => unknown][] = [
  ['a revoked Proxy', revoked],
  ['null', () => null],
  ['the text UTC', () => 'UTC'],
  ['a number', () => 14],
  ['true', () => true],
  ['an array', () => [{ timeZone: 'UTC' }]],
]

/** timeZone values that are not a time zone name. */
const BAD_TIME_ZONES: [string, () => unknown][] = [
  ['an offset +14:00', () => '+14:00'],
  ['an offset -11:00', () => '-11:00'],
  ['an offset with U+2212', () => '\u221211:00'],
  ['an offset +00:00', () => '+00:00'],
  ['an unknown name', () => 'Mars/Olympus_Mons'],
  ['the probe', () => PROBE],
  ['empty text', () => ''],
  ['a number', () => 14],
  ['null', () => null],
  ['a String object', () => new String('UTC')],
]

describe('item 2: currentMilestone checks its options', () => {
  it.each(BAD_OPTIONS)('refuses options %s before the token is read', async (_name, make) => {
    const t = setup(list())
    expectTypeError(
      await rejectionOf(() => loose(t.client).currentMilestone(make())),
      OPTIONS_MESSAGE,
    )
    expectNothingSent(t)
  })

  it.each(BAD_TIME_ZONES)('refuses timeZone %s before the token is read', async (_name, make) => {
    const t = setup(list())
    expectTypeError(
      await rejectionOf(() => loose(t.client).currentMilestone({ timeZone: make() })),
      TIME_ZONE_MESSAGE,
    )
    expectNothingSent(t)
  })

  it('refuses options whose own-key check throws with the timeZone message', async () => {
    const t = setup(list())
    expectTypeError(
      await rejectionOf(() => loose(t.client).currentMilestone(ownKeyTrap())),
      TIME_ZONE_MESSAGE,
    )
    expectNothingSent(t)
    expectTypeError(
      await rejectionOf(() => loose(new FakeGitHub()).currentMilestone(ownKeyTrap())),
      TIME_ZONE_MESSAGE,
    )
  })

  it('refuses a timeZone getter that throws with the timeZone message', async () => {
    const t = setup(list())
    const options = {
      get timeZone(): string {
        throw new Error(PROBE)
      },
    }
    expectTypeError(
      await rejectionOf(() => loose(t.client).currentMilestone(options)),
      TIME_ZONE_MESSAGE,
    )
    expectNothingSent(t)
  })

  it.each(['UTC', 'Europe/Berlin', KIRITIMATI, PAGO_PAGO])('takes the name %s', async (zone) => {
    const t = setup(list())
    expect(await t.client.currentMilestone({ timeZone: zone })).toBeNull()
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })
})

/** Values that are not a number: a safe integer of 1 or more. */
const BAD_NUMBERS: [string, () => unknown][] = [
  ['0', () => 0],
  ['-0', () => -0],
  ['-1', () => -1],
  ['1.5', () => 1.5],
  ['NaN', () => NaN],
  ['Infinity', () => Infinity],
  ['2**53', () => 2 ** 53],
  ["'3'", () => '3'],
  ['3n', () => 3n],
  ['true', () => true],
  ['null', () => null],
  ['undefined', () => undefined],
  ['a Number object', () => new Number(3)],
  ['an array', () => [3]],
  ['an object', () => ({})],
  ['the probe', () => PROBE],
]

describe('item 3: closeMilestone', () => {
  it('sends one PATCH with exactly {"state":"closed"} and gives the mapped milestone', async () => {
    const answer = rest(3, { state: 'closed', open_issues: 0, closed_issues: 12 })
    const t = setup(json(200, answer))
    const result = await t.client.closeMilestone(3)
    expectMilestone(result, milestone(3, { state: 'closed', open_issues: 0, closed_issues: 12 }))
    const sent = t.sent()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'PATCH',
      origin: ORIGIN,
      path: `${M}/3`,
      paramCount: 0,
    })
    expect(JSON.parse(sent[0]?.body ?? 'null')).toEqual({ state: 'closed' })
    expect(sent[0]?.headers.authorization).toBe(`Bearer ${TOKEN}`)
  })

  it('gives the milestone as GitHub sent it, also when GitHub says it is still open', async () => {
    const t = setup(json(200, rest(3, { state: 'open' })))
    expectMilestone(await t.client.closeMilestone(3), milestone(3, { state: 'open' }))
  })

  it('sends the PATCH again after a 502 and gives the milestone of the retry', async () => {
    const t = setup(empty(502), json(200, rest(3, { state: 'closed' })))
    expectMilestone(await t.client.closeMilestone(3), milestone(3, { state: 'closed' }))
    expect(t.calls()).toEqual([
      ['PATCH', `${M}/3`],
      ['PATCH', `${M}/3`],
    ])
    expect(t.waits()).toEqual([2000])
    for (const s of t.sent()) expect(JSON.parse(s.body ?? 'null')).toEqual({ state: 'closed' })
  })

  it('sends the PATCH again after a 503 and a network error', async () => {
    const t = setup(empty(503), new Error(PROBE), json(200, rest(3, { state: 'closed' })))
    expect((await t.client.closeMilestone(3)).state).toBe('closed')
    expect(t.fetch).toHaveBeenCalledTimes(3)
    expect(t.waits()).toEqual([2000, 4000])
  })

  it('five 502s: waits 2, 4, 8, 16 s, then rejects with the 502 error', async () => {
    const t = setup(empty(502), empty(502), empty(502), empty(502), empty(502))
    expectApiError(
      await rejectionOf(() => t.client.closeMilestone(3)),
      `GitHub answered 502 to PATCH ${M}/3.${MAY}`,
      { status: 502, method: 'PATCH', path: `${M}/3` },
      5,
    )
    expect(t.waits()).toEqual([2000, 4000, 8000, 16000])
    expect(t.fetch).toHaveBeenCalledTimes(5)
  })

  it('passes a 404 through as it is, with no retry', async () => {
    const t = setup(json(404, { message: 'Not Found' }), json(200, rest(3)))
    expectApiError(
      await rejectionOf(() => t.client.closeMilestone(3)),
      `GitHub answered 404 to PATCH ${M}/3: Not Found.`,
      { status: 404, method: 'PATCH', path: `${M}/3` },
      1,
    )
    expect(t.fetch).toHaveBeenCalledTimes(1)
    expect(t.waits()).toEqual([])
  })

  it('passes a 422 through as it is, with no retry', async () => {
    const t = setup(json(422, { message: 'Validation Failed' }))
    expectApiError(
      await rejectionOf(() => t.client.closeMilestone(3)),
      `GitHub answered 422 to PATCH ${M}/3: Validation Failed.`,
      { status: 422, method: 'PATCH', path: `${M}/3` },
      1,
    )
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it.each(BAD_ITEMS)('gives the misfit for an answer that is %s', async (_name, item) => {
    const t = setup(json(200, item))
    expectMisfit(await rejectionOf(() => t.client.closeMilestone(3)), {
      status: 200,
      method: 'PATCH',
      path: `${M}/3`,
    })
  })

  it("names the answer's status in the misfit", async () => {
    const t = setup(json(201, rest(3, { title: null })))
    expectMisfit(await rejectionOf(() => t.client.closeMilestone(3)), {
      status: 201,
      method: 'PATCH',
      path: `${M}/3`,
    })
  })

  it('takes the largest safe number and writes it in plain digits', async () => {
    const big = 2 ** 53 - 1
    const t = setup(json(200, rest(big, { state: 'closed' })))
    await t.client.closeMilestone(big)
    expect(t.sent()[0]?.path).toBe(`${M}/9007199254740991`)
  })

  it('names the repo of client.repo as it is in the path', async () => {
    const t = makeSetup('Test-Org/repo.x', NOW, [json(200, rest(3, { state: 'closed' }))])
    await t.client.closeMilestone(3)
    expect(t.sent()[0]?.path).toBe('/repos/Test-Org/repo.x/milestones/3')
  })

  it.each(BAD_NUMBERS)('refuses number %s before the token is read', async (_name, make) => {
    const t = setup(json(200, rest(3)))
    expectTypeError(await rejectionOf(() => loose(t.client).closeMilestone(make())), CLOSE_MESSAGE)
    expectNothingSent(t)
  })

  it('refuses a call with no arguments', async () => {
    const t = setup(json(200, rest(3)))
    expectTypeError(await rejectionOf(() => loose(t.client).closeMilestone()), CLOSE_MESSAGE)
    expectNothingSent(t)
  })
})

describe('items 1 to 3: the calls of milestones.ts take a context', () => {
  function context(t: Setup): MilestoneContext {
    const options: RequestOptions = {
      fetch: t.fetch,
      sleep: t.sleep,
      now: () => NOW,
      token: t.token,
    }
    return { repo: { owner: 'o', name: 'r' }, options }
  }

  it('listMilestones(ctx, query) sends the GET and gives the milestones', async () => {
    const t = setup(list(rest(3)))
    expect(numbers(await listMilestones(context(t), { state: 'all' }))).toEqual([3])
    expect(t.sent()[0]?.params).toEqual({ state: 'all', per_page: '100' })
  })

  it('currentMilestone(ctx, options) uses the context now and the time zone', async () => {
    const t = setup(list(...ZONE_LIST))
    expect((await currentMilestone(context(t), { timeZone: KIRITIMATI }))?.number).toBe(3)
  })

  it('closeMilestone(ctx, n) sends the PATCH', async () => {
    const t = setup(json(200, rest(3, { state: 'closed' })))
    expect((await closeMilestone(context(t), 3)).state).toBe('closed')
    expect(t.calls()).toEqual([['PATCH', `${M}/3`]])
  })
})

describe('item 4: the fake has the milestone calls', () => {
  /** The fake's 404 for a PATCH of milestone n. */
  function closeNotFound(n: number): string {
    const path = `/repos/test-owner/test-repo/milestones/${n}`
    return `GitHub answered 404 to PATCH ${path}: Not Found.`
  }

  it('seedMilestone gives a Milestone, numbers from 1 apart from issues, and logs nothing', () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a' })
    fake.seedIssue({ title: 'HL-2 b' })
    const first = fake.seedMilestone({ title: 'Sprint 1' })
    expect(first).toEqual({
      number: 1,
      title: 'Sprint 1',
      state: 'open',
      due_on: null,
      open_issues: 0,
      closed_issues: 0,
    })
    expect(Object.keys(first)).toEqual(MILESTONE_KEYS)
    const second = fake.seedMilestone({
      title: 'Sprint 2',
      state: 'closed',
      due_on: '2026-12-25T00:00:00Z',
    })
    expect(second).toMatchObject({ number: 2, state: 'closed', due_on: '2026-12-25T00:00:00Z' })
    expect(fake.seedIssue({ title: 'HL-3 c' }).number).toBe(3)
    expect(fake.writes).toEqual([])
  })

  it('counts open and closed issues in each milestone at the time of the call', async () => {
    const fake = new FakeGitHub()
    fake.seedMilestone({ title: 'Sprint 1' })
    fake.seedMilestone({ title: 'Sprint 2' })
    fake.seedIssue({ title: 'HL-1 a', milestone: 1 })
    fake.seedIssue({ title: 'HL-2 b', milestone: 1 })
    fake.seedIssue({ title: 'HL-3 c', milestone: 1, state: 'closed' })
    fake.seedIssue({ title: 'HL-4 d', milestone: 2 })
    fake.seedIssue({ title: 'HL-5 e' })
    const counts = async (): Promise<[number, number, number][]> =>
      (await fake.listMilestones()).map((m) => [m.number, m.open_issues, m.closed_issues])
    expect(await counts()).toEqual([
      [1, 2, 1],
      [2, 1, 0],
    ])
    await fake.closeIssue(1)
    await fake.updateIssue(4, { milestone: 1 })
    await fake.createIssue({ title: 'HL-6 f', body: '', milestone: 2 })
    expect(await counts()).toEqual([
      [1, 2, 2],
      [2, 1, 0],
    ])
  })

  it('listMilestones gives the milestones of the state in number order, open by default', async () => {
    const fake = new FakeGitHub()
    fake.seedMilestone({ title: 'Sprint 1', state: 'closed' })
    fake.seedMilestone({ title: 'Sprint 2', due_on: '2026-12-31T00:00:00Z' })
    fake.seedMilestone({ title: 'Sprint 3', due_on: '2026-12-20T00:00:00Z' })
    expect(numbers(await fake.listMilestones())).toEqual([2, 3])
    expect(numbers(await fake.listMilestones({}))).toEqual([2, 3])
    expect(numbers(await fake.listMilestones({ state: 'open' }))).toEqual([2, 3])
    expect(numbers(await fake.listMilestones({ state: 'closed' }))).toEqual([1])
    expect(numbers(await fake.listMilestones({ state: 'all' }))).toEqual([1, 2, 3])
    expect(fake.writes).toEqual([])
  })

  it.each(BAD_QUERIES)(
    'listMilestones refuses query %s with the real message',
    async (_n, make) => {
      const fake = new FakeGitHub()
      expectTypeError(await rejectionOf(() => loose(fake).listMilestones(make())), QUERY_MESSAGE)
      expect(fake.writes).toEqual([])
    },
  )

  it.each(BAD_STATES)(
    'listMilestones refuses query.state %s with the real message',
    async (_n, make) => {
      const fake = new FakeGitHub()
      expectTypeError(await rejectionOf(() => loose(fake).listMilestones(make())), STATE_MESSAGE)
    },
  )

  it('currentMilestone uses the same rule as the real client, on the fake clock', async () => {
    const fake = new FakeGitHub({ start: NOW_ISO })
    fake.seedMilestone({ title: 'Sprint 1', due_on: '2026-12-13T00:00:00Z' })
    fake.seedMilestone({ title: 'Sprint 2', due_on: '2026-12-14T00:00:00Z' })
    fake.seedMilestone({ title: 'Sprint 3', due_on: '2026-12-15T00:00:00Z' })
    fake.seedMilestone({ title: 'Sprint 4', due_on: '2026-12-25T00:00:00Z' })
    expect((await fake.currentMilestone({ timeZone: PAGO_PAGO }))?.number).toBe(1)
    expect((await fake.currentMilestone())?.number).toBe(2)
    expect((await fake.currentMilestone({ timeZone: 'UTC' }))?.number).toBe(2)
    expect((await fake.currentMilestone({ timeZone: KIRITIMATI }))?.number).toBe(3)
    const all = await fake.listMilestones()
    for (const zone of ['UTC', PAGO_PAGO, KIRITIMATI]) {
      expect(await fake.currentMilestone({ timeZone: zone })).toEqual(
        pickCurrentMilestone(all, fake.now(), zone),
      )
    }
    expect(fake.writes).toEqual([])
  })

  it('currentMilestone skips closed, past and undated milestones and follows advance', async () => {
    const fake = new FakeGitHub({ start: NOW_ISO })
    fake.seedMilestone({ title: 'Sprint 1', due_on: '2026-12-10T00:00:00Z' })
    fake.seedMilestone({ title: 'Sprint 2', state: 'closed', due_on: '2026-12-15T00:00:00Z' })
    fake.seedMilestone({ title: 'Backlog' })
    fake.seedMilestone({ title: 'Sprint 3', due_on: '2026-12-20T00:00:00Z' })
    fake.seedMilestone({ title: 'Sprint 4', due_on: '2026-12-20T00:00:00Z' })
    expect((await fake.currentMilestone())?.number).toBe(4)
    fake.advance(7 * 24 * 60 * 60 * 1000)
    expect(await fake.currentMilestone()).toBeNull()
  })

  it('currentMilestone gives null with no milestones', async () => {
    expect(await new FakeGitHub().currentMilestone()).toBeNull()
  })

  it.each(BAD_OPTIONS)(
    'currentMilestone refuses options %s with the real message',
    async (_n, make) => {
      const fake = new FakeGitHub()
      expectTypeError(
        await rejectionOf(() => loose(fake).currentMilestone(make())),
        OPTIONS_MESSAGE,
      )
    },
  )

  it.each(BAD_TIME_ZONES)(
    'currentMilestone refuses timeZone %s with the real message',
    async (_n, make) => {
      const fake = new FakeGitHub()
      expectTypeError(
        await rejectionOf(() => loose(fake).currentMilestone({ timeZone: make() })),
        TIME_ZONE_MESSAGE,
      )
    },
  )

  it('closeMilestone closes it, gives it and logs one write', async () => {
    const fake = new FakeGitHub()
    fake.seedMilestone({ title: 'Sprint 1', due_on: '2026-12-25T00:00:00Z' })
    fake.seedIssue({ title: 'HL-1 a', milestone: 1, state: 'closed' })
    const closed = await fake.closeMilestone(1)
    expect(closed).toEqual({
      number: 1,
      title: 'Sprint 1',
      state: 'closed',
      due_on: '2026-12-25T00:00:00Z',
      open_issues: 0,
      closed_issues: 1,
    })
    expect(fake.writes).toEqual([{ call: 'closeMilestone', args: [1] }])
    expect(numbers(await fake.listMilestones())).toEqual([])
    expect(numbers(await fake.listMilestones({ state: 'closed' }))).toEqual([1])
  })

  it('closeMilestone on a closed milestone gives it again', async () => {
    const fake = new FakeGitHub()
    fake.seedMilestone({ title: 'Sprint 1', state: 'closed' })
    expect((await fake.closeMilestone(1)).state).toBe('closed')
    expect((await fake.closeMilestone(1)).state).toBe('closed')
    expect(fake.writes).toEqual([
      { call: 'closeMilestone', args: [1] },
      { call: 'closeMilestone', args: [1] },
    ])
  })

  it('closeMilestone on an unknown number rejects with the 404 and logs the write', async () => {
    const fake = new FakeGitHub()
    fake.seedMilestone({ title: 'Sprint 1' })
    const err = await rejectionOf(() => fake.closeMilestone(99))
    expectApiError(
      err,
      closeNotFound(99),
      { status: 404, method: 'PATCH', path: '/repos/test-owner/test-repo/milestones/99' },
      1,
    )
    expect(fake.writes).toEqual([{ call: 'closeMilestone', args: [99] }])
    expect((await fake.listMilestones())[0]?.state).toBe('open')
  })

  it('closeMilestone does not take an issue number as a milestone number', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-1 a' })
    fake.seedIssue({ title: 'HL-2 b' })
    fake.seedMilestone({ title: 'Sprint 1' })
    expectApiError(
      await rejectionOf(() => fake.closeMilestone(2)),
      closeNotFound(2),
      { status: 404, method: 'PATCH', path: '/repos/test-owner/test-repo/milestones/2' },
      1,
    )
  })

  it.each(BAD_NUMBERS)(
    'closeMilestone refuses number %s with the real message',
    async (_n, make) => {
      const fake = new FakeGitHub()
      fake.seedMilestone({ title: 'Sprint 1' })
      expectTypeError(await rejectionOf(() => loose(fake).closeMilestone(make())), CLOSE_MESSAGE)
      expect((await fake.listMilestones())[0]?.state).toBe('open')
    },
  )
})

describe('item 5: the types', () => {
  it('GitHubClient has the 3 milestone calls of the spec', () => {
    expectTypeOf<GitHubClient['listMilestones']>().toEqualTypeOf<
      (query?: MilestoneQuery) => Promise<Milestone[]>
    >()
    expectTypeOf<GitHubClient['currentMilestone']>().toEqualTypeOf<
      (options?: CurrentMilestoneOptions) => Promise<Milestone | null>
    >()
    expectTypeOf<GitHubClient['closeMilestone']>().toEqualTypeOf<
      (number: number) => Promise<Milestone>
    >()
  })

  it('MilestoneQuery has state and CurrentMilestoneOptions has timeZone, both optional', () => {
    expectTypeOf<keyof MilestoneQuery>().toEqualTypeOf<'state'>()
    expectTypeOf<MilestoneQuery['state']>().toEqualTypeOf<IssueListState | undefined>()
    expectTypeOf<keyof CurrentMilestoneOptions>().toEqualTypeOf<'timeZone'>()
    expectTypeOf<CurrentMilestoneOptions['timeZone']>().toEqualTypeOf<string | undefined>()
    const query: MilestoneQuery = {}
    const options: CurrentMilestoneOptions = {}
    expect([query, options]).toEqual([{}, {}])
  })

  it('MilestoneContext has the repo and the request options', () => {
    expectTypeOf<keyof MilestoneContext>().toEqualTypeOf<'repo' | 'options'>()
    expectTypeOf<MilestoneContext['repo']>().toEqualTypeOf<RepoRef>()
    expectTypeOf<RequestOptions>().toExtend<MilestoneContext['options']>()
  })

  it('pickCurrentMilestone takes a Milestone list, ms and a zone, and gives Milestone | null', () => {
    expectTypeOf(pickCurrentMilestone).returns.toEqualTypeOf<Milestone | null>()
    expectTypeOf(pickCurrentMilestone).parameter(1).toEqualTypeOf<number>()
    expectTypeOf(pickCurrentMilestone).parameter(2).toEqualTypeOf<string>()
    expectTypeOf<Milestone[]>().toExtend<Parameters<typeof pickCurrentMilestone>[0]>()
  })

  it('FakeGitHub is a GitHubClient with seedMilestone', () => {
    expectTypeOf<FakeGitHub>().toExtend<GitHubClient>()
    expectTypeOf<FakeGitHub['seedMilestone']>().returns.toEqualTypeOf<Milestone>()
    const fake = new FakeGitHub()
    const seeded: Milestone = fake.seedMilestone({ title: 'Sprint 1' })
    expect(seeded.number).toBe(1)
  })

  it('the client from createClient has the 3 calls as functions', () => {
    const client = createClient({ repo: 'o/r' })
    for (const call of ['listMilestones', 'currentMilestone', 'closeMilestone'] as const) {
      expect(typeof client[call]).toBe('function')
    }
  })

  it('takes typed calls with await', async () => {
    const t = setup(
      list(rest(3)),
      list(due(3, '2026-12-20T00:00:00Z')),
      json(200, rest(3, { state: 'closed' })),
    )
    const listed: Milestone[] = await t.client.listMilestones({ state: 'all' })
    const current: Milestone | null = await t.client.currentMilestone({ timeZone: 'UTC' })
    const closed: Milestone = await t.client.closeMilestone(current?.number ?? 1)
    expect([listed.length, current?.number, closed.state]).toEqual([1, 3, 'closed'])
  })
})
