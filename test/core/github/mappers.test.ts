// Acceptance tests for HL-318 item 1: the real client maps every recorded GitHub answer in
// test/fixtures/github/ with no missing field. The cases come from .hydraloop/specs/HL-318/spec.md.
//
// The fixtures are real answers, recorded by `npm run smoke:github -- --record`. So no test pins a
// real value: each expected value is read from the fixture itself. A missing fixture file fails its
// test; it is never skipped.
//
// The mappers default a missing field, so "maps with no error" alone does not catch a renamed
// field. Each test also checks every REST field the mapper reads is an own key of the fixture.
//
// No test calls GitHub, the network or a real gh. Each client gets a fake fetch that answers 200
// with the fixture for the one path it expects, a fake sleep, a fixed now and a made-up token.
// getToken is wrapped in a spy, so no test can run the real gh.
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { ciStateOf } from '../../../src/core/github/ci.js'
import { createClient } from '../../../src/core/github/client.js'
import type { GitHubClient } from '../../../src/core/github/client.js'
import type { Fetch, Sleep } from '../../../src/core/github/request.js'
import type { Comment, Issue, PullRequest } from '../../../src/core/github/types.js'

const { getTokenSpy } = vi.hoisted(() => ({ getTokenSpy: vi.fn() }))

vi.mock('../../../src/core/github/token.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../src/core/github/token.js')>()
  getTokenSpy.mockImplementation(() => Promise.resolve('test-token-env-1'))
  return { ...real, getToken: getTokenSpy }
})

const NOW = 1_800_000_000_000
const TOKEN = 'test-token-1'
/** The client's repo. The fixtures are scrubbed to this name, but no test depends on that. */
const REPO = 'fake-owner/fake-repo'
const BASE = `/repos/${REPO}`

type Json = Record<string, unknown>

/** Reads one fixture file as JSON. A missing file throws, so the test fails. */
function fixture(name: string): unknown {
  const url = new URL(`../../fixtures/github/${name}`, import.meta.url)
  return JSON.parse(readFileSync(url, 'utf8')) as unknown
}

function isPlain(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The fixture as an object; fails the test when it is not one. */
function objectOf(value: unknown, what: string): Json {
  expect(isPlain(value), `${what} is an object`).toBe(true)
  return value as Json
}

/** The fixture as an array; fails the test when it is not one. */
function arrayOf(value: unknown, what: string): unknown[] {
  expect(Array.isArray(value), `${what} is an array`).toBe(true)
  return value as unknown[]
}

/**
 * Checks key is an own key of object, and its value is not undefined. null is allowed only when
 * nullable is true. Gives the value.
 */
function has(object: Json, key: string, what: string, nullable = false): unknown {
  expect(Object.hasOwn(object, key), `${what} has own key ${key}`).toBe(true)
  const value = object[key]
  expect(value, `${what}.${key} is given`).not.toBeUndefined()
  if (!nullable) expect(value, `${what}.${key} is not null`).not.toBeNull()
  return value
}

/** Checks the keys toIssue reads and gives the Issue it should map to. */
function expectIssue(raw: unknown, what: string): Issue {
  const data = objectOf(raw, what)
  const id = has(data, 'id', what)
  const number = has(data, 'number', what)
  const title = has(data, 'title', what)
  const body = has(data, 'body', what, true)
  const state = has(data, 'state', what)
  const user = objectOf(has(data, 'user', what), `${what}.user`)
  const login = has(user, 'login', `${what}.user`)
  const labels = arrayOf(has(data, 'labels', what), `${what}.labels`)
  const names = labels.map((label, i) => {
    const item = objectOf(label, `${what}.labels[${i}]`)
    return has(item, 'name', `${what}.labels[${i}]`)
  })
  const rawMilestone = has(data, 'milestone', what, true)
  let milestone: unknown = null
  if (rawMilestone !== null) {
    milestone = has(objectOf(rawMilestone, `${what}.milestone`), 'number', `${what}.milestone`)
  }
  const summary = objectOf(
    has(data, 'issue_dependencies_summary', what),
    `${what}.issue_dependencies_summary`,
  )
  const total = has(summary, 'total_blocked_by', `${what}.issue_dependencies_summary`)
  return {
    id,
    number,
    title,
    body: body ?? '',
    state,
    author: login,
    labels: names,
    milestone,
    total_blocked_by: total,
  } as unknown as Issue
}

/** Checks the keys toPullRequest reads and gives the PullRequest it should map to. */
function expectPull(raw: unknown): PullRequest {
  const what = 'pull.json'
  const data = objectOf(raw, what)
  const number = has(data, 'number', what)
  const title = has(data, 'title', what)
  const state = has(data, 'state', what)
  const draft = has(data, 'draft', what)
  const mergedAt = has(data, 'merged_at', what, true)
  const head = objectOf(has(data, 'head', what), `${what}.head`)
  const base = objectOf(has(data, 'base', what), `${what}.base`)
  const headRef = has(head, 'ref', `${what}.head`)
  const headSha = has(head, 'sha', `${what}.head`)
  const baseRef = has(base, 'ref', `${what}.base`)
  const labels = arrayOf(has(data, 'labels', what), `${what}.labels`)
  const names = labels.map((label, i) => {
    const item = objectOf(label, `${what}.labels[${i}]`)
    return has(item, 'name', `${what}.labels[${i}]`)
  })
  const mergeable = has(data, 'mergeable', what, true)
  const mergeableState = has(data, 'mergeable_state', what)
  return {
    number,
    title,
    state,
    draft,
    merged: mergedAt !== null,
    merged_at: mergedAt,
    head_ref: headRef,
    head_sha: headSha,
    base_ref: baseRef,
    labels: names,
    mergeable,
    mergeable_state: mergeableState,
  } as unknown as PullRequest
}

/** Checks the keys toComment reads and gives the Comment it should map to. */
function expectComment(raw: unknown, what: string): Comment {
  const data = objectOf(raw, what)
  const id = has(data, 'id', what)
  const user = objectOf(has(data, 'user', what), `${what}.user`)
  const login = has(user, 'login', `${what}.user`)
  const body = has(data, 'body', what, true)
  const createdAt = has(data, 'created_at', what)
  const updatedAt = has(data, 'updated_at', what)
  return {
    id,
    author: login,
    body: body ?? '',
    created_at: createdAt,
    updated_at: updatedAt,
  } as unknown as Comment
}

interface Run {
  readonly name: string
  readonly status: string
  readonly conclusion: string | null
}

/** Checks the keys readRunPage reads and gives the runs. Fails when the list is empty. */
function expectRuns(raw: unknown): Run[] {
  const what = 'check-runs.json'
  const data = objectOf(raw, what)
  expect(Number.isSafeInteger(has(data, 'total_count', what))).toBe(true)
  const list = arrayOf(has(data, 'check_runs', what), `${what}.check_runs`)
  expect(list.length, `${what}.check_runs is not empty`).toBeGreaterThan(0)
  return list.map((item, i) => {
    const run = objectOf(item, `${what}.check_runs[${i}]`)
    return {
      name: has(run, 'name', `${what}.check_runs[${i}]`),
      status: has(run, 'status', `${what}.check_runs[${i}]`),
      conclusion: has(run, 'conclusion', `${what}.check_runs[${i}]`, true),
    } as Run
  })
}

/** Checks the keys readStatusPage reads and gives the statuses. The list may be empty. */
function expectStatuses(raw: unknown): { context: string; state: string }[] {
  const what = 'status.json'
  const data = objectOf(raw, what)
  expect(Number.isSafeInteger(has(data, 'total_count', what))).toBe(true)
  const list = arrayOf(has(data, 'statuses', what), `${what}.statuses`)
  return list.map((item, i) => {
    const status = objectOf(item, `${what}.statuses[${i}]`)
    return {
      context: has(status, 'context', `${what}.statuses[${i}]`),
      state: has(status, 'state', `${what}.statuses[${i}]`),
    } as { context: string; state: string }
  })
}

/**
 * A client whose fetch answers 200 with body for a GET of path (any query), and rejects any other
 * request. Each answer is a fresh Response.
 */
function clientFor(routes: Record<string, unknown>): { client: GitHubClient; fetch: Mock<Fetch> } {
  const fetch = vi.fn<Fetch>((url, init) => {
    const path = new URL(url).pathname
    const method = init.method ?? 'GET'
    if (method !== 'GET' || !Object.hasOwn(routes, path)) {
      return Promise.reject(new Error(`the fake fetch has no answer for ${method} ${path}`))
    }
    return Promise.resolve(
      new Response(JSON.stringify(routes[path]), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      }),
    )
  })
  const sleep = vi.fn<Sleep>(() => Promise.resolve())
  const client = createClient(
    { repo: REPO },
    { fetch, sleep, now: () => NOW, token: () => Promise.resolve(TOKEN) },
  )
  return { client, fetch }
}

/** The issue number every issue fixture belongs to, read from issue.json. */
function issueNumber(): number {
  const data = objectOf(fixture('issue.json'), 'issue.json')
  const n = has(data, 'number', 'issue.json')
  expect(Number.isSafeInteger(n)).toBe(true)
  return n as number
}

describe('HL-318 item 1: the client maps every recorded fixture', () => {
  it('issue.json: getIssue maps it, every field read is there and equals the fixture', async () => {
    const raw = fixture('issue.json')
    const want = expectIssue(raw, 'issue.json')
    const { client, fetch } = clientFor({ [`${BASE}/issues/${want.number}`]: raw })
    const got = await client.getIssue(want.number)
    expect(got).toEqual(want)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('pull.json: getPullRequest maps it, every field read is there and equals the fixture', async () => {
    const raw = fixture('pull.json')
    const want = expectPull(raw)
    const { client, fetch } = clientFor({ [`${BASE}/pulls/${want.number}`]: raw })
    const got = await client.getPullRequest(want.number)
    expect(got).toEqual(want)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('comments.json: listComments maps each comment, and the list is not empty', async () => {
    const raw = fixture('comments.json')
    const list = arrayOf(raw, 'comments.json')
    expect(list.length, 'comments.json is not empty').toBeGreaterThan(0)
    const each = list.map((item, i) => expectComment(item, `comments.json[${i}]`))
    // listComments sorts by created_at, keeping GitHub's order for equal times.
    const want = each
      .map((comment, index) => ({ comment, index, time: Date.parse(comment.created_at) }))
      .sort((a, b) => a.time - b.time || a.index - b.index)
      .map((k) => k.comment)
    const n = issueNumber()
    const { client } = clientFor({ [`${BASE}/issues/${n}/comments`]: raw })
    const got = await client.listComments(n)
    expect(got).toEqual(want)
  })

  it('blocked-by.json: listBlockedBy maps each blocker, and the list is not empty', async () => {
    const raw = fixture('blocked-by.json')
    const list = arrayOf(raw, 'blocked-by.json')
    expect(list.length, 'blocked-by.json is not empty').toBeGreaterThan(0)
    const want = list.map((item, i) => expectIssue(item, `blocked-by.json[${i}]`))
    const n = issueNumber()
    const { client } = clientFor({ [`${BASE}/issues/${n}/dependencies/blocked_by`]: raw })
    const got = await client.listBlockedBy(n)
    expect(got).toEqual(want)
  })

  it('check-runs.json and status.json: getCiState maps both for the PR head sha', async () => {
    const runsRaw = fixture('check-runs.json')
    const statusRaw = fixture('status.json')
    const runs = expectRuns(runsRaw)
    const statuses = expectStatuses(statusRaw)
    const sha = expectPull(fixture('pull.json')).head_sha
    expect(sha).toMatch(/^[0-9a-f]{40}$/)
    const { client, fetch } = clientFor({
      [`${BASE}/commits/${sha}/check-runs`]: runsRaw,
      [`${BASE}/commits/${sha}/status`]: statusRaw,
    })
    const got = await client.getCiState(sha)
    expect(got).toEqual(ciStateOf(runs, statuses))
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('check-runs.json: each run gives its name, status and conclusion to the CI rule', async () => {
    const runsRaw = fixture('check-runs.json')
    const runs = expectRuns(runsRaw)
    const sha = expectPull(fixture('pull.json')).head_sha
    // One failed run per fixture run, so each name must come through the mapper.
    const failing = objectOf(structuredClone(runsRaw), 'check-runs.json')
    const failingRuns = arrayOf(failing.check_runs, 'check-runs.json.check_runs')
    for (const item of failingRuns) {
      const run = item as Json
      run.status = 'completed'
      run.conclusion = 'failure'
    }
    const { client } = clientFor({
      [`${BASE}/commits/${sha}/check-runs`]: failing,
      [`${BASE}/commits/${sha}/status`]: { total_count: 0, statuses: [] },
    })
    const got = await client.getCiState(sha)
    expect(got.state).toBe('failure')
    expect([...got.failed]).toEqual([...new Set(runs.map((r) => r.name))])
  })
})
