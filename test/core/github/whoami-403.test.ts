// HL-308 review round 1: whoAmI falls back to GITHUB_ACTOR only on the 403 "Resource not
// accessible by integration". A rate limit that ran out of retries, a secondary rate limit and
// any other 403 reject as request gave them. The updateIssue and updateComment guards read the
// login option as an own key, so a login on Object.prototype does not count.
//
// No test calls GitHub or the network: each client gets a fake fetch, sleep, now and token.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { HydraError } from '../../../src/core/errors.js'
import { createClient } from '../../../src/core/github/client.js'
import type { GitHubClient } from '../../../src/core/github/client.js'
import { GitHubApiError } from '../../../src/core/github/request.js'
import type { Fetch, Sleep } from '../../../src/core/github/request.js'

const NOW = 1_800_000_000_000

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  })
}

interface Setup {
  readonly client: GitHubClient
  readonly fetch: Mock<Fetch>
}

/** A client for o/r with no login whose fake fetch gives answers() each time. */
function setup(answer: () => Response): Setup {
  const fetch = vi.fn<Fetch>(() => Promise.resolve(answer()))
  const sleep = vi.fn<Sleep>(() => Promise.resolve())
  const client = createClient(
    { repo: 'o/r' },
    { fetch, sleep, now: () => NOW, token: () => Promise.resolve('test-token-1') },
  )
  return { client, fetch }
}

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (err) {
    return err
  }
  throw new Error('expected a rejection')
}

beforeEach(() => {
  vi.stubEnv('GITHUB_ACTOR', 'test-actor')
  vi.stubGlobal('fetch', () => Promise.reject(new Error('the global fetch is not for tests')))
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('whoAmI: only the integration 403 falls back', () => {
  it('rejects after a short rate limit runs out of retries', async () => {
    const t = setup(() =>
      json(403, { message: 'API rate limit exceeded' }, { 'retry-after': '10' }),
    )
    const err = await rejectionOf(t.client.whoAmI())
    expect(err).toBeInstanceOf(GitHubApiError)
    const e = err as GitHubApiError
    expect(e.message).toBe('GitHub answered 403 to GET /user: API rate limit exceeded.')
    expect(e.status).toBe(403)
    expect(e.tries).toBe(5)
    expect(t.fetch).toHaveBeenCalledTimes(5)
  })

  it.each([
    'You have exceeded a secondary rate limit. Please wait a few minutes before you try again',
    'Must have admin rights to Repository',
    'Resource not accessible by personal access token',
    'resource not accessible by integration',
  ])('rejects a 403 with the message %s', async (message) => {
    const t = setup(() => json(403, { message }))
    const err = await rejectionOf(t.client.whoAmI())
    expect(err).toBeInstanceOf(GitHubApiError)
    const e = err as GitHubApiError
    expect(e.message).toBe(`GitHub answered 403 to GET /user: ${message}.`)
    expect(e.status).toBe(403)
    expect(t.fetch).toHaveBeenCalledTimes(1)
  })

  it('falls back on the integration 403', async () => {
    const t = setup(() => json(403, { message: 'Resource not accessible by integration' }))
    await expect(t.client.whoAmI()).resolves.toBe('test-actor')
  })
})

describe('the guards read the login option as an own key', () => {
  afterEach(() => {
    delete (Object.prototype as Record<string, unknown>).login
  })

  it('updateIssue refuses at once with a login only on Object.prototype', async () => {
    const t = setup(() => json(200, {}))
    ;(Object.prototype as Record<string, unknown>).login = 'test-user'
    const err = await rejectionOf(t.client.updateIssue(1, { body: 'new text' }))
    delete (Object.prototype as Record<string, unknown>).login
    expect(err).toBeInstanceOf(HydraError)
    expect((err as HydraError).code).toBe('USAGE')
    expect((err as HydraError).message).toBe(
      'updateIssue: HydraLoop does not know its own login, so it does not change the title or body of #1.',
    )
    expect(t.fetch).not.toHaveBeenCalled()
  })

  it('updateComment refuses at once with a login only on Object.prototype', async () => {
    const t = setup(() => json(200, {}))
    ;(Object.prototype as Record<string, unknown>).login = 'test-user'
    const err = await rejectionOf(t.client.updateComment(5, 'new text'))
    delete (Object.prototype as Record<string, unknown>).login
    expect(err).toBeInstanceOf(HydraError)
    expect((err as HydraError).code).toBe('USAGE')
    expect((err as HydraError).message).toBe(
      'updateComment: HydraLoop does not know its own login, so it does not change comment 5.',
    )
    expect(t.fetch).not.toHaveBeenCalled()
  })
})
