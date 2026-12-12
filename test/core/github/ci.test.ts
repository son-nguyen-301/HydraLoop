// Acceptance tests for HL-311 items 1 to 6: getCiState on the real GitHub client, and the pure
// rule ciStateOf. The cases come from .hydraloop/specs/HL-311/spec.md.
//
// No test calls GitHub, the network or a real gh, and no test waits for real time. Each client
// gets a fake fetch that gives a fresh Response per answer, a fake sleep, a fixed now and a
// made-up token. The global fetch is a spy and getToken is wrapped in a spy, so a call that falls
// back to a default shows. The answers are shaped like the real ones read on 2026-12-11.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { HydraError } from '../../../src/core/errors.js'
import { ciStateOf } from '../../../src/core/github/ci.js'
import type { CiCheckRun, CiCommitStatus } from '../../../src/core/github/ci.js'
import { createClient } from '../../../src/core/github/client.js'
import type { GitHubClient } from '../../../src/core/github/client.js'
import { GitHubApiError } from '../../../src/core/github/request.js'
import type { Fetch, Sleep } from '../../../src/core/github/request.js'
import type { CheckState } from '../../../src/core/github/types.js'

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
/** A made-up sha: 40 lower-case hex digits. */
const SHA = '0123456789abcdef0123456789abcdef01234567'
/** The check runs path of SHA in o/r, with no query. */
const CR = `/repos/o/r/commits/${SHA}/check-runs`
/** The status path of SHA in o/r, with no query. */
const ST = `/repos/o/r/commits/${SHA}/status`

/** The path and query of check runs page p. */
function crPage(p: number): string {
  return `${CR}?filter=latest&per_page=100&page=${p}`
}

/** The path and query of status page p. */
function stPage(p: number): string {
  return `${ST}?per_page=100&page=${p}`
}

const SHA_MESSAGE = 'getCiState: sha must be 40 lower-case hex digits'
const RUNS_MISFIT = `GitHub sent check runs HydraLoop cannot read for GET ${CR}.`
const STATUS_MISFIT = `GitHub sent a commit status HydraLoop cannot read for GET ${ST}.`
const RUNS_CAP = `GitHub sent more than 1000 check runs for GET ${CR}.`
const STATUS_CAP = `GitHub sent more than 1000 commit statuses for GET ${ST}.`

/** A check run as GitHub sends it, with many keys the client leaves out. */
function checkRun(
  name: string,
  status: string,
  conclusion: string | null,
  id = 5001,
): Record<string, unknown> {
  return {
    id,
    name,
    node_id: `CR_test_node_${id}`,
    head_sha: SHA,
    external_id: '',
    url: `https://api.github.com/repos/o/r/check-runs/${id}`,
    html_url: `https://github.com/o/r/actions/runs/1/job/${id}`,
    details_url: `https://github.com/o/r/actions/runs/1/job/${id}`,
    status,
    conclusion,
    started_at: '2026-12-11T10:00:00Z',
    completed_at: status === 'completed' ? '2026-12-11T10:02:00Z' : null,
    output: { title: null, summary: null, text: null, annotations_count: 0 },
    check_suite: { id: 7001 },
    app: { id: 15368, slug: 'github-actions', name: 'GitHub Actions' },
    pull_requests: [],
  }
}

/** A commit status as GitHub sends it, with many keys the client leaves out. */
function commitStatus(context: string, state: string, id = 6001): Record<string, unknown> {
  return {
    url: `https://api.github.com/repos/o/r/statuses/${SHA}`,
    avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4',
    id,
    node_id: `SC_test_node_${id}`,
    state,
    description: 'Made up for a test',
    target_url: 'https://ci.example.test/build/1',
    context,
    created_at: '2026-12-11T10:00:00Z',
    updated_at: '2026-12-11T10:01:00Z',
    creator: { login: 'test-bot', id: 1, type: 'Bot' },
  }
}

/** A check runs page body. total_count defaults to the item count. */
function runsBody(runs: readonly unknown[], total = runs.length): Record<string, unknown> {
  return { total_count: total, check_runs: runs }
}

/**
 * A status page body, as GitHub sends it. The top-level state is pending, as GitHub sends it for
 * a commit with no statuses, so a test shows the call does not read it.
 */
function statusBody(
  statuses: readonly unknown[],
  total = statuses.length,
  state = 'pending',
): Record<string, unknown> {
  return {
    state,
    statuses,
    sha: SHA,
    total_count: total,
    repository: { id: 900, name: 'r', full_name: 'o/r', private: false },
    commit_url: `https://api.github.com/repos/o/r/commits/${SHA}`,
    url: `https://api.github.com/repos/o/r/commits/${SHA}/status`,
  }
}

/** n passing check runs named `<prefix> <i>`. */
function passingRuns(n: number, prefix: string): Record<string, unknown>[] {
  return Array.from({ length: n }, (_, i) =>
    checkRun(`${prefix} ${i}`, 'completed', 'success', 10_000 + i),
  )
}

/** n passing statuses named `<prefix> <i>`. */
function passingStatuses(n: number, prefix: string): Record<string, unknown>[] {
  return Array.from({ length: n }, (_, i) => commitStatus(`${prefix} ${i}`, 'success', 20_000 + i))
}

// One answer of the fake fetch: a function that builds a fresh Response (a body reads only
// once), or an error to reject with.
type Answer = (() => Response) | Error

/** A JSON answer. */
function json(status: number, body: unknown): Answer {
  return () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    })
}

/** A JSON answer whose body is this text as it is. */
function raw(status: number, text: string): Answer {
  return () =>
    new Response(text, {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    })
}

/** An answer with no body. */
function empty(status: number): Answer {
  return () => new Response(null, { status })
}

/** A 200 check runs page. */
function runs(list: readonly unknown[], total = list.length): Answer {
  return json(200, runsBody(list, total))
}

/** A 200 status page. */
function statuses(list: readonly unknown[], total = list.length): Answer {
  return json(200, statusBody(list, total))
}

/** The empty check runs page. */
const NO_RUNS = runs([])
/** The empty status page, top-level state pending, as GitHub sends it. */
const NO_STATUSES = statuses([])

/** A fake fetch that gives the answers in order, then rejects. */
function fakeFetch(answers: Answer[]): Mock<Fetch> {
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

interface Setup {
  readonly client: GitHubClient
  readonly fetch: Mock<Fetch>
  readonly sleep: Mock<Sleep>
  readonly token: Mock<() => Promise<string>>
  /** The full URLs sent, in order. */
  urls(): string[]
  /** The methods sent, in order. */
  methods(): (string | undefined)[]
  /** The waits sleep got, in ms. */
  waits(): number[]
}

function setup(...answers: Answer[]): Setup {
  const fetch = fakeFetch(answers)
  const sleep = vi.fn<Sleep>(() => Promise.resolve())
  const token = vi.fn<() => Promise<string>>(() => Promise.resolve(TOKEN))
  return {
    client: createClient({ repo: 'o/r' }, { fetch, sleep, now: () => NOW, token }),
    fetch,
    sleep,
    token,
    urls: () => fetch.mock.calls.map(([url]) => url),
    methods: () => fetch.mock.calls.map(([, init]) => init.method),
    waits: () => sleep.mock.calls.map((call) => call[0]),
  }
}

/** The full URL of a path. */
function url(path: string): string {
  return `${ORIGIN}${path}`
}

/** getCiState as a function that takes anything, past the types. */
function looseGetCiState(client: GitHubClient): (sha: unknown) => unknown {
  const loose = client as unknown as { getCiState: (sha: unknown) => unknown }
  return (sha) => loose.getCiState(sha)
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

interface Place {
  readonly status: number | null
  readonly path: string
}

/** A GitHubApiError, GITHUB_ERROR, exit 21, method GET, with this message, place and tries. */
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
  }).toEqual({ message, status: place.status, method: 'GET', path: place.path, tries })
}

/** An error this call builds: fixed message, the place, tries 0, no marker, no cause. */
function expectBuilt(err: unknown, message: string, place: Place): void {
  expectApiError(err, message, place, 0)
  expect((err as Error).message.toLowerCase()).not.toContain(PROBE)
  expect((err as Error).cause).toBeUndefined()
}

/** The value is this CheckState, frozen, with a frozen failed array. */
function expectState(value: unknown, want: CheckState): void {
  expect(value).toEqual(want)
  expect(Object.keys(value as object).sort()).toEqual(['failed', 'state'])
  expect(Object.isFrozen(value)).toBe(true)
  expect(Array.isArray((value as CheckState).failed)).toBe(true)
  expect(Object.isFrozen((value as CheckState).failed)).toBe(true)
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

describe('item 1: getCiState gives the four states from real-shaped answers', () => {
  it('gives none for no check runs and a status answer of state pending with no statuses', async () => {
    const t = setup(NO_RUNS, NO_STATUSES)
    expectState(await t.client.getCiState(SHA), { state: 'none', failed: [] })
    expect(t.urls()).toEqual([url(crPage(1)), url(stPage(1))])
  })

  it('gives success for two completed green runs, as on the head of PR #470', async () => {
    const t = setup(
      runs([
        checkRun('check (node 20)', 'completed', 'success', 5001),
        checkRun('check (node 22)', 'completed', 'success', 5002),
      ]),
      NO_STATUSES,
    )
    expectState(await t.client.getCiState(SHA), { state: 'success', failed: [] })
  })

  it('gives success for green statuses only, though the top-level state says failure', async () => {
    const t = setup(
      NO_RUNS,
      json(200, statusBody([commitStatus('ci/build', 'success')], 1, 'failure')),
    )
    expectState(await t.client.getCiState(SHA), { state: 'success', failed: [] })
  })

  it('gives pending while a run is in progress and the rest pass', async () => {
    const t = setup(
      runs([
        checkRun('check (node 20)', 'completed', 'success', 5001),
        checkRun('check (node 22)', 'in_progress', null, 5002),
      ]),
      statuses([commitStatus('ci/build', 'success')]),
    )
    expectState(await t.client.getCiState(SHA), { state: 'pending', failed: [] })
  })

  it('gives pending for a pending status and green runs', async () => {
    const t = setup(
      runs([checkRun('check (node 20)', 'completed', 'success')]),
      statuses([commitStatus('ci/deploy', 'pending')]),
    )
    expectState(await t.client.getCiState(SHA), { state: 'pending', failed: [] })
  })

  it('gives failure with the failed run names, then the failed status contexts', async () => {
    const t = setup(
      runs([
        checkRun('check (node 20)', 'completed', 'failure', 5001),
        checkRun('check (node 22)', 'completed', 'success', 5002),
        checkRun('lint', 'completed', 'cancelled', 5003),
        checkRun('e2e', 'queued', null, 5004),
      ]),
      statuses([
        commitStatus('ci/build', 'error', 6001),
        commitStatus('ci/docs', 'success', 6002),
        commitStatus('ci/deploy', 'failure', 6003),
      ]),
    )
    expectState(await t.client.getCiState(SHA), {
      state: 'failure',
      failed: ['check (node 20)', 'lint', 'ci/build', 'ci/deploy'],
    })
  })

  it('reads a run with no conclusion key as null: a completed one fails', async () => {
    const run = checkRun('check (node 20)', 'completed', null)
    delete run.conclusion
    const t = setup(runs([run]), NO_STATUSES)
    expectState(await t.client.getCiState(SHA), { state: 'failure', failed: ['check (node 20)'] })
  })

  it('reads a run with no conclusion key as null: an in-progress one is pending', async () => {
    const run = checkRun('check (node 20)', 'in_progress', null)
    delete run.conclusion
    const t = setup(runs([run]), NO_STATUSES)
    expectState(await t.client.getCiState(SHA), { state: 'pending', failed: [] })
  })

  it('ignores extra keys, even ones that look like a state', async () => {
    const t = setup(
      json(200, {
        ...runsBody([{ ...checkRun('a', 'completed', 'success'), state: 'failure' }]),
        conclusion: 'failure',
        status: 'queued',
      }),
      json(200, {
        ...statusBody([{ ...commitStatus('b', 'success'), conclusion: 'failure' }], 1, 'error'),
        check_runs: [checkRun('c', 'completed', 'failure')],
      }),
    )
    expectState(await t.client.getCiState(SHA), { state: 'success', failed: [] })
  })

  it('sends GETs with the token and gives a new result each call', async () => {
    const t = setup(NO_RUNS, NO_STATUSES, NO_RUNS, NO_STATUSES)
    const a = await t.client.getCiState(SHA)
    const b = await t.client.getCiState(SHA)
    expect(a).toEqual(b)
    expect(t.methods()).toEqual(['GET', 'GET', 'GET', 'GET'])
    for (const [, init] of t.fetch.mock.calls) {
      expect(new Headers(init.headers).get('authorization')).toBe(`Bearer ${TOKEN}`)
    }
  })

  it('names the repo of client.repo as it is in the path', async () => {
    const fetch = fakeFetch([NO_RUNS, NO_STATUSES])
    const client = createClient(
      { repo: 'Test-Org/repo.x' },
      {
        fetch,
        sleep: () => Promise.resolve(),
        now: () => NOW,
        token: () => Promise.resolve(TOKEN),
      },
    )
    await client.getCiState(SHA)
    expect(fetch.mock.calls.map(([u]) => u)).toEqual([
      url(`/repos/Test-Org/repo.x/commits/${SHA}/check-runs?filter=latest&per_page=100&page=1`),
      url(`/repos/Test-Org/repo.x/commits/${SHA}/status?per_page=100&page=1`),
    ])
  })
})

describe('item 2: ciStateOf follows every rule', () => {
  /** A check run as ciStateOf takes it. */
  function run(name: string, status: string, conclusion: string | null): CiCheckRun {
    return { name, status, conclusion }
  }

  /** A commit status as ciStateOf takes it. */
  function st(context: string, state: string): CiCommitStatus {
    return { context, state }
  }

  it('gives none for no runs and no statuses, frozen', () => {
    expectState(ciStateOf([], []), { state: 'none', failed: [] })
  })

  it.each(['success', 'neutral', 'skipped'])('passes a completed run with conclusion %s', (c) => {
    expectState(ciStateOf([run('a', 'completed', c)], []), { state: 'success', failed: [] })
  })

  it.each([
    ['failure', 'failure'],
    ['cancelled', 'cancelled'],
    ['timed_out', 'timed_out'],
    ['action_required', 'action_required'],
    ['stale', 'stale'],
    ['startup_failure', 'startup_failure'],
    ['null', null],
    ['unknown text', 'weird'],
    ['upper case Success', 'Success'],
    ['empty text', ''],
  ])('fails a completed run with conclusion %s', (_name, c) => {
    expectState(ciStateOf([run('a', 'completed', c)], []), { state: 'failure', failed: ['a'] })
  })

  it.each(['queued', 'in_progress', 'waiting', 'requested', 'pending', '', 'Completed', 'done'])(
    'holds a run with status %j pending, even with conclusion success or failure',
    (s) => {
      expectState(ciStateOf([run('a', s, 'success')], []), { state: 'pending', failed: [] })
      expectState(ciStateOf([run('a', s, 'failure')], []), { state: 'pending', failed: [] })
      expectState(ciStateOf([run('a', s, null)], []), { state: 'pending', failed: [] })
    },
  )

  it('passes a status of state success', () => {
    expectState(ciStateOf([], [st('s', 'success')]), { state: 'success', failed: [] })
  })

  it('holds a status of state pending pending', () => {
    expectState(ciStateOf([], [st('s', 'pending')]), { state: 'pending', failed: [] })
  })

  it.each(['failure', 'error', '', 'weird', 'SUCCESS', 'Pending'])(
    'fails a status of state %j',
    (s) => {
      expectState(ciStateOf([], [st('s', s)]), { state: 'failure', failed: ['s'] })
    },
  )

  it('gives success when every run and status passes', () => {
    expectState(
      ciStateOf(
        [run('a', 'completed', 'success'), run('b', 'completed', 'neutral')],
        [st('s', 'success')],
      ),
      { state: 'success', failed: [] },
    )
  })

  it('gives failure over pending, naming only the failed items', () => {
    expectState(
      ciStateOf(
        [run('a', 'in_progress', null), run('b', 'completed', 'timed_out')],
        [st('s', 'pending'), st('t', 'success')],
      ),
      { state: 'failure', failed: ['b'] },
    )
    expectState(ciStateOf([run('a', 'queued', null)], [st('s', 'error')]), {
      state: 'failure',
      failed: ['s'],
    })
  })

  it('gives pending over success', () => {
    expectState(
      ciStateOf([run('a', 'completed', 'success')], [st('s', 'success'), st('t', 'pending')]),
      { state: 'pending', failed: [] },
    )
  })

  it('names failed runs in order, then failed statuses in order', () => {
    expectState(
      ciStateOf(
        [
          run('z', 'completed', 'failure'),
          run('ok', 'completed', 'success'),
          run('a', 'completed', 'cancelled'),
        ],
        [st('y', 'error'), st('fine', 'success'), st('b', 'failure')],
      ),
      { state: 'failure', failed: ['z', 'a', 'y', 'b'] },
    )
  })

  it('names each text once, in its first place, across runs and statuses', () => {
    expectState(
      ciStateOf(
        [
          run('a', 'completed', 'failure'),
          run('b', 'completed', 'failure'),
          run('a', 'completed', 'cancelled'),
        ],
        [st('c', 'error'), st('b', 'failure'), st('c', 'failure'), st('a', 'error')],
      ),
      { state: 'failure', failed: ['a', 'b', 'c'] },
    )
  })

  it('keeps names as given: no trim, no case change', () => {
    expectState(
      ciStateOf(
        [run(' Lint ', 'completed', 'failure'), run('lint', 'completed', 'failure')],
        [st('CI', 'error'), st('ci', 'error')],
      ),
      { state: 'failure', failed: [' Lint ', 'lint', 'CI', 'ci'] },
    )
  })

  it('gives [] for failed unless the state is failure', () => {
    expect(ciStateOf([run('a', 'queued', 'failure')], []).failed).toEqual([])
    expect(ciStateOf([run('a', 'completed', 'success')], []).failed).toEqual([])
    expect(ciStateOf([], []).failed).toEqual([])
  })

  it('does not change or keep its inputs', () => {
    const runList = [run('a', 'completed', 'failure')]
    const statusList = [st('s', 'error')]
    const result = ciStateOf(runList, statusList)
    expect(runList).toEqual([run('a', 'completed', 'failure')])
    expect(statusList).toEqual([st('s', 'error')])
    expect(Object.isFrozen(runList)).toBe(false)
    runList.push(run('b', 'completed', 'failure'))
    expect(result.failed).toEqual(['a', 's'])
  })
})

describe('item 3: URLs, their order, and the page edges', () => {
  it('reads every check run page, then every status page, each from page 1', async () => {
    const t = setup(
      runs(passingRuns(100, 'r'), 150),
      runs(passingRuns(50, 's'), 150),
      statuses(passingStatuses(100, 'u'), 120),
      statuses(passingStatuses(20, 'v'), 120),
    )
    expectState(await t.client.getCiState(SHA), { state: 'success', failed: [] })
    expect(t.urls()).toEqual([url(crPage(1)), url(crPage(2)), url(stPage(1)), url(stPage(2))])
    expect(t.methods()).toEqual(['GET', 'GET', 'GET', 'GET'])
  })

  it('sends the query in the order filter, per_page, page', async () => {
    const t = setup(NO_RUNS, NO_STATUSES)
    await t.client.getCiState(SHA)
    expect(t.urls()[0]).toBe(
      `https://api.github.com/repos/o/r/commits/${SHA}/check-runs?filter=latest&per_page=100&page=1`,
    )
    expect(t.urls()[1]).toBe(
      `https://api.github.com/repos/o/r/commits/${SHA}/status?per_page=100&page=1`,
    )
  })

  it('follows no Link header', async () => {
    const link = `<${url(`${CR}?filter=latest&per_page=100&page=2`)}>; rel="next"`
    const withLink =
      (body: unknown): Answer =>
      () =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'content-type': 'application/json', link },
        })
    const t = setup(withLink(runsBody([checkRun('a', 'completed', 'success')])), NO_STATUSES)
    expectState(await t.client.getCiState(SHA), { state: 'success', failed: [] })
    expect(t.urls()).toEqual([url(crPage(1)), url(stPage(1))])
  })

  interface Kind {
    readonly name: string
    /** Answers sent before this list's first page. */
    readonly before: Answer[]
    /** Answers sent after this list's last page. */
    readonly after: Answer[]
    /** URLs sent before this list's first page. */
    readonly urlsBefore: string[]
    /** URLs sent after this list's last page. */
    readonly urlsAfter: string[]
    page(p: number): string
    /** A page of n passing items with this total_count. */
    full(n: number, total: number, prefix: string): Answer
    /** A page of one failed item named name, with this total_count. */
    failedOne(name: string, total: number): Answer
    readonly path: string
    readonly cap: string
  }

  const KINDS: Kind[] = [
    {
      name: 'check runs',
      before: [],
      after: [NO_STATUSES],
      urlsBefore: [],
      urlsAfter: [url(stPage(1))],
      page: crPage,
      full: (n, total, prefix) => runs(passingRuns(n, prefix), total),
      failedOne: (name, total) => runs([checkRun(name, 'completed', 'failure')], total),
      path: CR,
      cap: RUNS_CAP,
    },
    {
      name: 'commit statuses',
      before: [NO_RUNS],
      after: [],
      urlsBefore: [url(crPage(1))],
      urlsAfter: [],
      page: stPage,
      full: (n, total, prefix) => statuses(passingStatuses(n, prefix), total),
      failedOne: (name, total) => statuses([commitStatus(name, 'failure')], total),
      path: ST,
      cap: STATUS_CAP,
    },
  ]

  /** The URLs of pages 1 to n of a kind, with the URLs around them. */
  function pages(kind: Kind, n: number): string[] {
    const list = Array.from({ length: n }, (_, i) => url(kind.page(i + 1)))
    return [...kind.urlsBefore, ...list, ...kind.urlsAfter]
  }

  describe.each(KINDS)('$name', (kind) => {
    it('stops after page 1 of 100 items with total_count 100', async () => {
      const t = setup(...kind.before, kind.full(100, 100, 'p1'), ...kind.after)
      expectState(await t.client.getCiState(SHA), { state: 'success', failed: [] })
      expect(t.urls()).toEqual(pages(kind, 1))
    })

    it('reads page 2 after 100 items with total_count 101, and counts its items', async () => {
      const t = setup(
        ...kind.before,
        kind.full(100, 101, 'p1'),
        kind.failedOne('late', 101),
        ...kind.after,
      )
      expectState(await t.client.getCiState(SHA), { state: 'failure', failed: ['late'] })
      expect(t.urls()).toEqual(pages(kind, 2))
    })

    it('stops after a short page, even when total_count is larger', async () => {
      const t = setup(...kind.before, kind.full(3, 500, 'p1'), ...kind.after)
      expectState(await t.client.getCiState(SHA), { state: 'success', failed: [] })
      expect(t.urls()).toEqual(pages(kind, 1))
    })

    it('stops after a full page when total_count is less than the items read', async () => {
      const t = setup(...kind.before, kind.full(100, 7, 'p1'), ...kind.after)
      expectState(await t.client.getCiState(SHA), { state: 'success', failed: [] })
      expect(t.urls()).toEqual(pages(kind, 1))
    })

    it('stops after page 2 when 200 items reach total_count 200', async () => {
      const t = setup(
        ...kind.before,
        kind.full(100, 200, 'p1'),
        kind.full(100, 200, 'p2'),
        ...kind.after,
      )
      expectState(await t.client.getCiState(SHA), { state: 'success', failed: [] })
      expect(t.urls()).toEqual(pages(kind, 2))
    })

    it('stops after a page of 0 items with total_count 0', async () => {
      const t = setup(...kind.before, kind.full(0, 0, 'p1'), ...kind.after)
      expectState(await t.client.getCiState(SHA), { state: 'none', failed: [] })
      expect(t.urls()).toEqual(pages(kind, 1))
    })

    it('gives 1000 items from 10 full pages with total_count 1000, and no error', async () => {
      const full = Array.from({ length: 10 }, (_, i) => kind.full(100, 1000, `p${i + 1}`))
      const t = setup(...kind.before, ...full, ...kind.after)
      expectState(await t.client.getCiState(SHA), { state: 'success', failed: [] })
      expect(t.urls()).toEqual(pages(kind, 10))
    })

    it('counts items on the last of 10 pages', async () => {
      const full = Array.from({ length: 9 }, (_, i) => kind.full(100, 901, `p${i + 1}`))
      const t = setup(...kind.before, ...full, kind.failedOne('last', 901), ...kind.after)
      expectState(await t.client.getCiState(SHA), { state: 'failure', failed: ['last'] })
      expect(t.urls()).toEqual(pages(kind, 10))
    })

    it('rejects 10 full pages with total_count 1001 with the cap error, sending no page 11', async () => {
      const full = Array.from({ length: 10 }, (_, i) => kind.full(100, 1001, `p${i + 1}`))
      const t = setup(...kind.before, ...full, ...kind.after)
      const err = await rejectionOf(() => t.client.getCiState(SHA))
      expectBuilt(err, kind.cap, { status: 200, path: kind.path })
      expect(t.urls()).toEqual([
        ...kind.urlsBefore,
        ...Array.from({ length: 10 }, (_, i) => url(kind.page(i + 1))),
      ])
    })

    it('gives the cap error the status of page 10', async () => {
      const full = Array.from({ length: 9 }, (_, i) => kind.full(100, 5000, `p${i + 1}`))
      const page10 =
        kind.name === 'check runs'
          ? json(203, runsBody(passingRuns(100, 'p10'), 5000))
          : json(203, statusBody(passingStatuses(100, 'p10'), 5000))
      const t = setup(...kind.before, ...full, page10, ...kind.after)
      const err = await rejectionOf(() => t.client.getCiState(SHA))
      expectBuilt(err, kind.cap, { status: 203, path: kind.path })
      expect(t.fetch).toHaveBeenCalledTimes(kind.urlsBefore.length + 10)
    })
  })

  it('sends no status call after the check runs cap error', async () => {
    const full = Array.from({ length: 10 }, (_, i) => runs(passingRuns(100, `p${i + 1}`), 2000))
    const t = setup(...full, NO_STATUSES)
    expectBuilt(await rejectionOf(() => t.client.getCiState(SHA)), RUNS_CAP, {
      status: 200,
      path: CR,
    })
    expect(t.urls().some((u) => u.includes('/status'))).toBe(false)
  })
})

describe('item 4: a bad sha rejects with the TypeError, with no token read and no fetch', () => {
  const BAD_SHAS: [string, unknown][] = [
    ['upper case', SHA.toUpperCase()],
    ['one upper-case letter', `${SHA.slice(0, 39)}A`],
    ['39 characters', SHA.slice(0, 39)],
    ['41 characters', `${SHA}0`],
    ['a non-hex letter g', `g${SHA.slice(1)}`],
    ['the probe padded to 40', PROBE.padEnd(40, '0')],
    ['40 hex digits and a line end', `${SHA}\n`],
    ['a space before 40 hex digits', ` ${SHA}`],
    ['empty text', ''],
    ['a number', 12345],
    ['undefined', undefined],
    ['null', null],
    ['a String object', new String(SHA)],
    ['an array', [SHA]],
  ]

  it.each(BAD_SHAS)('rejects %s', async (_name, sha) => {
    const t = setup(NO_RUNS, NO_STATUSES)
    const err = await rejectionOf(() => looseGetCiState(t.client)(sha))
    expect(err).toBeInstanceOf(TypeError)
    expect(err).not.toBeInstanceOf(HydraError)
    expect((err as Error).message).toBe(SHA_MESSAGE)
    expect((err as Error).message.toLowerCase()).not.toContain(PROBE)
    expect(t.token).not.toHaveBeenCalled()
    expect(t.fetch).not.toHaveBeenCalled()
    expect(t.sleep).not.toHaveBeenCalled()
  })

  it('rejects a bad sha on a client with no token option, with no getToken read', async () => {
    const fetch = fakeFetch([NO_RUNS, NO_STATUSES])
    const client = createClient({ repo: 'o/r' }, { fetch, sleep: () => Promise.resolve() })
    const err = await rejectionOf(() => looseGetCiState(client)('A'.repeat(40)))
    expect(err).toBeInstanceOf(TypeError)
    expect((err as Error).message).toBe(SHA_MESSAGE)
    expect(fetch).not.toHaveBeenCalled()
    expect(getTokenSpy).not.toHaveBeenCalled()
  })

  it('takes 40 lower-case hex digits, all 0 to 9 and a to f', async () => {
    const t = setup(NO_RUNS, NO_STATUSES)
    const sha = 'abcdef0123456789abcdef0123456789abcdef01'
    expectState(await t.client.getCiState(sha), { state: 'none', failed: [] })
    expect(t.urls()[0]).toBe(
      url(`/repos/o/r/commits/${sha}/check-runs?filter=latest&per_page=100&page=1`),
    )
  })
})

describe('item 5: misfit answers', () => {
  const runsPlace: Place = { status: 200, path: CR }
  const statusPlace: Place = { status: 200, path: ST }

  /** Check runs page bodies that do not fit, as JSON text. */
  const BAD_RUN_PAGES: [string, string][] = [
    ['null', 'null'],
    ['an array', JSON.stringify([checkRun('a', 'completed', 'success')])],
    ['text', JSON.stringify(PROBE)],
    ['a number', '7'],
    ['true', 'true'],
    ['no total_count', JSON.stringify({ check_runs: [] })],
    ['total_count text', JSON.stringify({ total_count: '1', check_runs: [] })],
    ['total_count the probe', JSON.stringify({ total_count: PROBE, check_runs: [] })],
    ['total_count -1', JSON.stringify({ total_count: -1, check_runs: [] })],
    ['total_count 1.5', JSON.stringify({ total_count: 1.5, check_runs: [] })],
    ['total_count 2**53', JSON.stringify({ total_count: 2 ** 53, check_runs: [] })],
    ['total_count 1e400', '{"total_count":1e400,"check_runs":[]}'],
    ['total_count null', JSON.stringify({ total_count: null, check_runs: [] })],
    ['no check_runs', JSON.stringify({ total_count: 0 })],
    ['check_runs null', JSON.stringify({ total_count: 0, check_runs: null })],
    ['check_runs an object', JSON.stringify({ total_count: 0, check_runs: {} })],
    ['check_runs the probe', JSON.stringify({ total_count: 0, check_runs: PROBE })],
    ['the runs under statuses', JSON.stringify({ total_count: 0, statuses: [] })],
  ]

  /** Check run items that do not fit. */
  const BAD_RUNS: [string, unknown][] = [
    ['null', null],
    ['an array', ['a', 'completed', 'success']],
    ['text', PROBE],
    ['a number', 7],
    ['no name', { status: 'completed', conclusion: 'success' }],
    ['name a number', { ...checkRun('a', 'completed', 'success'), name: 7 }],
    ['name null', { ...checkRun('a', 'completed', 'success'), name: null }],
    ['no status', { name: PROBE, conclusion: 'success' }],
    ['status null', { ...checkRun('a', 'completed', 'success'), status: null }],
    ['status an object', { ...checkRun('a', 'completed', 'success'), status: { s: PROBE } }],
    ['conclusion a number', { ...checkRun('a', 'completed', 'success'), conclusion: 1 }],
    ['conclusion false', { ...checkRun('a', 'completed', 'success'), conclusion: false }],
    ['conclusion an object', { ...checkRun('a', 'completed', 'success'), conclusion: {} }],
    ['conclusion an array', { ...checkRun('a', 'completed', 'success'), conclusion: [PROBE] }],
  ]

  /** Status page bodies that do not fit, as JSON text. */
  const BAD_STATUS_PAGES: [string, string][] = [
    ['null', 'null'],
    ['an array', JSON.stringify([commitStatus('a', 'success')])],
    ['text', JSON.stringify(PROBE)],
    ['a number', '7'],
    ['false', 'false'],
    ['no total_count', JSON.stringify({ state: 'success', statuses: [] })],
    ['total_count text', JSON.stringify({ total_count: '0', statuses: [] })],
    ['total_count the probe', JSON.stringify({ total_count: PROBE, statuses: [] })],
    ['total_count -1', JSON.stringify({ total_count: -1, statuses: [] })],
    ['total_count 0.5', JSON.stringify({ total_count: 0.5, statuses: [] })],
    ['total_count 2**53', JSON.stringify({ total_count: 2 ** 53, statuses: [] })],
    ['total_count null', JSON.stringify({ total_count: null, statuses: [] })],
    ['no statuses', JSON.stringify({ state: 'pending', total_count: 0 })],
    ['statuses null', JSON.stringify({ total_count: 0, statuses: null })],
    ['statuses an object', JSON.stringify({ total_count: 0, statuses: {} })],
    ['statuses the probe', JSON.stringify({ total_count: 0, statuses: PROBE })],
    ['the statuses under check_runs', JSON.stringify({ total_count: 0, check_runs: [] })],
  ]

  /** Status items that do not fit. */
  const BAD_STATUSES: [string, unknown][] = [
    ['null', null],
    ['an array', ['a', 'success']],
    ['text', PROBE],
    ['a number', 7],
    ['no context', { state: 'success' }],
    ['context a number', { ...commitStatus('a', 'success'), context: 7 }],
    ['context null', { ...commitStatus('a', 'success'), context: null }],
    ['no state', { context: PROBE }],
    ['state null', { ...commitStatus('a', 'success'), state: null }],
    ['state a number', { ...commitStatus('a', 'success'), state: 0 }],
    ['state an object', { ...commitStatus('a', 'success'), state: { s: PROBE } }],
  ]

  it.each(BAD_RUN_PAGES)(
    'rejects a check runs page that is %s, and sends no status call',
    async (_name, text) => {
      const t = setup(raw(200, text), NO_STATUSES)
      expectBuilt(await rejectionOf(() => t.client.getCiState(SHA)), RUNS_MISFIT, runsPlace)
      expect(t.urls()).toEqual([url(crPage(1))])
    },
  )

  it.each(BAD_RUNS)('rejects a check run item that is %s', async (_name, item) => {
    const t = setup(runs([checkRun('ok', 'completed', 'success'), item]), NO_STATUSES)
    expectBuilt(await rejectionOf(() => t.client.getCiState(SHA)), RUNS_MISFIT, runsPlace)
    expect(t.urls()).toEqual([url(crPage(1))])
  })

  it.each(BAD_STATUS_PAGES)('rejects a status page that is %s', async (_name, text) => {
    const t = setup(NO_RUNS, raw(200, text))
    expectBuilt(await rejectionOf(() => t.client.getCiState(SHA)), STATUS_MISFIT, statusPlace)
    expect(t.urls()).toEqual([url(crPage(1)), url(stPage(1))])
  })

  it.each(BAD_STATUSES)('rejects a status item that is %s', async (_name, item) => {
    const t = setup(NO_RUNS, statuses([commitStatus('ok', 'success'), item]))
    expectBuilt(await rejectionOf(() => t.client.getCiState(SHA)), STATUS_MISFIT, statusPlace)
  })

  it('rejects an empty 2xx body on check runs with that status', async () => {
    const t = setup(empty(204), NO_STATUSES)
    expectBuilt(await rejectionOf(() => t.client.getCiState(SHA)), RUNS_MISFIT, {
      status: 204,
      path: CR,
    })
  })

  it('rejects an empty 2xx body on statuses with that status', async () => {
    const t = setup(NO_RUNS, empty(204))
    expectBuilt(await rejectionOf(() => t.client.getCiState(SHA)), STATUS_MISFIT, {
      status: 204,
      path: ST,
    })
  })

  it('gives a misfit on page 2 the status of page 2 and the path with no query', async () => {
    const t = setup(
      runs(passingRuns(100, 'p1'), 150),
      json(203, { total_count: 150, check_runs: [{ name: PROBE, status: 7 }] }),
      NO_STATUSES,
    )
    expectBuilt(await rejectionOf(() => t.client.getCiState(SHA)), RUNS_MISFIT, {
      status: 203,
      path: CR,
    })
    expect(t.urls()).toEqual([url(crPage(1)), url(crPage(2))])
  })

  it('gives a status misfit on page 2 the status of page 2', async () => {
    const t = setup(
      NO_RUNS,
      statuses(passingStatuses(100, 'p1'), 101),
      json(206, { total_count: 101, statuses: [{ context: PROBE }] }),
    )
    expectBuilt(await rejectionOf(() => t.client.getCiState(SHA)), STATUS_MISFIT, {
      status: 206,
      path: ST,
    })
  })

  it('reads total_count and check_runs as own keys only', async () => {
    const proto = Object.prototype as Record<string, unknown>
    proto.total_count = 0
    try {
      const t = setup(raw(200, JSON.stringify({ check_runs: [] })), NO_STATUSES)
      const err = await rejectionOf(() => t.client.getCiState(SHA))
      delete proto.total_count
      expectBuilt(err, RUNS_MISFIT, runsPlace)
    } finally {
      delete proto.total_count
    }
  })

  it('reads conclusion as an own key only: an inherited success is no conclusion', async () => {
    const proto = Object.prototype as Record<string, unknown>
    proto.conclusion = 'success'
    try {
      const t = setup(
        raw(200, '{"total_count":1,"check_runs":[{"name":"a","status":"completed"}]}'),
        NO_STATUSES,
      )
      const value = await t.client.getCiState(SHA)
      delete proto.conclusion
      expectState(value, { state: 'failure', failed: ['a'] })
    } finally {
      delete proto.conclusion
    }
  })

  it('reads a status item context and state as own keys only', async () => {
    const proto = Object.prototype as Record<string, unknown>
    proto.state = 'success'
    try {
      const t = setup(NO_RUNS, raw(200, '{"total_count":1,"statuses":[{"context":"a"}]}'))
      const err = await rejectionOf(() => t.client.getCiState(SHA))
      delete proto.state
      expectBuilt(err, STATUS_MISFIT, statusPlace)
    } finally {
      delete proto.state
    }
  })

  it('takes a conclusion of null or missing, and any text for status and conclusion', async () => {
    const noConclusion: Record<string, unknown> = { name: 'b', status: 'completed' }
    const t = setup(
      runs([
        { name: 'a', status: 'completed', conclusion: null },
        noConclusion,
        { name: 'c', status: 'odd', conclusion: 'odd' },
      ]),
      statuses([{ context: 'd', state: 'odd' }]),
    )
    expectState(await t.client.getCiState(SHA), { state: 'failure', failed: ['a', 'b', 'd'] })
  })
})

describe('item 6: errors from request pass through as they are', () => {
  it('rejects a 422 on the check runs as request threw it, and sends no status call', async () => {
    const t = setup(
      json(422, {
        message: `No commit found for SHA: ${SHA}`,
        documentation_url: 'https://docs.github.com/rest/checks/runs',
        status: '422',
      }),
      NO_STATUSES,
    )
    expectApiError(
      await rejectionOf(() => t.client.getCiState(SHA)),
      `GitHub answered 422 to GET ${crPage(1)}: No commit found for SHA: ${SHA}.`,
      { status: 422, path: crPage(1) },
      1,
    )
    expect(t.urls()).toEqual([url(crPage(1))])
  })

  it('rejects a 404 on the check runs as request threw it', async () => {
    const t = setup(json(404, { message: 'Not Found' }), NO_STATUSES)
    expectApiError(
      await rejectionOf(() => t.client.getCiState(SHA)),
      `GitHub answered 404 to GET ${crPage(1)}: Not Found.`,
      { status: 404, path: crPage(1) },
      1,
    )
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('rejects a 404 on the status as request threw it, after the check runs', async () => {
    const t = setup(NO_RUNS, json(404, { message: 'Not Found' }))
    expectApiError(
      await rejectionOf(() => t.client.getCiState(SHA)),
      `GitHub answered 404 to GET ${stPage(1)}: Not Found.`,
      { status: 404, path: stPage(1) },
      1,
    )
    expect(t.urls()).toEqual([url(crPage(1)), url(stPage(1))])
  })

  it('rejects a 422 on check runs page 2 as request threw it, and sends nothing more', async () => {
    const t = setup(
      runs(passingRuns(100, 'p1'), 101),
      json(422, { message: 'Validation Failed' }),
      NO_STATUSES,
    )
    expectApiError(
      await rejectionOf(() => t.client.getCiState(SHA)),
      `GitHub answered 422 to GET ${crPage(2)}: Validation Failed.`,
      { status: 422, path: crPage(2) },
      1,
    )
    expect(t.urls()).toEqual([url(crPage(1)), url(crPage(2))])
  })

  it('rejects a 5xx after request ran out of retries, as request threw it', async () => {
    const t = setup(empty(502), empty(502), empty(502), empty(502), empty(502), NO_STATUSES)
    expectApiError(
      await rejectionOf(() => t.client.getCiState(SHA)),
      `GitHub answered 502 to GET ${crPage(1)}.`,
      { status: 502, path: crPage(1) },
      5,
    )
    expect(t.waits()).toEqual([2000, 4000, 8000, 16000])
    expect(t.fetch).toHaveBeenCalledTimes(5)
  })

  it('reads on after request retried a 502 (GET is retried)', async () => {
    const t = setup(empty(502), runs([checkRun('a', 'completed', 'success')]), NO_STATUSES)
    expectState(await t.client.getCiState(SHA), { state: 'success', failed: [] })
    expect(t.urls()).toEqual([url(crPage(1)), url(crPage(1)), url(stPage(1))])
    expect(t.waits()).toEqual([2000])
  })
})
