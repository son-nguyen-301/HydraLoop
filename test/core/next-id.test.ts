// Acceptance tests for HL-219 items 1 to 10: nextFreeId in src/core/next-id.ts, and its export
// from the core barrel. The cases come from .hydraloop/specs/HL-219/spec.md.
//
// FakeGitHub gives the repo for the plain cases. Small stub clients give the call order, this,
// errors and odd list answers. No test reaches GitHub, npm or a model.
//
// Calls with wrong arguments go through nextFreeId cast to a loose type. Each must give a
// promise, never throw, and reject with the exact error, whose message never holds the bad value.
import { describe, expect, it, vi } from 'vitest'
import { nextFreeId } from '../../src/core/next-id.js'
import * as core from '../../src/core/index.js'
import { formatTaskId } from '../../src/core/ids.js'
import { GitHubApiError } from '../../src/core/github/request.js'
import type { GitHubClient } from '../../src/core/github/client.js'
import { FakeGitHub } from '../support/fake-github.js'

const BAD_GH = 'nextFreeId: gh must have listIssues and listPullRequests'
const BAD_CONFIG = 'nextFreeId: config must be an object'
const BAD_ID = 'nextFreeId: config.id must be 2 to 5 capital letters'
const BAD_LIST = 'nextFreeId: a list call must give a list'
const NO_NEXT = 'nextFreeId: the highest task number leaves no next number'

const HR = { id: 'HR' } as const

/** nextFreeId with loose types, to pass stubs and wrong arguments. */
const looseNext = nextFreeId as unknown as (gh: unknown, config: unknown) => unknown

/** The GitHubClient methods, so a watched client can log any call on it. */
const CLIENT_METHODS = [
  'listIssues',
  'getIssue',
  'createIssue',
  'updateIssue',
  'closeIssue',
  'addLabels',
  'removeLabel',
  'listRepoLabels',
  'ensureLabels',
  'openPullRequest',
  'getPullRequest',
  'listPullRequests',
  'markReady',
  'mergePullRequest',
  'listComments',
  'createComment',
  'updateComment',
  'listBlockedBy',
  'addBlockedBy',
  'removeBlockedBy',
] as const

/** One call on a client: the method, its this and its arguments. */
interface Call {
  readonly name: string
  readonly self: unknown
  readonly args: readonly unknown[]
}

/**
 * Calls nextFreeId inside a function. It must not throw and must give a Promise. Gives the
 * promise.
 */
function start(gh: unknown, config: unknown): Promise<unknown> {
  let result: unknown
  expect(() => {
    result = looseNext(gh, config)
  }).not.toThrow()
  expect(result).toBeInstanceOf(Promise)
  return result as Promise<unknown>
}

/** How a promise settled. */
async function settle(promise: Promise<unknown>): Promise<PromiseSettledResult<unknown>> {
  const [outcome] = await Promise.allSettled([promise])
  return outcome
}

/** The reason a promise rejected. Fails when it resolves. */
async function rejection(promise: Promise<unknown>): Promise<unknown> {
  const outcome = await settle(promise)
  if (outcome.status === 'fulfilled') {
    throw new Error(`expected a rejection, got ${String(outcome.value)}`)
  }
  return outcome.reason
}

/**
 * The promise rejects with an error of this class and exactly this message. When the bad value
 * has text that is not part of the fixed message, the message does not hold that text.
 */
async function expectRejects(
  promise: Promise<unknown>,
  type: new (message: string) => Error,
  message: string,
  text = '',
): Promise<void> {
  const reason = await rejection(promise)
  expect(reason).toBeInstanceOf(type)
  expect((reason as Error).message).toBe(message)
  if (text.trim() !== '' && !message.includes(text)) {
    expect((reason as Error).message).not.toContain(text)
  }
}

/** A list answer: what the stub gives, or throws when it is a function that throws. */
type Answer = () => unknown

/** A stub client with only the two list calls. Each logs the call and gives its answer. */
function stub(
  issues: Answer,
  pulls: Answer,
): { gh: Pick<GitHubClient, 'listIssues' | 'listPullRequests'>; calls: Call[] } {
  const calls: Call[] = []
  const gh = {
    listIssues(...args: unknown[]): unknown {
      calls.push({ name: 'listIssues', self: this, args })
      return issues()
    },
    listPullRequests(...args: unknown[]): unknown {
      calls.push({ name: 'listPullRequests', self: this, args })
      return pulls()
    },
  }
  return { gh: gh as unknown as Pick<GitHubClient, 'listIssues' | 'listPullRequests'>, calls }
}

/** A stub client whose lists are these titles, each item { title }. */
function titles(
  issues: readonly unknown[],
  pulls: readonly unknown[] = [],
): Pick<GitHubClient, 'listIssues' | 'listPullRequests'> {
  return stub(
    () => Promise.resolve(issues.map((title) => ({ title }))),
    () => Promise.resolve(pulls.map((title) => ({ title }))),
  ).gh
}

/** A client that logs every GitHubClient call on it and hands each to the fake. */
function watched(fake: FakeGitHub): { gh: GitHubClient; calls: Call[] } {
  const calls: Call[] = []
  const gh: Record<string, unknown> = { repo: fake.repo }
  for (const name of CLIENT_METHODS) {
    const method = Reflect.get(fake, name) as (...args: unknown[]) => unknown
    gh[name] = function (this: unknown, ...args: unknown[]): unknown {
      calls.push({ name, self: this, args })
      return Reflect.apply(method, fake, args)
    }
  }
  return { gh: gh as unknown as GitHubClient, calls }
}

/** A promise and the functions that settle it. */
function deferred(): {
  promise: Promise<unknown>
  resolve: (value: unknown) => void
} {
  let resolve: (value: unknown) => void = () => undefined
  const promise = new Promise<unknown>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

/** Lets every queued promise job run. */
async function flush(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve()
  }
  await new Promise((done) => setTimeout(done, 0))
}

/** A pair of list spies that give empty lists, and a client with both. */
function spies(): {
  listIssues: ReturnType<typeof vi.fn>
  listPullRequests: ReturnType<typeof vi.fn>
} {
  return {
    listIssues: vi.fn(() => Promise.resolve([])),
    listPullRequests: vi.fn(() => Promise.resolve([])),
  }
}

/** An object whose every trap throws an Error with this text. */
function throwingProxy<T extends object>(target: T, text: string): T {
  const boom = (): never => {
    throw new Error(text)
  }
  return new Proxy(target, {
    get: boom,
    has: boom,
    ownKeys: boom,
    getOwnPropertyDescriptor: boom,
    getPrototypeOf: boom,
  })
}

/** A Proxy that was revoked. Every step on it throws. */
function revokedProxy<T extends object>(target: T): T {
  const { proxy, revoke } = Proxy.revocable(target, {})
  revoke()
  return proxy
}

describe('item 1: the issue check', () => {
  it('a fake with HR-007 and HR-031 gives HR-032', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HR-007 - a' })
    fake.seedIssue({ title: 'HR-031 - b' })
    await expect(nextFreeId(fake, HR)).resolves.toBe('HR-032')
  })

  it('the seed order does not matter (not listed)', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HR-031 - b' })
    fake.seedIssue({ title: 'HR-007 - a' })
    await expect(nextFreeId(fake, HR)).resolves.toBe('HR-032')
  })
})

describe('item 2: open and closed issues and PRs all count', () => {
  /** The six kinds of item, each a way to seed one title. */
  const KINDS: ReadonlyArray<{ name: string; seed: (fake: FakeGitHub, title: string) => void }> = [
    { name: 'an open issue', seed: (fake, title) => void fake.seedIssue({ title }) },
    {
      name: 'a closed issue',
      seed: (fake, title) => void fake.seedIssue({ title, state: 'closed' }),
    },
    {
      name: 'an open PR',
      seed: (fake, title) => void fake.seedPullRequest({ title, head: 'hr/open' }),
    },
    {
      name: 'a merged PR',
      seed: (fake, title) => void fake.seedPullRequest({ title, head: 'hr/merged', merged: true }),
    },
    {
      name: 'a closed unmerged PR',
      seed: (fake, title) =>
        void fake.seedPullRequest({ title, head: 'hr/closed', state: 'closed' }),
    },
    {
      name: 'a draft PR',
      seed: (fake, title) => void fake.seedPullRequest({ title, head: 'hr/draft', draft: true }),
    },
  ]

  it.each(KINDS.map((kind) => ({ name: kind.name, winner: kind })))(
    'the highest ID in $name wins',
    async ({ winner }) => {
      const fake = new FakeGitHub()
      let low = 10
      for (const kind of KINDS) {
        if (kind === winner) {
          kind.seed(fake, 'HR-100 - the winner')
        } else {
          kind.seed(fake, `HR-0${low} - x`)
          low += 10
        }
      }
      await expect(nextFreeId(fake, HR)).resolves.toBe('HR-101')
    },
  )

  it.each(KINDS.map((kind) => ({ name: kind.name, kind })))(
    '$name alone counts (not listed)',
    async ({ kind }) => {
      const fake = new FakeGitHub()
      kind.seed(fake, 'HR-044 - x')
      await expect(nextFreeId(fake, HR)).resolves.toBe('HR-045')
    },
  )
})

describe('item 3: no ID gives <prefix>-001', () => {
  it('an empty repo gives HR-001', async () => {
    await expect(nextFreeId(new FakeGitHub(), HR)).resolves.toBe('HR-001')
  })

  it.each([
    { name: 'only titles with no ID', list: ['Add links', '[Story] 2.5 - x'] },
    { name: 'only other prefixes', list: ['HL-050 - x', 'HRX-050 - x'] },
    {
      name: 'only other spellings',
      list: ['HR-31 - x', 'HR-0031 - x', 'hr-031 - x', 'Fix HR-050', 'HR-050 x'],
    },
  ])('$name, in issues and PRs, give HR-001', async ({ list }) => {
    const fake = new FakeGitHub()
    let n = 0
    for (const title of list) {
      n += 1
      fake.seedIssue({ title })
      fake.seedPullRequest({ title, head: `hr/${n}`, state: 'closed' })
    }
    await expect(nextFreeId(fake, HR)).resolves.toBe('HR-001')
  })

  it.each(['HR-31 - x', 'HR-0031 - x', 'hr-031 - x', 'HL-031 - x', 'Fix HR-031', 'HR-050 x'])(
    '%j alone gives HR-001',
    async (title) => {
      await expect(nextFreeId(titles([title], [title]), HR)).resolves.toBe('HR-001')
    },
  )

  it('with prefix HL, HL-050 - x gives HL-051', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HL-050 - x' })
    await expect(nextFreeId(fake, { id: 'HL' })).resolves.toBe('HL-051')
  })

  it('with prefix HL, HR IDs do not count (not listed)', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HR-090 - x' })
    fake.seedIssue({ title: 'HL-050 - x' })
    fake.seedPullRequest({ title: 'HR-095 - x', head: 'hr/95' })
    await expect(nextFreeId(fake, { id: 'HL' })).resolves.toBe('HL-051')
  })

  it('with prefix HL and no ID, gives HL-001 (not listed)', async () => {
    await expect(nextFreeId(titles(['HR-090 - x']), { id: 'HL' })).resolves.toBe('HL-001')
  })
})

describe('item 4: the heads and the numbers', () => {
  it.each([
    { title: 'HR-040: x', want: 'HR-041' },
    { title: '[HR-041] x', want: 'HR-042' },
    { title: '  HR-042 - x', want: 'HR-043' },
  ])('$title counts', async ({ title, want }) => {
    await expect(nextFreeId(titles([title]), HR)).resolves.toBe(want)
  })

  it('the three heads together give HR-043', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HR-040: x' })
    fake.seedIssue({ title: '[HR-041] x' })
    fake.seedPullRequest({ title: '  HR-042 - x', head: 'hr/42' })
    await expect(nextFreeId(fake, HR)).resolves.toBe('HR-043')
  })

  it.each([
    { name: 'HR-999 then HR-1000', list: ['HR-999 - x', 'HR-1000 - x'] },
    { name: 'HR-1000 then HR-999', list: ['HR-1000 - x', 'HR-999 - x'] },
  ])('$name gives HR-1001', async ({ list }) => {
    await expect(nextFreeId(titles(list), HR)).resolves.toBe('HR-1001')
    await expect(nextFreeId(titles([], list), HR)).resolves.toBe('HR-1001')
  })

  it('HR-999 in an issue and HR-1000 in a PR give HR-1001 (not listed)', async () => {
    await expect(nextFreeId(titles(['HR-999 - x'], ['HR-1000 - x']), HR)).resolves.toBe('HR-1001')
  })

  it('HR-999 alone gives HR-1000', async () => {
    await expect(nextFreeId(titles(['HR-999 - x']), HR)).resolves.toBe('HR-1000')
  })

  it('HR-9007199254740990 gives HR-9007199254740991', async () => {
    await expect(nextFreeId(titles(['HR-9007199254740990 - x']), HR)).resolves.toBe(
      'HR-9007199254740991',
    )
  })

  it('a malformed higher ID, HR-0500, does not count next to HR-010', async () => {
    await expect(nextFreeId(titles(['HR-0500 - x', 'HR-010 - x']), HR)).resolves.toBe('HR-011')
    await expect(nextFreeId(titles(['HR-010 - x'], ['HR-0500 - x']), HR)).resolves.toBe('HR-011')
  })

  it('HR-9007199254740992, not a safe number, is no ID (not listed)', async () => {
    await expect(nextFreeId(titles(['HR-9007199254740992 - x', 'HR-005 - x']), HR)).resolves.toBe(
      'HR-006',
    )
  })

  it('5 capitals and 4 digits, ABCDE-1000, give ABCDE-1001 (not listed)', async () => {
    await expect(nextFreeId(titles(['ABCDE-1000 - x']), { id: 'ABCDE' })).resolves.toBe(
      'ABCDE-1001',
    )
  })
})

describe('item 5: the calls', () => {
  it('one listIssues then one listPullRequests, each with { state: all } and this gh', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HR-007 - a' })
    fake.seedPullRequest({ title: 'HR-031 - b', head: 'hr/31', merged: true })
    const { gh, calls } = watched(fake)
    await expect(nextFreeId(gh, HR)).resolves.toBe('HR-032')
    expect(calls.map((call) => call.name)).toEqual(['listIssues', 'listPullRequests'])
    for (const call of calls) {
      expect(call.self).toBe(gh)
      expect(call.args).toHaveLength(1)
      expect(call.args[0]).toStrictEqual({ state: 'all' })
    }
  })

  it('the fake logs no write', async () => {
    const fake = new FakeGitHub()
    fake.seedIssue({ title: 'HR-007 - a' })
    fake.seedPullRequest({ title: 'HR-031 - b', head: 'hr/31' })
    await nextFreeId(fake, HR)
    expect(fake.writes).toEqual([])
  })

  it('with a stub: the same calls, this and query', async () => {
    const { gh, calls } = stub(
      () => Promise.resolve([{ title: 'HR-007 - a' }]),
      () => Promise.resolve([{ title: 'HR-031 - b' }]),
    )
    await expect(nextFreeId(gh, HR)).resolves.toBe('HR-032')
    expect(calls).toHaveLength(2)
    expect(calls[0]?.name).toBe('listIssues')
    expect(calls[1]?.name).toBe('listPullRequests')
    for (const call of calls) {
      expect(call.self).toBe(gh)
      expect(call.args).toHaveLength(1)
      expect(call.args[0]).toStrictEqual({ state: 'all' })
    }
  })

  it('listPullRequests starts only after listIssues resolved', async () => {
    const issues = deferred()
    const { gh, calls } = stub(
      () => issues.promise,
      () => Promise.resolve([{ title: 'HR-031 - b' }]),
    )
    const result = nextFreeId(gh, HR)
    await flush()
    expect(calls.map((call) => call.name)).toEqual(['listIssues'])
    issues.resolve([{ title: 'HR-007 - a' }])
    await expect(result).resolves.toBe('HR-032')
    expect(calls.map((call) => call.name)).toEqual(['listIssues', 'listPullRequests'])
  })

  it('a slow listPullRequests is waited for (not listed)', async () => {
    const pulls = deferred()
    const { gh } = stub(
      () => Promise.resolve([{ title: 'HR-007 - a' }]),
      () => pulls.promise,
    )
    const result = nextFreeId(gh, HR)
    await flush()
    pulls.resolve([{ title: 'HR-031 - b' }])
    await expect(result).resolves.toBe('HR-032')
  })
})

describe('item 6: errors from the calls', () => {
  const VALUES: ReadonlyArray<{ name: string; make: () => unknown }> = [
    {
      name: 'a GitHubApiError',
      make: () =>
        new GitHubApiError('GitHub said no', {
          status: 502,
          method: 'GET',
          path: '/repos/test-owner/test-repo/issues',
          tries: 5,
        }),
    },
    { name: 'an Error', make: () => new Error('boom') },
    { name: 'a string', make: () => 'boom' },
    { name: 'undefined', make: () => undefined },
    { name: 'null', make: () => null },
    { name: 'an object', make: () => ({ code: 42 }) },
  ]

  it.each(VALUES)(
    'listIssues rejects with $name: same value, no listPullRequests',
    async ({ make }) => {
      const value = make()
      const { gh, calls } = stub(
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- a list call may reject with any value
        () => Promise.reject(value),
        () => Promise.resolve([]),
      )
      expect(await rejection(start(gh, HR))).toBe(value)
      expect(calls.map((call) => call.name)).toEqual(['listIssues'])
    },
  )

  it.each(VALUES)('listIssues throws $name: same value, no listPullRequests', async ({ make }) => {
    const value = make()
    const { gh, calls } = stub(
      () => {
        throw value
      },
      () => Promise.resolve([]),
    )
    expect(await rejection(start(gh, HR))).toBe(value)
    expect(calls.map((call) => call.name)).toEqual(['listIssues'])
  })

  it.each(VALUES)('listPullRequests rejects with $name: same value', async ({ make }) => {
    const value = make()
    const { gh, calls } = stub(
      () => Promise.resolve([{ title: 'HR-007 - a' }]),
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- a list call may reject with any value
      () => Promise.reject(value),
    )
    expect(await rejection(start(gh, HR))).toBe(value)
    expect(calls.map((call) => call.name)).toEqual(['listIssues', 'listPullRequests'])
  })

  it.each(VALUES)('listPullRequests throws $name: same value', async ({ make }) => {
    const value = make()
    const { gh, calls } = stub(
      () => Promise.resolve([{ title: 'HR-007 - a' }]),
      () => {
        throw value
      },
    )
    expect(await rejection(start(gh, HR))).toBe(value)
    expect(calls.map((call) => call.name)).toEqual(['listIssues', 'listPullRequests'])
  })

  it('a GitHubApiError keeps its class and fields (not listed)', async () => {
    const error = new GitHubApiError('GitHub said no', {
      status: 403,
      method: 'GET',
      path: '/repos/test-owner/test-repo/pulls',
      tries: 1,
    })
    const { gh } = stub(
      () => Promise.resolve([]),
      () => Promise.reject(error),
    )
    const reason = await rejection(start(gh, HR))
    expect(reason).toBeInstanceOf(GitHubApiError)
    expect(reason).toBe(error)
    expect((reason as GitHubApiError).status).toBe(403)
  })
})

describe('item 7: list answers', () => {
  const NOT_LISTS: ReadonlyArray<{ name: string; value: unknown }> = [
    { name: 'null', value: null },
    { name: 'an object', value: { 0: { title: 'HR-007 - a' }, length: 1 } },
    { name: 'a string', value: 'HR-007 - a' },
  ]

  it.each(NOT_LISTS)('listIssues resolves to $name: the list TypeError', async ({ value }) => {
    const { gh } = stub(
      () => Promise.resolve(value),
      () => Promise.resolve([]),
    )
    await expectRejects(start(gh, HR), TypeError, BAD_LIST, typeof value === 'string' ? value : '')
  })

  it.each(NOT_LISTS)(
    'listIssues gives $name, not a promise: the list TypeError',
    async ({ value }) => {
      const { gh } = stub(
        () => value,
        () => Promise.resolve([]),
      )
      await expectRejects(
        start(gh, HR),
        TypeError,
        BAD_LIST,
        typeof value === 'string' ? value : '',
      )
    },
  )

  it.each(NOT_LISTS)(
    'listPullRequests resolves to $name: the list TypeError',
    async ({ value }) => {
      const { gh } = stub(
        () => Promise.resolve([{ title: 'HR-007 - a' }]),
        () => Promise.resolve(value),
      )
      await expectRejects(
        start(gh, HR),
        TypeError,
        BAD_LIST,
        typeof value === 'string' ? value : '',
      )
    },
  )

  it.each(NOT_LISTS)(
    'listPullRequests gives $name, not a promise: the list TypeError',
    async ({ value }) => {
      const { gh } = stub(
        () => Promise.resolve([{ title: 'HR-007 - a' }]),
        () => value,
      )
      await expectRejects(
        start(gh, HR),
        TypeError,
        BAD_LIST,
        typeof value === 'string' ? value : '',
      )
    },
  )

  it('listIssues resolves to undefined: the list TypeError (not listed)', async () => {
    const { gh } = stub(
      () => Promise.resolve(undefined),
      () => Promise.resolve([]),
    )
    await expectRejects(start(gh, HR), TypeError, BAD_LIST)
  })

  it.each(NOT_LISTS)(
    'listIssues resolves to $name: listPullRequests is not called',
    async ({ value }) => {
      const { gh, calls } = stub(
        () => Promise.resolve(value),
        () => Promise.resolve([]),
      )
      await expectRejects(
        start(gh, HR),
        TypeError,
        BAD_LIST,
        typeof value === 'string' ? value : '',
      )
      expect(calls.map((call) => call.name)).toEqual(['listIssues'])
    },
  )

  it.each(NOT_LISTS)(
    'listIssues gives $name, not a promise: listPullRequests is not called',
    async ({ value }) => {
      const { gh, calls } = stub(
        () => value,
        () => Promise.resolve([]),
      )
      await expectRejects(
        start(gh, HR),
        TypeError,
        BAD_LIST,
        typeof value === 'string' ? value : '',
      )
      expect(calls.map((call) => call.name)).toEqual(['listIssues'])
    },
  )

  const ODD_ITEMS: ReadonlyArray<{ name: string; item: unknown }> = [
    { name: 'null', item: null },
    { name: 'a number', item: 50 },
    { name: 'a string', item: 'HR-050 - x' },
    { name: 'an item with no title', item: { number: 50 } },
    { name: 'a null title', item: { title: null } },
    { name: 'a number title', item: { title: 50 } },
    { name: 'a String object title', item: { title: new String('HR-050 - x') } },
    { name: 'undefined (not listed)', item: undefined },
    { name: 'an array (not listed)', item: ['HR-050 - x'] },
  ]

  it.each(ODD_ITEMS)('an issue that is $name gives no ID next to HR-005', async ({ item }) => {
    const { gh } = stub(
      () => Promise.resolve([item, { title: 'HR-005 - x' }]),
      () => Promise.resolve([]),
    )
    await expect(nextFreeId(gh, HR)).resolves.toBe('HR-006')
  })

  it.each(ODD_ITEMS)('a PR that is $name gives no ID next to HR-005', async ({ item }) => {
    const { gh } = stub(
      () => Promise.resolve([]),
      () => Promise.resolve([{ title: 'HR-005 - x' }, item]),
    )
    await expect(nextFreeId(gh, HR)).resolves.toBe('HR-006')
  })

  it('all the odd items together, in both lists, give HR-006 (not listed)', async () => {
    const odd = ODD_ITEMS.map((entry) => entry.item)
    const { gh } = stub(
      () => Promise.resolve([...odd, { title: 'HR-005 - x' }]),
      () => Promise.resolve(odd),
    )
    await expect(nextFreeId(gh, HR)).resolves.toBe('HR-006')
  })

  it('an issue with the highest number HR-9007199254740991 rejects with the RangeError', async () => {
    await expectRejects(
      start(titles(['HR-005 - x', 'HR-9007199254740991 - x']), HR),
      RangeError,
      NO_NEXT,
    )
  })

  it('a PR with the highest number HR-9007199254740991 rejects with the RangeError', async () => {
    await expectRejects(
      start(titles(['HR-005 - x'], ['[HR-9007199254740991] x']), HR),
      RangeError,
      NO_NEXT,
    )
  })

  /** An item whose title getter throws this value. */
  function throwingTitle(value: unknown): object {
    return {
      get title(): never {
        throw value
      },
    }
  }

  it('an issue whose title getter throws rejects with that same error', async () => {
    const error = new Error('SECRET-TITLE-51')
    const { gh } = stub(
      () => Promise.resolve([{ title: 'HR-005 - x' }, throwingTitle(error)]),
      () => Promise.resolve([]),
    )
    expect(await rejection(start(gh, HR))).toBe(error)
  })

  it('a PR whose title getter throws rejects with that same error', async () => {
    const error = new Error('SECRET-TITLE-52')
    const { gh } = stub(
      () => Promise.resolve([{ title: 'HR-005 - x' }]),
      () => Promise.resolve([throwingTitle(error), { title: 'HR-006 - x' }]),
    )
    expect(await rejection(start(gh, HR))).toBe(error)
  })

  it('a title getter that throws a string rejects with that string (not listed)', async () => {
    const { gh } = stub(
      () => Promise.resolve([throwingTitle('SECRET-TITLE-53')]),
      () => Promise.resolve([]),
    )
    expect(await rejection(start(gh, HR))).toBe('SECRET-TITLE-53')
  })

  it('an item that is a Proxy whose get throws rejects with that same error (not listed)', async () => {
    const error = new Error('SECRET-TITLE-54')
    const item = new Proxy(
      { title: 'HR-050 - x' },
      {
        get(): never {
          throw error
        },
      },
    )
    const { gh } = stub(
      () => Promise.resolve([item]),
      () => Promise.resolve([]),
    )
    expect(await rejection(start(gh, HR))).toBe(error)
  })

  it('title is read once per item (not listed)', async () => {
    let reads = 0
    const item = {
      get title(): string {
        reads += 1
        return 'HR-050 - x'
      },
    }
    const { gh } = stub(
      () => Promise.resolve([item]),
      () => Promise.resolve([]),
    )
    await expect(nextFreeId(gh, HR)).resolves.toBe('HR-051')
    expect(reads).toBe(1)
  })
})

describe('item 8: wrong arguments', () => {
  it.each([
    { name: 'null', make: () => null, text: '' },
    { name: 'undefined', make: () => undefined, text: '' },
    { name: "'gh'", make: () => 'gh', text: 'gh' },
    { name: '{}', make: () => ({}), text: '' },
    { name: 'a number (not listed)', make: () => 41, text: '41' },
    { name: 'a function (not listed)', make: () => () => undefined, text: '' },
  ])('gh $name gives the gh message', async ({ make, text }) => {
    await expectRejects(start(make(), HR), TypeError, BAD_GH, text)
  })

  it.each([
    {
      name: 'only listIssues',
      make: (s: ReturnType<typeof spies>) => ({ listIssues: s.listIssues }),
      text: '',
    },
    {
      name: "listIssues: 'x'",
      make: (s: ReturnType<typeof spies>) => ({
        listIssues: 'x',
        listPullRequests: s.listPullRequests,
      }),
      text: 'x',
    },
    {
      name: 'listPullRequests not a function (not listed)',
      make: (s: ReturnType<typeof spies>) => ({
        listIssues: s.listIssues,
        listPullRequests: 'SECRET-PULLS-77',
      }),
      text: 'SECRET-PULLS-77',
    },
    {
      name: 'a getter on listIssues that throws',
      make: (s: ReturnType<typeof spies>) => ({
        get listIssues(): never {
          throw new Error('SECRET-GETTER-11')
        },
        listPullRequests: s.listPullRequests,
      }),
      text: 'SECRET-GETTER-11',
    },
    {
      name: 'a getter on listPullRequests that throws (not listed)',
      make: (s: ReturnType<typeof spies>) => ({
        listIssues: s.listIssues,
        get listPullRequests(): never {
          throw new Error('SECRET-GETTER-12')
        },
      }),
      text: 'SECRET-GETTER-12',
    },
    {
      name: 'a Proxy whose get throws',
      make: (s: ReturnType<typeof spies>) =>
        new Proxy(
          { ...s },
          {
            get(): never {
              throw new Error('SECRET-PROXY-13')
            },
          },
        ),
      text: 'SECRET-PROXY-13',
    },
    {
      name: 'a Proxy whose every trap throws (not listed)',
      make: (s: ReturnType<typeof spies>) => throwingProxy({ ...s }, 'SECRET-PROXY-14'),
      text: 'SECRET-PROXY-14',
    },
    {
      name: 'a revoked Proxy',
      make: (s: ReturnType<typeof spies>) => revokedProxy({ ...s }),
      text: 'revoked',
    },
  ])('gh $name gives the gh message and no list call', async ({ make, text }) => {
    const s = spies()
    await expectRejects(start(make(s), HR), TypeError, BAD_GH, text)
    expect(s.listIssues).not.toHaveBeenCalled()
    expect(s.listPullRequests).not.toHaveBeenCalled()
  })

  it.each([
    { name: 'null', make: () => null, text: '' },
    { name: 'undefined', make: () => undefined, text: '' },
    { name: "'HR'", make: () => 'HR', text: 'HR' },
    {
      name: 'a getter on id that throws',
      make: () => ({
        get id(): never {
          throw new Error('SECRET-CONFIG-21')
        },
      }),
      text: 'SECRET-CONFIG-21',
    },
    {
      name: 'a Proxy whose get throws',
      make: () =>
        new Proxy(
          { id: 'HR' },
          {
            get(): never {
              throw new Error('SECRET-CONFIG-22')
            },
          },
        ),
      text: 'SECRET-CONFIG-22',
    },
    {
      name: 'a Proxy whose every trap throws (not listed)',
      make: () => throwingProxy({ id: 'HR' }, 'SECRET-CONFIG-23'),
      text: 'SECRET-CONFIG-23',
    },
    { name: 'a revoked Proxy', make: () => revokedProxy({ id: 'HR' }), text: 'revoked' },
    { name: 'a number (not listed)', make: () => 42, text: '42' },
  ])('config $name gives the config message and no list call', async ({ make, text }) => {
    const s = spies()
    await expectRejects(start(s, make()), TypeError, BAD_CONFIG, text)
    expect(s.listIssues).not.toHaveBeenCalled()
    expect(s.listPullRequests).not.toHaveBeenCalled()
  })

  it.each([
    { name: "'hr'", id: 'hr', text: 'hr' },
    { name: "'H'", id: 'H', text: 'H' },
    { name: "'ABCDEF'", id: 'ABCDEF', text: 'ABCDEF' },
    { name: "'HR '", id: 'HR ', text: 'HR ' },
    { name: '1', id: 1, text: '1' },
    { name: 'undefined', id: undefined, text: '' },
    { name: "'' (not listed)", id: '', text: '' },
    { name: "' HR' (not listed)", id: ' HR', text: ' HR' },
    { name: "'H1' (not listed)", id: 'H1', text: 'H1' },
    { name: "a String object 'HR' (not listed)", id: new String('HR'), text: 'HR' },
    { name: "'H\\u00c9' (not listed)", id: 'H\u00c9', text: 'H\u00c9' },
  ])('config.id $name gives the id message and no list call', async ({ id, text }) => {
    const s = spies()
    await expectRejects(start(s, { id }), TypeError, BAD_ID, text)
    expect(s.listIssues).not.toHaveBeenCalled()
    expect(s.listPullRequests).not.toHaveBeenCalled()
  })

  it('config {} with no id gives the id message (not listed)', async () => {
    const s = spies()
    await expectRejects(start(s, {}), TypeError, BAD_ID)
    expect(s.listIssues).not.toHaveBeenCalled()
  })

  it('a bad gh and a bad config together give the gh message', async () => {
    await expectRejects(start(null, null), TypeError, BAD_GH)
  })

  it('a bad gh and a config getter that throws give the gh message (not listed)', async () => {
    const config = {
      get id(): never {
        throw new Error('SECRET-BOTH-31')
      },
    }
    await expectRejects(start({}, config), TypeError, BAD_GH, 'SECRET-BOTH-31')
  })

  it('a config that is a string fails the config check, not the id check (not listed)', async () => {
    await expectRejects(start(spies(), 'hr'), TypeError, BAD_CONFIG, 'hr')
  })

  it('a good gh with a bad id gives the id message, not the gh one (not listed)', async () => {
    await expectRejects(start(spies(), { id: 'hr' }), TypeError, BAD_ID, 'hr')
  })
})

describe('item 9: long input stays fast', () => {
  /** 20,000 items with IDs HR-001 to HR-20000, half issues, half PRs, in a mixed order. */
  function many(): { issues: { title: string }[]; pulls: { title: string }[] } {
    const issues: { title: string }[] = []
    const pulls: { title: string }[] = []
    for (let i = 1; i <= 20_000; i += 1) {
      const n = ((i * 7919) % 20_000) + 1
      const item = { title: `${formatTaskId('HR', n)} - task ${n}` }
      if (i % 2 === 0) {
        issues.push(item)
      } else {
        pulls.push(item)
      }
    }
    return { issues, pulls }
  }

  /** Times one nextFreeId call on these lists. */
  async function timed(
    issues: readonly unknown[],
    pulls: readonly unknown[],
  ): Promise<{ result: unknown; took: number }> {
    const { gh } = stub(
      () => Promise.resolve(issues),
      () => Promise.resolve(pulls),
    )
    const begin = performance.now()
    const result = await nextFreeId(gh, HR)
    return { result, took: performance.now() - begin }
  }

  it('the 20,000 IDs hold every number 1 to 20000 once (a check on the input)', () => {
    const { issues, pulls } = many()
    const seen = new Set([...issues, ...pulls].map((item) => item.title))
    expect(seen.size).toBe(20_000)
  })

  it.each([
    {
      name: 'an ID head and a long tail, the highest ID',
      long: `HR-20001 - ${'x'.repeat(1_000_000 - 'HR-20001 - '.length)}`,
      want: 'HR-20002',
    },
    {
      name: 'the prefix, a dash and 999,997 digits',
      long: `HR-${'1'.repeat(1_000_000 - 3)}`,
      want: 'HR-20001',
    },
    {
      name: 'white space then an ID head',
      long: `${' '.repeat(1_000_000 - 'HR-30000 - x'.length)}HR-30000 - x`,
      want: 'HR-30001',
    },
    {
      name: 'the prefix and a dash over and over',
      long: 'HR-'.repeat(1_000_000 / 4) + 'x'.repeat(1_000_000 / 4),
      want: 'HR-20001',
    },
  ])('20,000 IDs and one title of 1,000,000 characters, $name', async ({ long, want }) => {
    expect(long).toHaveLength(1_000_000)
    const { issues, pulls } = many()
    const { result, took } = await timed([...issues, { title: long }], pulls)
    expect(result).toBe(want)
    expect(took).toBeLessThan(1000)
  })

  it('the long title in a PR counts the same (not listed)', async () => {
    const long = `HR-20001 - ${'x'.repeat(1_000_000 - 'HR-20001 - '.length)}`
    const { issues, pulls } = many()
    const { result, took } = await timed(issues, [...pulls, { title: long }])
    expect(result).toBe('HR-20002')
    expect(took).toBeLessThan(1000)
  })
})

describe('item 10: the core barrel', () => {
  it('src/core/index.ts exports nextFreeId, the same function as src/core/next-id.ts', () => {
    expect(typeof core.nextFreeId).toBe('function')
    expect(core.nextFreeId).toBe(nextFreeId)
  })
})
