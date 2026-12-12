// Acceptance tests for HL-318 items 2, 3 and 4: the --record flag, scrubAnswers, and the --issue
// and --pull flags of the smoke script. The cases come from .hydraloop/specs/HL-318/spec.md.
//
// No test calls GitHub, the network or a real gh, and no test writes to disk. The record tests use
// the real client with a fake fetch that serves a small REST scene, a fake sleep, a fixed now and a
// made-up token, and a fake writeFile that logs its calls. The global fetch is stubbed with a spy
// that rejects, and getToken is wrapped in a spy, so a fall back to a default shows. The pick tests
// use the FakeGitHub.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import type { Env } from '../../src/core/env.js'
import { createClient } from '../../src/core/github/client.js'
import type { GitHubClient } from '../../src/core/github/client.js'
import type { Fetch, Sleep } from '../../src/core/github/request.js'
import {
  FIXTURE_DIR,
  FIXTURE_FILES,
  main,
  runSmoke,
  scrubAnswers,
  SMOKE_USAGE,
} from '../../scripts/smoke-github.js'
import type { SmokeDeps } from '../../scripts/smoke-github.js'
import { FakeGitHub } from '../support/fake-github.js'

const { getTokenSpy } = vi.hoisted(() => ({ getTokenSpy: vi.fn() }))

vi.mock('../../src/core/github/token.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/core/github/token.js')>()
  getTokenSpy.mockImplementation(() => Promise.resolve('test-token-env-1'))
  return { ...real, getToken: getTokenSpy }
})

const USAGE =
  'usage: npm run smoke:github -- --repo <owner/name> [--issue <n>] [--pull <n>] [--record]'
const REPO = 'test-owner/test-repo'
const API = 'https://api.github.com'
const BASE = `/repos/${REPO}`
const NOW = 1_800_000_000_000
const TOKEN = 'test-token-1'
const SHA = 'abcdef0123456789abcdef0123456789abcdef01'
const SHA_BASE = '0123456789abcdef0123456789abcdef01234567'
const SHA4 = '4444444444444444444444444444444444444444'
const SHA5 = '5555555555555555555555555555555555555555'

const NAMES = [
  'issue.json',
  'pull.json',
  'comments.json',
  'check-runs.json',
  'status.json',
  'blocked-by.json',
] as const

let globalFetch: Mock<Fetch>

beforeEach(() => {
  globalFetch = vi.fn<Fetch>(() => Promise.reject(new Error('the global fetch must not be used')))
  vi.stubGlobal('fetch', globalFetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

/** One line as io gave it, with one trailing LF taken off. */
function line(text: string): string {
  return text.endsWith('\n') ? text.slice(0, -1) : text
}

// ---------------------------------------------------------------------------------------------
// The REST scene for the record tests.
// ---------------------------------------------------------------------------------------------

/** The names a scene answer holds. Raw answers use the real ones, scrubbed answers the fakes. */
interface Names {
  readonly owner: string
  readonly alice: string
  readonly bob: string
  readonly full: string
  readonly name: string
  readonly email: string
}

const RAW: Names = {
  owner: 'test-owner',
  alice: 'alice',
  bob: 'bob',
  full: 'test-owner/test-repo',
  name: 'test-repo',
  email: 'dev.person@corp.example',
}

/** The same scene as scrubAnswers should give it, for the six answers in FIXTURE_FILES order. */
const SCRUBBED: Names = {
  owner: 'fake-owner',
  // alice is the first login seen (issue.json user), bob the second (comments.json).
  alice: 'fake-user-1',
  bob: 'fake-user-2',
  full: 'fake-owner/fake-repo',
  name: 'fake-repo',
  email: 'user@example.com',
}

function issueAnswer(n: Names, number: number, title = `task ${number}`): Record<string, unknown> {
  return {
    url: `${API}/repos/${n.full}/issues/${number}`,
    repository_url: `${API}/repos/${n.full}`,
    id: 1000 + number,
    number,
    title,
    user: { login: number === 7 || number === 99 ? n.alice : n.owner, id: 11, type: 'User' },
    labels: [{ id: 1, name: 'task', color: 'ededed' }],
    state: 'open',
    milestone: { number: 2, title: 'Sprint 2', creator: { login: n.owner, id: 10 } },
    comments: 2,
    body: `Needs: none. cc @${n.bob}`,
    issue_dependencies_summary: { blocked_by: 1, total_blocked_by: 1, blocking: 0 },
  }
}

function pullAnswer(n: Names): Record<string, unknown> {
  return {
    html_url: `https://github.com/${n.full}/pull/5`,
    number: 5,
    title: 'HL-7 task',
    state: 'open',
    draft: false,
    merged_at: null,
    user: { login: n.owner, id: 10 },
    head: { ref: 'hl/7-task', sha: SHA, repo: { full_name: n.full, name: n.name } },
    base: { ref: 'main', sha: SHA_BASE, repo: { full_name: n.full, name: n.name } },
    labels: [],
    mergeable: true,
    mergeable_state: 'clean',
  }
}

function commentAnswer(n: Names, id: number, login: string): Record<string, unknown> {
  return {
    id,
    html_url: `https://github.com/${n.full}/issues/7#issuecomment-${id}`,
    user: { login, id: 12 },
    body: `Looks good. Mail ${n.email} or git@github.com.`,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
  }
}

// The app owner login is github, as in a real answer: it is kept, and its URLs stay.
function runsAnswer(n: Names): Record<string, unknown> {
  return {
    total_count: 1,
    check_runs: [
      {
        id: 1,
        name: 'test',
        head_sha: SHA,
        url: `${API}/repos/${n.full}/check-runs/1`,
        status: 'completed',
        conclusion: 'success',
        app: {
          slug: 'github-actions',
          owner: { login: 'github', html_url: 'https://github.com/github' },
        },
      },
    ],
  }
}

function statusAnswer(n: Names): Record<string, unknown> {
  return {
    state: 'pending',
    sha: SHA,
    total_count: 0,
    statuses: [],
    repository: { full_name: n.full, name: n.name, owner: { login: n.owner } },
  }
}

/** The six answers the scene should record, in FIXTURE_FILES order. */
function sixAnswers(n: Names): unknown[] {
  return [
    issueAnswer(n, 7),
    pullAnswer(n),
    [commentAnswer(n, 501, n.bob)],
    runsAnswer(n),
    statusAnswer(n),
    [issueAnswer(n, 3)],
  ]
}

/** The text one fixture file should hold. */
function fileText(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}

/** The writeFile calls the scene should give, in order. */
function sixWrites(answers: unknown[] = sixAnswers(SCRUBBED)): [string, string][] {
  return NAMES.map((name, i) => [`test/fixtures/github/${name}`, fileText(answers[i])])
}

/** One answer of the server: a builder of a fresh Response, or an error to reject with. */
type Answer = (() => Response) | Error

function json(status: number, body: unknown, headers: Record<string, string> = {}): Answer {
  return () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
    })
}

function text(status: number, body: string): Answer {
  return () => new Response(body, { status, headers: { 'content-type': 'text/plain' } })
}

/** Routes keyed by `METHOD path` (no query). Each call takes the next answer; the last repeats. */
type Routes = Record<string, Answer[]>

function sceneRoutes(): Routes {
  return {
    'GET /user': [json(200, { login: 'smoke-bot', id: 9 })],
    [`GET ${BASE}/labels`]: [json(200, [])],
    [`GET ${BASE}/issues`]: [json(200, [issueAnswer(RAW, 7)])],
    [`GET ${BASE}/issues/7`]: [json(200, issueAnswer(RAW, 7))],
    // Two pages: only page 1 is kept.
    [`GET ${BASE}/issues/7/comments`]: [
      json(200, [commentAnswer(RAW, 501, RAW.bob)], {
        link: `<${API}${BASE}/issues/7/comments?per_page=100&page=2>; rel="next"`,
      }),
      json(200, [commentAnswer(RAW, 502, 'carol')]),
    ],
    // listBlockedBy then freshBlockers: only the first answer is kept.
    [`GET ${BASE}/issues/7/dependencies/blocked_by`]: [
      json(200, [issueAnswer(RAW, 3)]),
      json(200, [issueAnswer(RAW, 3, 'second answer')]),
    ],
    [`GET ${BASE}/pulls`]: [json(200, [pullAnswer(RAW)])],
    [`GET ${BASE}/pulls/5`]: [json(200, pullAnswer(RAW))],
    [`GET ${BASE}/commits/${SHA}/check-runs`]: [json(200, runsAnswer(RAW))],
    [`GET ${BASE}/commits/${SHA}/status`]: [json(200, statusAnswer(RAW))],
    [`GET ${BASE}/milestones`]: [json(200, [])],
    [`PATCH ${BASE}/issues/7`]: [json(200, issueAnswer(RAW, 7, 'patched'))],
    [`GET ${BASE}/issues/99`]: [json(200, issueAnswer(RAW, 99))],
  }
}

/** The lines the scene prints before the record lines. */
const SCENE_LINES = [
  'ok   whoAmI: smoke-bot',
  'ok   listRepoLabels: 0 labels',
  'ok   listIssues: 1 open issues',
  'ok   getIssue: #7',
  'ok   listComments: 2 comments on #7',
  'ok   listBlockedBy: 1 blockers of #7',
  'ok   freshBlockers: 1 open blockers of #7',
  'ok   listPullRequests: 1 pull requests',
  'ok   getPullRequest: #5',
  'ok   getCiState: success for abcdef0',
  'ok   listMilestones: 0 open milestones',
  'ok   currentMilestone: none',
  '12 ok, 0 failed, 0 skipped',
]

const RECORDED = NAMES.map((name) => `recorded test/fixtures/github/${name}`)

interface Server {
  readonly fetch: Mock<Fetch>
  /** Every Response the server gave, in order. */
  readonly given: Response[]
}

/** A fake fetch that serves routes. A request with no route gets a 404. */
function server(routes: Routes): Server {
  const next = new Map<string, number>()
  const given: Response[] = []
  const fetch = vi.fn<Fetch>((url, init) => {
    const key = `${init.method ?? 'GET'} ${new URL(url).pathname}`
    const answers = routes[key]
    if (answers === undefined) {
      const res = new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 })
      given.push(res)
      return Promise.resolve(res)
    }
    const i = next.get(key) ?? 0
    next.set(key, i + 1)
    const answer = answers[Math.min(i, answers.length - 1)]
    if (answer instanceof Error) return Promise.reject(answer)
    const res = answer()
    given.push(res)
    return Promise.resolve(res)
  })
  return { fetch, given }
}

interface Recording {
  readonly out: string[]
  readonly err: string[]
  /** out lines and writes in the order they came, tagged out or write. */
  readonly both: string[]
  /** The arguments of each makeClient call. */
  readonly made: unknown[][]
  /** The [file, text] of each writeFile call. */
  readonly writes: [string, string][]
  readonly server: Server
  readonly deps: SmokeDeps
}

interface RecordOptions {
  readonly routes?: Routes
  /** Changes the client makeClient gives; gets the client and the fetch makeClient got. */
  readonly wrap?: (client: GitHubClient, fetch: Fetch | undefined) => GitHubClient
  /** Makes writeFile throw for this file. */
  readonly failWrite?: (file: string) => Error | undefined
  readonly env?: Env
}

/**
 * Deps for the record tests. makeClient builds the real client with the fetch it gets (the
 * recorder), or with the server's fetch when it gets none. deps.fetch is the server's fetch.
 */
function recording(options: RecordOptions = {}): Recording {
  const srv = server(options.routes ?? sceneRoutes())
  const out: string[] = []
  const err: string[] = []
  const both: string[] = []
  const made: unknown[][] = []
  const writes: [string, string][] = []
  const sleep = vi.fn<Sleep>(() => Promise.resolve())
  const deps: SmokeDeps = {
    io: {
      out(text: string) {
        out.push(line(text))
        both.push(`out ${line(text)}`)
      },
      err(text: string) {
        err.push(line(text))
      },
    },
    env: options.env ?? {},
    fetch: srv.fetch,
    writeFile(file: string, body: string) {
      both.push(`write ${file}`)
      writes.push([file, body])
      const fail = options.failWrite?.(file)
      if (fail !== undefined) throw fail
    },
    makeClient(...args: unknown[]) {
      made.push(args)
      const repo = args[0] as string
      const given = args[1] as Fetch | undefined
      const client = createClient(
        { repo },
        {
          fetch: given ?? srv.fetch,
          sleep,
          now: () => NOW,
          token: () => Promise.resolve(TOKEN),
        },
      )
      return options.wrap === undefined ? client : options.wrap(client, given)
    },
  }
  return { out, err, both, made, writes, server: srv, deps }
}

/** Replaces one method of an object with fn, on this object only. */
function override<K extends keyof GitHubClient>(
  client: GitHubClient,
  name: K,
  fn: GitHubClient[K],
): void {
  Object.defineProperty(client, name, { value: fn, configurable: true, writable: true })
}

/** Wraps getIssue so it first runs before(fetch), then the real call. */
function beforeGetIssue(
  before: (fetch: Fetch) => Promise<void>,
): (client: GitHubClient, fetch: Fetch | undefined) => GitHubClient {
  return (client, fetch) => {
    const real = client.getIssue.bind(client)
    override(client, 'getIssue', async (n: number) => {
      if (fetch === undefined) throw new Error('makeClient got no fetch')
      await before(fetch)
      return real(n)
    })
    return client
  }
}

const GET: RequestInit = { method: 'GET', headers: { accept: 'application/vnd.github+json' } }

describe('HL-318 item 2: the fixture names', () => {
  it('FIXTURE_DIR is test/fixtures/github', () => {
    expect(FIXTURE_DIR).toBe('test/fixtures/github')
  })

  it('FIXTURE_FILES holds the six names in order and is frozen', () => {
    expect([...FIXTURE_FILES]).toEqual([...NAMES])
    expect(Object.isFrozen(FIXTURE_FILES)).toBe(true)
  })

  it('SMOKE_USAGE names the new flags', () => {
    expect(SMOKE_USAGE).toBe(USAGE)
  })
})

describe('HL-318 item 2: --record', () => {
  it('writes the six scrubbed files in order after the count line, and exits 0', async () => {
    const run = recording()
    const code = await main(['--repo', REPO, '--record'], run.deps)
    expect(code).toBe(0)
    expect(run.err).toEqual([])
    expect(run.out).toEqual([...SCENE_LINES, ...RECORDED])
    expect(run.writes).toEqual(sixWrites())
  })

  it('each write comes after the count line, and its recorded line after the write', async () => {
    const run = recording()
    await main(['--repo', REPO, '--record'], run.deps)
    const count = run.both.indexOf('out 12 ok, 0 failed, 0 skipped')
    expect(count).toBeGreaterThanOrEqual(0)
    let last = count
    for (const name of NAMES) {
      const write = run.both.indexOf(`write test/fixtures/github/${name}`)
      const recorded = run.both.indexOf(`out recorded test/fixtures/github/${name}`)
      expect(write).toBeGreaterThan(last)
      expect(recorded).toBeGreaterThan(write)
      last = write
    }
  })

  it('the files hold no real login, repo name or email', async () => {
    const run = recording()
    await main(['--repo', REPO, '--record'], run.deps)
    const all = run.writes.map(([, body]) => body).join('\n')
    for (const word of ['test-owner', 'test-repo', 'alice', 'bob', 'dev.person', 'corp.example']) {
      expect(all.toLowerCase()).not.toContain(word)
    }
    expect(all).toContain('user@example.com')
    expect(all).toContain('git@github.com')
  })

  it('makeClient gets the repo and a recorder that is not deps.fetch, and every call goes through deps.fetch', async () => {
    const run = recording()
    await main(['--repo', REPO, '--record'], run.deps)
    expect(run.made).toHaveLength(1)
    expect(run.made[0]).toHaveLength(2)
    expect(run.made[0]?.[0]).toBe(REPO)
    expect(typeof run.made[0]?.[1]).toBe('function')
    // 12 calls; comments read two pages and getCiState reads two lists, so 14 requests.
    expect(run.server.fetch).toHaveBeenCalledTimes(14)
    expect(globalFetch).not.toHaveBeenCalled()
  })

  it('keeps only page 1 of a list and the first answer of a path', async () => {
    const run = recording()
    await main(['--repo', REPO, '--record'], run.deps)
    const comments = JSON.parse(run.writes[2]?.[1] ?? 'null') as { id: number }[]
    expect(comments.map((c) => c.id)).toEqual([501])
    const blockers = JSON.parse(run.writes[5]?.[1] ?? 'null') as { title: string }[]
    expect(blockers.map((b) => b.title)).toEqual(['task 3'])
  })

  it('keeps only a 200: a 500 before the 200 is not kept', async () => {
    const routes = sceneRoutes()
    routes[`GET ${BASE}/issues/7`] = [
      json(500, { message: 'boom', test_owner: RAW.owner }),
      json(200, issueAnswer(RAW, 7)),
    ]
    const run = recording({ routes })
    expect(await main(['--repo', REPO, '--record'], run.deps)).toBe(0)
    expect(run.writes).toEqual(sixWrites())
  })

  it('keeps only a GET: a PATCH answer with status 200 on the same path is not kept', async () => {
    const run = recording({
      wrap: beforeGetIssue(async (fetch) => {
        const res = await fetch(`${API}${BASE}/issues/7`, { method: 'PATCH', body: '{}' })
        expect(res.status).toBe(200)
      }),
    })
    expect(await main(['--repo', REPO, '--record'], run.deps)).toBe(0)
    expect(run.writes[0]).toEqual(sixWrites()[0])
  })

  it('a body that is not JSON is not kept, and the caller still reads it', async () => {
    const routes = sceneRoutes()
    routes[`GET ${BASE}/issues/7`] = [text(200, 'not json'), json(200, issueAnswer(RAW, 7))]
    let seen = ''
    const run = recording({
      routes,
      wrap: beforeGetIssue(async (fetch) => {
        const res = await fetch(`${API}${BASE}/issues/7`, GET)
        seen = await res.text()
      }),
    })
    expect(await main(['--repo', REPO, '--record'], run.deps)).toBe(0)
    expect(seen).toBe('not json')
    expect(run.writes[0]).toEqual(sixWrites()[0])
  })

  it('gives back the answer the wrapped fetch gave', async () => {
    let same = false
    const holder: { run?: Recording } = {}
    const run = recording({
      wrap: beforeGetIssue(async (fetch) => {
        const res = await fetch(`${API}${BASE}/issues/99`, GET)
        same = res === holder.run?.server.given.at(-1)
      }),
    })
    holder.run = run
    await main(['--repo', REPO, '--record'], run.deps)
    expect(same).toBe(true)
  })

  it('the first kept path that matches wins', async () => {
    const run = recording({
      wrap: beforeGetIssue(async (fetch) => {
        await fetch(`${API}${BASE}/issues/99`, GET)
      }),
    })
    expect(await main(['--repo', REPO, '--record'], run.deps)).toBe(0)
    const want = sixAnswers(SCRUBBED)
    want[0] = issueAnswer(SCRUBBED, 99)
    expect(run.writes[0]).toEqual(sixWrites(want)[0])
  })

  it('a missing answer prints the fail line, writes the others, and exits 1', async () => {
    const run = recording({
      wrap: (client) => {
        override(client, 'listComments', () => Promise.resolve([]))
        return client
      },
    })
    const code = await main(['--repo', REPO, '--record'], run.deps)
    expect(code).toBe(1)
    const lines = [...SCENE_LINES]
    lines[4] = 'ok   listComments: 0 comments on #7'
    expect(run.out).toEqual([
      ...lines,
      RECORDED[0],
      RECORDED[1],
      'fail record comments.json: no answer',
      RECORDED[3],
      RECORDED[4],
      RECORDED[5],
    ])
    // bob is a login only in the comments answer, so with it missing he stays bob.
    const want = sixWrites(sixAnswers({ ...SCRUBBED, bob: 'bob' }))
    expect(run.writes).toEqual([want[0], want[1], want[3], want[4], want[5]])
  })

  it('a writeFile that throws prints the fail line on one line, the others are written, exit 1', async () => {
    const run = recording({
      failWrite: (file) =>
        file === 'test/fixtures/github/pull.json' ? new Error('disk\nfull') : undefined,
    })
    const code = await main(['--repo', REPO, '--record'], run.deps)
    expect(code).toBe(1)
    expect(run.out).toEqual([
      ...SCENE_LINES,
      RECORDED[0],
      'fail record pull.json: disk full',
      RECORDED[2],
      RECORDED[3],
      RECORDED[4],
      RECORDED[5],
    ])
    expect(run.writes).toEqual(sixWrites())
  })

  it('a failed call gives exit 1 even when every file is written', async () => {
    const routes = sceneRoutes()
    routes[`GET ${BASE}/milestones`] = [json(404, { message: 'Not Found' })]
    const run = recording({ routes })
    const code = await main(['--repo', REPO, '--record'], run.deps)
    expect(code).toBe(1)
    expect(run.writes).toEqual(sixWrites())
    expect(run.out.slice(-6)).toEqual(RECORDED)
  })

  it('without --record, makeClient gets one argument and writeFile is never called', async () => {
    const run = recording()
    const code = await main(['--repo', REPO], run.deps)
    expect(code).toBe(0)
    expect(run.made).toEqual([[REPO]])
    expect(run.writes).toEqual([])
    expect(run.out).toEqual(SCENE_LINES)
  })

  it('--record takes no value', async () => {
    for (const argv of [
      ['--repo', REPO, '--record=yes'],
      ['--repo', REPO, '--record', 'yes'],
    ]) {
      const run = recording()
      expect(await main(argv, run.deps)).toBe(2)
      expect(run.made).toEqual([])
      expect(run.writes).toEqual([])
      expect(run.err).toHaveLength(2)
      expect(run.err[1]).toBe(USAGE)
    }
  })
})

// ---------------------------------------------------------------------------------------------
// scrubAnswers
// ---------------------------------------------------------------------------------------------

/** Freezes a value and everything in it. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key])
    Object.freeze(value)
  }
  return value
}

describe('HL-318 item 3: scrubAnswers', () => {
  it('gives the owner fake-owner and the others fake-user-<k> in first-seen order', () => {
    const got = scrubAnswers(
      [
        { user: { login: 'alice' } },
        [{ login: 'test-owner' }, { login: 'bob' }],
        { login: 'carol' },
      ],
      REPO,
    )
    expect(got).toEqual([
      { user: { login: 'fake-user-1' } },
      [{ login: 'fake-owner' }, { login: 'fake-user-2' }],
      { login: 'fake-user-3' },
    ])
  })

  it('walks depth first, array items by index, object keys in own key order', () => {
    const got = scrubAnswers(
      [{ a: { b: [{ login: 'one' }, { login: 'two' }] }, login: 'three', c: { login: 'four' } }],
      REPO,
    )
    expect(got).toEqual([
      {
        a: { b: [{ login: 'fake-user-1' }, { login: 'fake-user-2' }] },
        login: 'fake-user-3',
        c: { login: 'fake-user-4' },
      },
    ])
  })

  it('folds A-Z: one login in any case, and the owner in any case', () => {
    const got = scrubAnswers(
      [{ login: 'Alice' }, { login: 'ALICE' }, { login: 'Test-Owner' }, { login: 'bob' }],
      REPO,
    )
    expect(got).toEqual([
      { login: 'fake-user-1' },
      { login: 'fake-user-1' },
      { login: 'fake-owner' },
      { login: 'fake-user-2' },
    ])
  })

  it('one call keeps one mapping across answers', () => {
    const got = scrubAnswers(
      [{ login: 'bob' }, { body: 'hi bob' }, { login: 'alice' }, { body: 'alice and bob' }],
      REPO,
    )
    expect(got).toEqual([
      { login: 'fake-user-1' },
      { body: 'hi fake-user-1' },
      { login: 'fake-user-2' },
      { body: 'fake-user-2 and fake-user-1' },
    ])
  })

  it('only a string under a key named login is a login', () => {
    const got = scrubAnswers(
      [{ author: 'dave', Login: 'erin', login: 42, user: { login: null }, logins: ['frank'] }],
      REPO,
    )
    expect(got).toEqual([
      { author: 'dave', Login: 'erin', login: 42, user: { login: null }, logins: ['frank'] },
    ])
  })

  it('replaces the owner/name pair in any case, inside text too', () => {
    const got = scrubAnswers(
      [
        {
          url: 'https://api.github.com/repos/test-owner/test-repo/issues/7',
          html: 'https://github.com/Test-Owner/TEST-REPO/pull/5',
          full_name: 'TEST-OWNER/test-repo',
        },
      ],
      REPO,
    )
    expect(got).toEqual([
      {
        url: 'https://api.github.com/repos/fake-owner/fake-repo/issues/7',
        html: 'https://github.com/fake-owner/fake-repo/pull/5',
        full_name: 'fake-owner/fake-repo',
      },
    ])
  })

  it('replaces the pair before the logins, so the owner login does not split it', () => {
    const got = scrubAnswers([{ login: 'test-owner' }, { url: 'x/test-owner/test-repo/y' }], REPO)
    expect(got).toEqual([{ login: 'fake-owner' }, { url: 'x/fake-owner/fake-repo/y' }])
  })

  it('replaces a whole-value repo name in any case, but not the name inside text', () => {
    const got = scrubAnswers(
      [{ name: 'test-repo', other: 'TEST-Repo', text: 'the test-repo repo', list: ['test-repo'] }],
      REPO,
    )
    expect(got).toEqual([
      { name: 'fake-repo', other: 'fake-repo', text: 'the test-repo repo', list: ['fake-repo'] },
    ])
  })

  it('a repo name with a dot matches only a dot', () => {
    const got = scrubAnswers(['o/my.repo', 'o/myxrepo', 'my.repo', 'myxrepo'], 'o/my.repo')
    // The owner o is replaced on its own too, as no letter, digit or - is next to it.
    expect(got).toEqual(['fake-owner/fake-repo', 'fake-owner/myxrepo', 'fake-repo', 'myxrepo'])
  })

  it('replaces the owner even when no login key holds it', () => {
    const got = scrubAnswers(
      [
        { html_url: 'https://github.com/Test-Owner', note: 'by test-owner, not test-owners' },
        { login: 'bob' },
      ],
      REPO,
    )
    expect(got).toEqual([
      { html_url: 'https://github.com/fake-owner', note: 'by fake-owner, not test-owners' },
      { login: 'fake-user-1' },
    ])
  })

  it('keeps github and [bot] logins, gives them no number, and keeps GitHub URLs', () => {
    const got = scrubAnswers(
      [
        { app: { owner: { login: 'GitHub' } } },
        { user: { login: 'github-actions[bot]' } },
        { user: { login: 'x[bot]' } },
        { user: { login: 'carol' } },
        {
          url: 'https://api.github.com/repos/test-owner/test-repo/check-runs/1',
          app: 'https://github.com/apps/github-actions',
          remote: 'git@github.com',
          home: 'https://github.com/carol',
          text: 'x[bot] and github-actions[bot] ran for carol',
        },
      ],
      REPO,
    )
    expect(got).toEqual([
      { app: { owner: { login: 'GitHub' } } },
      { user: { login: 'github-actions[bot]' } },
      { user: { login: 'x[bot]' } },
      { user: { login: 'fake-user-1' } },
      {
        url: 'https://api.github.com/repos/fake-owner/fake-repo/check-runs/1',
        app: 'https://github.com/apps/github-actions',
        remote: 'git@github.com',
        home: 'https://github.com/fake-user-1',
        text: 'x[bot] and github-actions[bot] ran for fake-user-1',
      },
    ])
  })

  it('never replaces a fake value again', () => {
    const got = scrubAnswers(
      [{ login: 'zed' }, { login: 'fake-user-1' }, 'zed and fake-user-1', 'test-owner/test-repo'],
      REPO,
    )
    expect(got).toEqual([
      { login: 'fake-user-1' },
      { login: 'fake-user-2' },
      'fake-user-1 and fake-user-2',
      'fake-owner/fake-repo',
    ])
  })

  it('replaces a login only where it is not next to a letter, a digit or -', () => {
    const got = scrubAnswers(
      [
        { login: 'bob' },
        {
          texts: [
            'bob',
            '@bob',
            'BOB.',
            '(Bob)',
            '_bob_',
            'bob/x',
            'bobby',
            'abob',
            'bob2',
            '2bob',
            'bob-x',
            'x-bob',
            'bob bob',
          ],
        },
      ],
      REPO,
    )
    expect(got).toEqual([
      { login: 'fake-user-1' },
      {
        texts: [
          'fake-user-1',
          '@fake-user-1',
          'fake-user-1.',
          '(fake-user-1)',
          '_fake-user-1_',
          'fake-user-1/x',
          'bobby',
          'abob',
          'bob2',
          '2bob',
          'bob-x',
          'x-bob',
          'fake-user-1 fake-user-1',
        ],
      },
    ])
  })

  it('replaces the longest login first', () => {
    const got = scrubAnswers([{ login: 'x.y' }, { login: 'x.y.z' }, 'see x.y.z and x.y'], REPO)
    expect(got).toEqual([
      { login: 'fake-user-1' },
      { login: 'fake-user-2' },
      'see fake-user-2 and fake-user-1',
    ])
  })

  it('treats a login as text, not a pattern', () => {
    const got = scrubAnswers([{ login: 'a.b' }, 'a.b axb a+b'], REPO)
    expect(got).toEqual([{ login: 'fake-user-1' }, 'fake-user-1 axb a+b'])
  })

  it('replaces each email with user@example.com and keeps git@github.com', () => {
    const got = scrubAnswers(
      [
        {
          email: 'dev.person+tag@mail.corp.example',
          text: 'Signed-off-by: Ann <ann_1%x@corp-mail.io>, cc noreply@github.com',
          remote: 'git@github.com:x/y.git',
          mention: '@someone and a@b',
        },
      ],
      REPO,
    )
    expect(got).toEqual([
      {
        email: 'user@example.com',
        text: 'Signed-off-by: Ann <user@example.com>, cc user@example.com',
        remote: 'git@github.com:x/y.git',
        mention: '@someone and a@b',
      },
    ])
  })

  it('an email that holds a login still becomes user@example.com', () => {
    const got = scrubAnswers([{ login: 'alice' }, 'mail alice@corp.example'], REPO)
    expect(got).toEqual([{ login: 'fake-user-1' }, 'mail user@example.com'])
  })

  it('keeps keys, numbers, booleans and null as they are', () => {
    const got = scrubAnswers(
      [
        {
          'test-owner/test-repo': 1,
          alice: true,
          'x@corp.example': null,
          n: 0,
          f: 1.5,
          b: false,
          z: null,
          nested: [1, true, null, { 'test-repo': 2 }],
        },
        { login: 'alice' },
        7,
        true,
        null,
      ],
      REPO,
    )
    expect(got).toEqual([
      {
        'test-owner/test-repo': 1,
        alice: true,
        'x@corp.example': null,
        n: 0,
        f: 1.5,
        b: false,
        z: null,
        nested: [1, true, null, { 'test-repo': 2 }],
      },
      { login: 'fake-user-1' },
      7,
      true,
      null,
    ])
    const keys = Object.keys((got as Record<string, unknown>[])[0] ?? {})
    expect(keys).toEqual([
      'test-owner/test-repo',
      'alice',
      'x@corp.example',
      'n',
      'f',
      'b',
      'z',
      'nested',
    ])
  })

  it('scrubs strings at the top level too, in the same order', () => {
    expect(scrubAnswers(['test-repo', 'test-owner/test-repo', 'a@b.io', 3], REPO)).toEqual([
      'fake-repo',
      'fake-owner/fake-repo',
      'user@example.com',
      3,
    ])
  })

  it('does not change its input and gives new values', () => {
    const input = [
      { user: { login: 'alice' }, body: 'alice@corp.example', labels: [{ name: 'test-repo' }] },
      [{ login: 'test-owner' }],
    ]
    const copy = structuredClone(input)
    deepFreeze(input)
    const got: readonly unknown[] = scrubAnswers(input, REPO)
    expect(input).toEqual(copy)
    expect(got).not.toBe(input)
    expect(got).toHaveLength(2)
    const first = got[0] as { user: unknown; labels: unknown[] }
    expect(first).not.toBe(input[0])
    expect(first.user).not.toBe((input[0] as { user: unknown }).user)
    expect(first.labels).not.toBe((input[0] as { labels: unknown[] }).labels)
    expect(got[1]).not.toBe(input[1])
  })

  it('gives an empty list for an empty list', () => {
    expect(scrubAnswers([], REPO)).toEqual([])
  })
})

// ---------------------------------------------------------------------------------------------
// --issue and --pull
// ---------------------------------------------------------------------------------------------

/**
 * A FakeGitHub scene. Issues #1 and #2 open, #3 closed; #3 has 2 comments and is blocked by #1.
 * #2 is the first of the open list. PR #4 is merged with failing CI on SHA4; PR #5 is open with
 * passing CI on SHA5 and is the first of the list.
 */
function pickFake(): FakeGitHub {
  const fake = new FakeGitHub({ repo: REPO, login: 'smoke-bot' })
  fake.seedIssue({ title: 'HL-1 open' })
  fake.seedIssue({ title: 'HL-2 open' })
  fake.seedIssue({ title: 'HL-3 closed', state: 'closed' })
  fake.seedComment(3, { body: 'one' })
  fake.seedComment(3, { body: 'two' })
  fake.seedBlockedBy(3, 1)
  fake.seedPullRequest({ title: 'HL-0 old', head: 'hl/0-old', merged: true, head_sha: SHA4 })
  fake.seedPullRequest({ title: 'HL-2 open', head: 'hl/2-open', head_sha: SHA5 })
  fake.seedCi(SHA4, { check_runs: [{ name: 'test', status: 'completed', conclusion: 'failure' }] })
  fake.seedCi(SHA5, { check_runs: [{ name: 'test', status: 'completed', conclusion: 'success' }] })
  return fake
}

const DEFAULT_LINES = [
  'ok   whoAmI: smoke-bot',
  'ok   listRepoLabels: 0 labels',
  'ok   listIssues: 2 open issues',
  'ok   getIssue: #2',
  'ok   listComments: 0 comments on #2',
  'ok   listBlockedBy: 0 blockers of #2',
  'ok   freshBlockers: 0 open blockers of #2',
  'ok   listPullRequests: 2 pull requests',
  'ok   getPullRequest: #5',
  'ok   getCiState: success for 5555555',
  'ok   listMilestones: 0 open milestones',
  'ok   currentMilestone: none',
  '12 ok, 0 failed, 0 skipped',
]

const ISSUE_3_LINES = [
  'ok   getIssue: #3',
  'ok   listComments: 2 comments on #3',
  'ok   listBlockedBy: 1 blockers of #3',
  'ok   freshBlockers: 1 open blockers of #3',
]

const PULL_4_LINES = ['ok   getPullRequest: #4', 'ok   getCiState: failure for 4444444']

type CallName =
  | 'listIssues'
  | 'getIssue'
  | 'listComments'
  | 'listBlockedBy'
  | 'freshBlockers'
  | 'listPullRequests'
  | 'getPullRequest'
  | 'getCiState'

/** Logs the arguments of each call of one method, still answering through the fake. */
function spy(fake: FakeGitHub, name: CallName): unknown[][] {
  const seen: unknown[][] = []
  const original = (fake[name] as (...args: unknown[]) => Promise<unknown>).bind(fake)
  override(fake, name, ((...args: unknown[]) => {
    seen.push(args)
    return original(...args)
  }) as never)
  return seen
}

function reject(fake: FakeGitHub, name: CallName, message: string): void {
  override(fake, name, () => Promise.reject(new Error(message)))
}

async function smoke(client: GitHubClient, pick?: { issue?: number; pull?: number }) {
  const lines: string[] = []
  const counts = await runSmoke(client, (t) => lines.push(line(t)), pick)
  return { lines, counts }
}

interface PickRun {
  readonly out: string[]
  readonly err: string[]
  readonly made: unknown[][]
  readonly deps: SmokeDeps
}

function pickHarness(client: GitHubClient): PickRun {
  const out: string[] = []
  const err: string[] = []
  const made: unknown[][] = []
  const deps: SmokeDeps = {
    io: { out: (t: string) => out.push(line(t)), err: (t: string) => err.push(line(t)) },
    env: {},
    makeClient(...args: unknown[]) {
      made.push(args)
      return client
    },
  }
  return { out, err, made, deps }
}

describe('HL-318 item 4: --issue and --pull pick the issue and the PR', () => {
  it('runSmoke with no pick works as today', async () => {
    const { lines, counts } = await smoke(pickFake())
    expect(lines).toEqual(DEFAULT_LINES)
    expect(counts).toEqual({ ok: 12, failed: 0, skipped: 0 })
  })

  it('runSmoke with an empty pick works as today', async () => {
    const { lines } = await smoke(pickFake(), {})
    expect(lines).toEqual(DEFAULT_LINES)
  })

  it('pick.issue: calls 4 to 7 use that number, after listIssues', async () => {
    const fake = pickFake()
    const listed = spy(fake, 'listIssues')
    const calls = (['getIssue', 'listComments', 'listBlockedBy', 'freshBlockers'] as const).map(
      (name) => spy(fake, name),
    )
    const { lines, counts } = await smoke(fake, { issue: 3 })
    expect(lines).toEqual([
      ...DEFAULT_LINES.slice(0, 3),
      ...ISSUE_3_LINES,
      ...DEFAULT_LINES.slice(7),
    ])
    expect(counts).toEqual({ ok: 12, failed: 0, skipped: 0 })
    expect(listed).toHaveLength(1)
    for (const seen of calls) expect(seen).toEqual([[3]])
  })

  it('pick.issue: a failed listIssues does not skip calls 4 to 7', async () => {
    const fake = pickFake()
    reject(fake, 'listIssues', 'down')
    const { lines, counts } = await smoke(fake, { issue: 3 })
    expect(lines.slice(2, 7)).toEqual(['fail listIssues: down', ...ISSUE_3_LINES])
    expect(counts).toEqual({ ok: 11, failed: 1, skipped: 0 })
  })

  it('pick.issue: an empty issue list does not skip calls 4 to 7', async () => {
    const fake = pickFake()
    override(fake, 'listIssues', () => Promise.resolve([]))
    const { lines, counts } = await smoke(fake, { issue: 3 })
    expect(lines.slice(2, 7)).toEqual(['ok   listIssues: 0 open issues', ...ISSUE_3_LINES])
    expect(counts).toEqual({ ok: 12, failed: 0, skipped: 0 })
  })

  it('pick.pull: getPullRequest uses that number and getCiState its head_sha', async () => {
    const fake = pickFake()
    const listed = spy(fake, 'listPullRequests')
    const got = spy(fake, 'getPullRequest')
    const ci = spy(fake, 'getCiState')
    const { lines, counts } = await smoke(fake, { pull: 4 })
    expect(lines).toEqual([
      ...DEFAULT_LINES.slice(0, 8),
      ...PULL_4_LINES,
      ...DEFAULT_LINES.slice(10),
    ])
    expect(counts).toEqual({ ok: 12, failed: 0, skipped: 0 })
    expect(listed).toHaveLength(1)
    expect(got).toEqual([[4]])
    expect(ci).toEqual([[SHA4]])
  })

  it('pick.pull: a failed listPullRequests does not skip calls 9 and 10', async () => {
    const fake = pickFake()
    reject(fake, 'listPullRequests', 'down')
    const { lines, counts } = await smoke(fake, { pull: 4 })
    expect(lines.slice(7, 10)).toEqual(['fail listPullRequests: down', ...PULL_4_LINES])
    expect(counts).toEqual({ ok: 11, failed: 1, skipped: 0 })
  })

  it('pick.pull: an empty PR list does not skip calls 9 and 10', async () => {
    const fake = pickFake()
    override(fake, 'listPullRequests', () => Promise.resolve([]))
    const { lines } = await smoke(fake, { pull: 4 })
    expect(lines.slice(7, 10)).toEqual(['ok   listPullRequests: 0 pull requests', ...PULL_4_LINES])
  })

  it('pick.pull: a failed getPullRequest skips getCiState with needs getPullRequest', async () => {
    const fake = pickFake()
    reject(fake, 'getPullRequest', 'gone')
    const ci = spy(fake, 'getCiState')
    const { lines, counts } = await smoke(fake, { pull: 4 })
    expect(lines.slice(7, 10)).toEqual([
      'ok   listPullRequests: 2 pull requests',
      'fail getPullRequest: gone',
      'skip getCiState: needs getPullRequest',
    ])
    expect(lines[12]).toBe('10 ok, 1 failed, 1 skipped')
    expect(counts).toEqual({ ok: 10, failed: 1, skipped: 1 })
    expect(ci).toEqual([])
  })

  it('pick.issue alone leaves the PR to the list, and pick.pull alone the issue', async () => {
    const issueOnly = await smoke(pickFake(), { issue: 3 })
    expect(issueOnly.lines.slice(8, 10)).toEqual(DEFAULT_LINES.slice(8, 10))
    const pullOnly = await smoke(pickFake(), { pull: 4 })
    expect(pullOnly.lines.slice(3, 7)).toEqual(DEFAULT_LINES.slice(3, 7))
  })

  it('main passes --issue and --pull on', async () => {
    const run = pickHarness(pickFake())
    const code = await main(['--repo', REPO, '--issue', '3', '--pull=4'], run.deps)
    expect(code).toBe(0)
    expect(run.made).toEqual([[REPO]])
    expect(run.err).toEqual([])
    expect(run.out).toEqual([
      ...DEFAULT_LINES.slice(0, 3),
      ...ISSUE_3_LINES,
      DEFAULT_LINES[7],
      ...PULL_4_LINES,
      ...DEFAULT_LINES.slice(10),
    ])
  })

  it('main exits 1 when getPullRequest of --pull fails', async () => {
    const fake = pickFake()
    reject(fake, 'getPullRequest', 'gone')
    const run = pickHarness(fake)
    expect(await main(['--repo', REPO, '--pull', '4'], run.deps)).toBe(1)
    expect(run.out[9]).toBe('skip getCiState: needs getPullRequest')
  })

  it('takes the largest safe integer', async () => {
    const run = pickHarness(pickFake())
    const code = await main(['--repo', REPO, '--issue', String(Number.MAX_SAFE_INTEGER)], run.deps)
    expect(code).not.toBe(2)
    expect(run.made).toEqual([[REPO]])
    expect(run.err).toEqual([])
  })
})

describe('HL-318 item 4: bad --issue and --pull values', () => {
  const bad = [
    '0',
    '-1',
    '01',
    '00',
    '1.5',
    '1.0',
    'abc',
    '',
    ' 1',
    '1 ',
    '+1',
    '1e3',
    '0x10',
    '\uff11',
    '9007199254740992',
    '99999999999999999999',
  ]

  for (const flag of ['issue', 'pull'] as const) {
    for (const value of bad) {
      it(`--${flag}=${JSON.stringify(value)}: the fixed line, the usage line, no client, exit 2`, async () => {
        const fake = pickFake()
        const run = pickHarness(fake)
        const code = await main(['--repo', REPO, `--${flag}=${value}`], run.deps)
        expect(code).toBe(2)
        expect(run.made).toEqual([])
        expect(run.out).toEqual([])
        expect(run.err).toEqual([
          `smoke-github: --${flag} must be a whole number of 1 or more`,
          USAGE,
        ])
        expect(fake.writes).toEqual([])
      })
    }

    it(`--${flag} 0 as two arguments: the same lines`, async () => {
      const run = pickHarness(pickFake())
      expect(await main(['--repo', REPO, `--${flag}`, '0'], run.deps)).toBe(2)
      expect(run.made).toEqual([])
      expect(run.err).toEqual([
        `smoke-github: --${flag} must be a whole number of 1 or more`,
        USAGE,
      ])
    })

    it(`--${flag} with --record: no client, nothing written`, async () => {
      const run = recording()
      expect(await main(['--repo', REPO, '--record', `--${flag}=abc`], run.deps)).toBe(2)
      expect(run.made).toEqual([])
      expect(run.writes).toEqual([])
      expect(run.server.fetch).not.toHaveBeenCalled()
    })
  }

  it('the --repo check runs first: no --repo', async () => {
    const run = pickHarness(pickFake())
    expect(await main(['--issue', '0'], run.deps)).toBe(2)
    expect(run.made).toEqual([])
    expect(run.err).toEqual(['smoke-github: --repo is required', USAGE])
  })

  for (const argv of [
    ['--repo', REPO, '--issue', '0', '--pull', 'x'],
    ['--repo', REPO, '--pull=x', '--issue=0'],
  ]) {
    it(`both bad, ${argv.slice(2).join(' ')}: the --issue line shows`, async () => {
      const run = pickHarness(pickFake())
      expect(await main(argv, run.deps)).toBe(2)
      expect(run.made).toEqual([])
      expect(run.err).toEqual(['smoke-github: --issue must be a whole number of 1 or more', USAGE])
    })
  }

  it('a good --issue and a bad --pull: the --pull line shows', async () => {
    const run = pickHarness(pickFake())
    expect(await main(['--repo', REPO, '--issue', '3', '--pull', '0'], run.deps)).toBe(2)
    expect(run.made).toEqual([])
    expect(run.err).toEqual(['smoke-github: --pull must be a whole number of 1 or more', USAGE])
  })

  it('the --repo check runs first: a blank --repo', async () => {
    const run = pickHarness(pickFake())
    expect(await main(['--repo', ' ', '--pull', 'x'], run.deps)).toBe(2)
    expect(run.made).toEqual([])
    expect(run.err).toEqual(['smoke-github: --repo must not be blank', USAGE])
  })

  it('an unknown flag is still exit 2', async () => {
    const run = pickHarness(pickFake())
    expect(await main(['--repo', REPO, '--issue', '3', '--x'], run.deps)).toBe(2)
    expect(run.made).toEqual([])
    expect(run.err).toHaveLength(2)
    expect(run.err[1]).toBe(USAGE)
  })
})
