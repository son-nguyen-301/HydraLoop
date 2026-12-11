// Tests for HL-303 item 13: the page cap and the dot-segment check on next links. Review round
// 1 found both. They live in their own file so the approved paginate.test.ts stays unchanged.
//
// No test calls the network or waits for real time: a fake fetch, sleep and token, and a fixed
// now.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock, MockInstance } from 'vitest'
import * as core from '../../../src/core/index.js'
import { GitHubApiError, MAX_PAGES, paginate } from '../../../src/core/github/request.js'
import type { Fetch, PaginateOptions, Sleep } from '../../../src/core/github/request.js'

const U = 'https://api.github.com/repos/o/r/issues'
const FIRST = `${U}?per_page=100`

/** A fake fetch whose answer to the n-th call (from 1) comes from answer(n). */
function fetchOf(answer: (n: number) => Response): Mock<Fetch> {
  let calls = 0
  return vi.fn<Fetch>(() => {
    calls += 1
    return Promise.resolve(answer(calls))
  })
}

/** A 200 page holding body, with a next link when next is given. */
function page(body: unknown, next?: string): Response {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (next !== undefined) {
    headers.link = `<${next}>; rel="next"`
  }
  return new Response(JSON.stringify(body), { status: 200, headers })
}

/** The URL of page n (n from 2) as GitHub would give it. */
function pageUrl(n: number): string {
  return `${FIRST}&page=${n}`
}

function optionsOf(fetch: Fetch): PaginateOptions {
  return {
    fetch,
    sleep: vi.fn<Sleep>(() => Promise.resolve()),
    now: () => 1_800_000_000_000,
    token: () => Promise.resolve('test-token-1'),
  }
}

/** What the call rejects with. */
async function failureOf(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run()
  } catch (err) {
    return err
  }
  throw new Error('expected the call to fail')
}

let writes: MockInstance[] = []

beforeEach(() => {
  writes = [
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true),
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true),
  ]
})

afterEach(() => {
  const calls = writes.map((spy) => spy.mock.calls.length)
  vi.restoreAllMocks()
  expect(calls).toEqual([0, 0])
})

describe('item 13: the page cap', () => {
  it('MAX_PAGES is 1000, the same value in the core', () => {
    expect(MAX_PAGES).toBe(1000)
    expect(core.MAX_PAGES).toBe(MAX_PAGES)
  })

  it('reads exactly MAX_PAGES pages when the last one has no next link', async () => {
    const fetch = fetchOf((n) => page([{ n }], n < MAX_PAGES ? pageUrl(n + 1) : undefined))
    const got = await paginate<{ n: number }>('/repos/o/r/issues', undefined, optionsOf(fetch))
    expect(got).toHaveLength(MAX_PAGES)
    expect(got[MAX_PAGES - 1]).toEqual({ n: MAX_PAGES })
    expect(fetch).toHaveBeenCalledTimes(MAX_PAGES)
  })

  it('refuses a next link past MAX_PAGES, after MAX_PAGES fetches', async () => {
    const fetch = fetchOf((n) => page([], pageUrl(n + 1)))
    const err = await failureOf(() => paginate('/repos/o/r/issues', undefined, optionsOf(fetch)))
    expect(fetch).toHaveBeenCalledTimes(MAX_PAGES)
    expect(err).toBeInstanceOf(GitHubApiError)
    const apiErr = err as GitHubApiError
    const path = `/repos/o/r/issues?per_page=100&page=${MAX_PAGES}`
    expect(apiErr.message).toBe(`GitHub sent more than 1000 pages for GET ${path}.`)
    expect(apiErr.code).toBe('GITHUB_ERROR')
    expect(apiErr.exitCode).toBe(21)
    expect(apiErr.status).toBe(200)
    expect(apiErr.method).toBe('GET')
    expect(apiErr.path).toBe(path)
    expect(apiErr.tries).toBe(0)
    expect(apiErr.cause).toBeUndefined()
  })

  it('a limit still ends the call before the cap', async () => {
    const fetch = fetchOf((n) => page([{ n }], pageUrl(n + 1)))
    const got = await paginate('/repos/o/r/issues', undefined, { ...optionsOf(fetch), limit: 3 })
    expect(got).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }])
    expect(fetch).toHaveBeenCalledTimes(3)
  })
})

describe('item 13: next links that URL turns into //', () => {
  it.each([
    'https://api.github.com/.//x',
    'https://api.github.com/a/..//x',
    'https://api.github.com/%2e//x',
    'https://api.github.com/repos/../..//x',
  ])('refuses %s with one fetch', async (link) => {
    const fetch = fetchOf(() => page([{ n: 1 }], link))
    const err = await failureOf(() => paginate('/repos/o/r/issues', undefined, optionsOf(fetch)))
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(err).toBeInstanceOf(GitHubApiError)
    const apiErr = err as GitHubApiError
    expect(apiErr.message).toBe(
      'GitHub sent a next link HydraLoop cannot follow for GET /repos/o/r/issues?per_page=100.',
    )
    expect(apiErr.status).toBe(200)
    expect(apiErr.tries).toBe(0)
  })

  it('follows a next link with a dot segment that leaves one /, as it is', async () => {
    const link = 'https://api.github.com/repos/o/r/./issues?per_page=100&page=2'
    const fetch = fetchOf((n) => (n === 1 ? page([{ n: 1 }], link) : page([{ n: 2 }])))
    const got = await paginate('/repos/o/r/issues', undefined, optionsOf(fetch))
    expect(got).toEqual([{ n: 1 }, { n: 2 }])
    expect(fetch.mock.calls.map((call) => call[0])).toEqual([FIRST, link])
  })
})
