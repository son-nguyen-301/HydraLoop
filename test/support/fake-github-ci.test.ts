// Acceptance tests for HL-311 item 7: seedCi and getCiState on FakeGitHub. The cases come from
// "The fake" in .hydraloop/specs/HL-311/spec.md.
//
// No test calls GitHub or the network. Every sha is made up, and no test uses a token. The type
// checks run in `npm run typecheck`, not in vitest.
import { describe, expect, expectTypeOf, it } from 'vitest'
import { HydraError } from '../../src/core/errors.js'
import { ciStateOf } from '../../src/core/github/ci.js'
import type { CiCheckRun, CiCommitStatus } from '../../src/core/github/ci.js'
import type { GitHubClient } from '../../src/core/github/client.js'
import type { CheckState } from '../../src/core/github/types.js'
import { FakeGitHub } from './fake-github.js'

const SHA_MESSAGE = 'getCiState: sha must be 40 lower-case hex digits'
/** A marker put in bad input, so a test can check an error does not echo it. */
const PROBE = 'probe7'

/** The nth made-up sha: n in hex, padded to 40 lower-case hex digits. */
function madeUpSha(n: number): string {
  return n.toString(16).padStart(40, '0')
}

const SHA = madeUpSha(0xa1)
const OTHER = madeUpSha(0xb2)

function run(name: string, status: string, conclusion: string | null): CiCheckRun {
  return { name, status, conclusion }
}

function st(context: string, state: string): CiCommitStatus {
  return { context, state }
}

/** The value is this CheckState, frozen, with a frozen failed array. */
function expectState(value: unknown, want: CheckState): void {
  expect(value).toEqual(want)
  expect(Object.isFrozen(value)).toBe(true)
  expect(Object.isFrozen((value as CheckState).failed)).toBe(true)
}

/** A TypeError (not a HydraError) with the sha message, which does not echo the marker. */
function expectShaError(err: unknown): void {
  expect(err).toBeInstanceOf(TypeError)
  expect(err).not.toBeInstanceOf(HydraError)
  expect((err as Error).message).toBe(SHA_MESSAGE)
  expect((err as Error).message.toLowerCase()).not.toContain(PROBE)
}

/** The fake's calls as functions that take anything, past the types. */
interface Loose {
  readonly seedCi: (sha: unknown, ci: unknown) => unknown
  readonly getCiState: (sha: unknown) => unknown
}

function loose(fake: FakeGitHub): Loose {
  return fake as unknown as Loose
}

const BAD_SHAS: [string, unknown][] = [
  ['upper case', SHA.toUpperCase()],
  ['39 characters', SHA.slice(0, 39)],
  ['41 characters', `${SHA}0`],
  ['a non-hex letter g', `g${SHA.slice(1)}`],
  ['the probe padded to 40', PROBE.padEnd(40, '0')],
  ['40 hex digits and a line end', `${SHA}\n`],
  ['empty text', ''],
  ['a number', 12345],
  ['undefined', undefined],
  ['null', null],
  ['a String object', new String(SHA)],
]

describe('item 7: FakeGitHub is still a GitHubClient, with getCiState (npm run typecheck)', () => {
  it('assigns to a GitHubClient', () => {
    const client: GitHubClient = new FakeGitHub()
    expect(typeof client.getCiState).toBe('function')
    expectTypeOf<FakeGitHub>().toExtend<GitHubClient>()
  })

  it('types getCiState on GitHubClient as (sha: string) => Promise<CheckState>', () => {
    expectTypeOf<GitHubClient['getCiState']>().toEqualTypeOf<(sha: string) => Promise<CheckState>>()
    expectTypeOf<FakeGitHub['getCiState']>().parameters.toEqualTypeOf<[sha: string]>()
    expectTypeOf<FakeGitHub['getCiState']>().returns.toEqualTypeOf<Promise<CheckState>>()
  })

  it('takes the seedCi lists as optional read-only arrays', () => {
    type Ci = Parameters<FakeGitHub['seedCi']>[1]
    expectTypeOf<FakeGitHub['seedCi']>().parameter(0).toEqualTypeOf<string>()
    expectTypeOf<{
      check_runs: readonly CiCheckRun[]
      statuses: readonly CiCommitStatus[]
    }>().toExtend<Ci>()
    expectTypeOf<Record<never, never>>().toExtend<Ci>()
  })
})

describe('item 7: seedCi and getCiState on the fake', () => {
  it('gives a frozen none for a sha with no seed', async () => {
    const fake = new FakeGitHub()
    expectState(await fake.getCiState(SHA), { state: 'none', failed: [] })
  })

  it('gives none for a seed with no lists, and for empty lists', async () => {
    const fake = new FakeGitHub()
    fake.seedCi(SHA, {})
    fake.seedCi(OTHER, { check_runs: [], statuses: [] })
    expectState(await fake.getCiState(SHA), { state: 'none', failed: [] })
    expectState(await fake.getCiState(OTHER), { state: 'none', failed: [] })
  })

  it('gives success, pending and failure with the failed names, per sha', async () => {
    const fake = new FakeGitHub()
    const green = madeUpSha(1)
    const waiting = madeUpSha(2)
    const red = madeUpSha(3)
    fake.seedCi(green, {
      check_runs: [run('check (node 20)', 'completed', 'success')],
      statuses: [st('ci/build', 'success')],
    })
    fake.seedCi(waiting, { check_runs: [run('check (node 20)', 'in_progress', null)] })
    fake.seedCi(red, {
      check_runs: [run('check (node 20)', 'completed', 'failure'), run('e2e', 'queued', null)],
      statuses: [st('ci/build', 'error')],
    })
    expectState(await fake.getCiState(green), { state: 'success', failed: [] })
    expectState(await fake.getCiState(waiting), { state: 'pending', failed: [] })
    expectState(await fake.getCiState(red), {
      state: 'failure',
      failed: ['check (node 20)', 'ci/build'],
    })
    expectState(await fake.getCiState(OTHER), { state: 'none', failed: [] })
  })

  it('gives what ciStateOf gives for the seeded lists', async () => {
    const fake = new FakeGitHub()
    const checkRuns = [
      run('a', 'completed', 'neutral'),
      run('b', 'completed', 'stale'),
      run('c', 'waiting', 'success'),
      run('b', 'completed', 'timed_out'),
      run('d', 'completed', null),
    ]
    const statuses = [st('e', 'pending'), st('a', 'failure'), st('f', 'weird')]
    fake.seedCi(SHA, { check_runs: checkRuns, statuses })
    const want = ciStateOf(checkRuns, statuses)
    expect(want).toEqual({ state: 'failure', failed: ['b', 'd', 'a', 'f'] })
    expectState(await fake.getCiState(SHA), want)
  })

  it('replaces an earlier seed for the same sha, lists and all', async () => {
    const fake = new FakeGitHub()
    fake.seedCi(SHA, {
      check_runs: [run('a', 'completed', 'failure')],
      statuses: [st('s', 'error')],
    })
    fake.seedCi(SHA, { statuses: [st('s', 'success')] })
    expectState(await fake.getCiState(SHA), { state: 'success', failed: [] })
    fake.seedCi(SHA, {})
    expectState(await fake.getCiState(SHA), { state: 'none', failed: [] })
  })

  it('keeps a seed per sha: a seed of one sha does not change another', async () => {
    const fake = new FakeGitHub()
    fake.seedCi(SHA, { check_runs: [run('a', 'completed', 'failure')] })
    fake.seedCi(OTHER, { check_runs: [run('b', 'completed', 'success')] })
    expectState(await fake.getCiState(SHA), { state: 'failure', failed: ['a'] })
    expectState(await fake.getCiState(OTHER), { state: 'success', failed: [] })
  })

  it('keeps copies: changing the seeded arrays later does not change the result', async () => {
    const fake = new FakeGitHub()
    const checkRuns: CiCheckRun[] = [run('a', 'completed', 'success')]
    const statuses: CiCommitStatus[] = [st('s', 'success')]
    fake.seedCi(SHA, { check_runs: checkRuns, statuses })
    checkRuns.push(run('late', 'completed', 'failure'))
    statuses.push(st('late-status', 'error'))
    checkRuns[0] = run('a', 'completed', 'failure')
    expectState(await fake.getCiState(SHA), { state: 'success', failed: [] })
    expect(Object.isFrozen(checkRuns)).toBe(false)
  })

  it('gives the same result on each call', async () => {
    const fake = new FakeGitHub()
    fake.seedCi(SHA, { check_runs: [run('a', 'completed', 'cancelled')] })
    const a = await fake.getCiState(SHA)
    const b = await fake.getCiState(SHA)
    expect(a).toEqual(b)
    expectState(b, { state: 'failure', failed: ['a'] })
  })

  it('logs nothing in writes for seedCi or getCiState', async () => {
    const fake = new FakeGitHub()
    fake.seedCi(SHA, { check_runs: [run('a', 'completed', 'failure')] })
    await fake.getCiState(SHA)
    await fake.getCiState(OTHER)
    fake.seedCi(SHA, {})
    expect(fake.writes).toEqual([])
  })

  it.each(BAD_SHAS)('seedCi throws the sha TypeError at once for %s', async (_name, sha) => {
    const fake = new FakeGitHub()
    let thrown: unknown
    try {
      loose(fake).seedCi(sha, { check_runs: [run('a', 'completed', 'failure')] })
    } catch (err) {
      thrown = err
    }
    expectShaError(thrown)
    expect(fake.writes).toEqual([])
    // Nothing was seeded for the good sha either.
    expectState(await fake.getCiState(SHA), { state: 'none', failed: [] })
  })

  it.each(BAD_SHAS)('getCiState rejects with the sha TypeError for %s', async (_name, sha) => {
    const fake = new FakeGitHub()
    let result: unknown
    expect(() => {
      result = loose(fake).getCiState(sha)
    }).not.toThrow()
    expect(result).toBeInstanceOf(Promise)
    const outcome = await (result as Promise<unknown>).then(
      () => ({ resolved: true as const, err: undefined }),
      (err: unknown) => ({ resolved: false as const, err }),
    )
    expect(outcome.resolved).toBe(false)
    expectShaError(outcome.err)
    expect(fake.writes).toEqual([])
  })
})
