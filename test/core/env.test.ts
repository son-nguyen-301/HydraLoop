// Acceptance tests for HL-207 items 5, 6 and the CLOUD_SIGNALS part of 10:
// the env check that tells a cloud run from a local run. The cases come from
// .hydraloop/specs/HL-207/spec.md and design.md ("The env check").
//
// No test reads process.env. Every call passes its own env, so the tests give
// the same result in a cloud session, in CI and on a laptop.
import { describe, expect, it } from 'vitest'
import { CLOUD_SIGNALS, LOCAL_OVERRIDE, isCloudRun, runPlace } from '../../src/core/env.js'
import type { CloudSignal, Env, RunPlace } from '../../src/core/env.js'

const SIGNALS = ['CLAUDE_CODE_REMOTE', 'GITHUB_ACTIONS'] as const
const KEYS = [...SIGNALS, 'HYDRALOOP_LOCAL'] as const

// Values that count as true: trimmed, any case.
const TRUE_VALUES = ['true', 'TRUE', ' True ', 'tRuE', '  true  ']

// Values that do not count. Unset (no key) is tested on its own.
const NOT_TRUE_VALUES: (string | undefined)[] = [
  undefined,
  '',
  '  ',
  'false',
  'FALSE',
  '1',
  '0',
  'yes',
  'on',
  't',
  'truee',
  'ttrue',
  'true1',
  '"true"',
  'true\n1',
  '1\ntrue',
  'true\nfalse',
]

const show = (value: string | undefined): string => JSON.stringify(value) ?? 'undefined'

const LOCAL: RunPlace = { cloud: false, reason: null }
const FORCED: RunPlace = { cloud: false, reason: 'HYDRALOOP_LOCAL' }
const cloud = (reason: string): RunPlace => ({ cloud: true, reason })

/** Checks runPlace and that isCloudRun agrees with it. */
function expectPlace(env: Env, place: RunPlace): void {
  expect(runPlace(env)).toStrictEqual(place)
  expect(isCloudRun(env)).toBe(place.cloud)
}

describe('item 5: the value rule', () => {
  describe.each(SIGNALS)('signal %s', (name) => {
    it.each(TRUE_VALUES.map((value) => [show(value), value] as const))(
      '%s counts as true',
      (_shown, value) => {
        expectPlace({ [name]: value }, cloud(name))
      },
    )

    it.each(NOT_TRUE_VALUES.map((value) => [show(value), value] as const))(
      '%s does not count',
      (_shown, value) => {
        expectPlace({ [name]: value }, LOCAL)
      },
    )
  })

  it('unset does not count', () => {
    expectPlace({}, LOCAL)
    expectPlace({ PATH: '/usr/bin', HOME: '/home/son' }, LOCAL)
  })

  describe('HYDRALOOP_LOCAL', () => {
    it.each(TRUE_VALUES.map((value) => [show(value), value] as const))(
      '%s counts as true, with and with no signal',
      (_shown, value) => {
        expectPlace({ HYDRALOOP_LOCAL: value }, FORCED)
        expectPlace({ CLAUDE_CODE_REMOTE: 'true', HYDRALOOP_LOCAL: value }, FORCED)
        expectPlace({ GITHUB_ACTIONS: 'true', HYDRALOOP_LOCAL: value }, FORCED)
      },
    )

    it.each(NOT_TRUE_VALUES.map((value) => [show(value), value] as const))(
      '%s does not count, with and with no signal',
      (_shown, value) => {
        expectPlace({ HYDRALOOP_LOCAL: value }, LOCAL)
        expectPlace(
          { CLAUDE_CODE_REMOTE: 'true', HYDRALOOP_LOCAL: value },
          cloud('CLAUDE_CODE_REMOTE'),
        )
        expectPlace({ GITHUB_ACTIONS: 'true', HYDRALOOP_LOCAL: value }, cloud('GITHUB_ACTIONS'))
      },
    )
  })

  it('a signal that is not true does not hide the next one', () => {
    expectPlace({ CLAUDE_CODE_REMOTE: 'false', GITHUB_ACTIONS: 'true' }, cloud('GITHUB_ACTIONS'))
    expectPlace({ CLAUDE_CODE_REMOTE: '', GITHUB_ACTIONS: ' TRUE ' }, cloud('GITHUB_ACTIONS'))
    expectPlace({ CLAUDE_CODE_REMOTE: '1', GITHUB_ACTIONS: 'yes' }, LOCAL)
  })

  it('CLAUDE_CODE_REMOTE_SESSION_ID=true alone is not a cloud run', () => {
    expectPlace({ CLAUDE_CODE_REMOTE_SESSION_ID: 'true' }, LOCAL)
  })

  it('only the exact key names count', () => {
    for (const name of [
      'CLAUDE_CODE_REMOTE_SESSION_ID',
      'CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE',
      'CLAUDE_CODE_REMOTE_X',
      'claude_code_remote',
      'Claude_Code_Remote',
      ' CLAUDE_CODE_REMOTE',
      'CLAUDE_CODE',
      'GITHUB_ACTIONS_RUNNER',
      'GITHUB_ACTION',
      'github_actions',
      'CI',
    ]) {
      expectPlace({ [name]: 'true' }, LOCAL)
    }
    expectPlace(
      { hydraloop_local: 'true', CLAUDE_CODE_REMOTE: 'true' },
      cloud('CLAUDE_CODE_REMOTE'),
    )
    expectPlace({ HYDRALOOP_LOCAL_X: 'true', GITHUB_ACTIONS: 'true' }, cloud('GITHUB_ACTIONS'))
  })

  it.each(KEYS)('%s on the prototype of the env does not count', (name) => {
    const env = Object.create({ [name]: 'true' }) as Env
    expect(env[name]).toBe('true')
    expectPlace(env, LOCAL)
  })

  it('a prototype HYDRALOOP_LOCAL does not undo an own signal', () => {
    const env = Object.create({ HYDRALOOP_LOCAL: 'true' }) as Record<string, string>
    env.CLAUDE_CODE_REMOTE = 'true'
    expectPlace(env, cloud('CLAUDE_CODE_REMOTE'))
  })

  it('an env with no prototype works', () => {
    const env = Object.create(null) as Record<string, string>
    expectPlace(env, LOCAL)
    env.GITHUB_ACTIONS = 'true'
    expectPlace(env, cloud('GITHUB_ACTIONS'))
    env.HYDRALOOP_LOCAL = 'true'
    expectPlace(env, FORCED)
  })
})

describe('item 6: runPlace', () => {
  it('no key gives a plain local run', () => {
    expectPlace({}, LOCAL)
  })

  it.each(SIGNALS)('%s=true gives a cloud run with that reason', (name) => {
    expectPlace({ [name]: 'true' }, cloud(name))
  })

  it('both signals give CLAUDE_CODE_REMOTE', () => {
    expectPlace({ CLAUDE_CODE_REMOTE: 'true', GITHUB_ACTIONS: 'true' }, cloud('CLAUDE_CODE_REMOTE'))
    expectPlace({ GITHUB_ACTIONS: 'true', CLAUDE_CODE_REMOTE: 'true' }, cloud('CLAUDE_CODE_REMOTE'))
  })

  it('GITHUB_ACTIONS alone gives GITHUB_ACTIONS', () => {
    expectPlace({ GITHUB_ACTIONS: 'true' }, cloud('GITHUB_ACTIONS'))
  })

  it('HYDRALOOP_LOCAL=true gives a forced local run with no signal, with one and with both', () => {
    expectPlace({ HYDRALOOP_LOCAL: 'true' }, FORCED)
    expectPlace({ HYDRALOOP_LOCAL: 'true', CLAUDE_CODE_REMOTE: 'true' }, FORCED)
    expectPlace({ HYDRALOOP_LOCAL: 'true', GITHUB_ACTIONS: 'true' }, FORCED)
    expectPlace(
      { HYDRALOOP_LOCAL: 'true', CLAUDE_CODE_REMOTE: 'true', GITHUB_ACTIONS: 'true' },
      FORCED,
    )
  })

  it('the result has only cloud and reason', () => {
    for (const env of [{}, { GITHUB_ACTIONS: 'true' }, { HYDRALOOP_LOCAL: 'true' }]) {
      expect(Object.keys(runPlace(env)).sort()).toEqual(['cloud', 'reason'])
    }
  })

  it('isCloudRun equals runPlace(env).cloud in every case', () => {
    const values = [...TRUE_VALUES, ...NOT_TRUE_VALUES]
    let count = 0
    for (const remote of values) {
      for (const actions of values) {
        for (const local of ['true', 'false', undefined]) {
          const env: Env = {
            CLAUDE_CODE_REMOTE: remote,
            GITHUB_ACTIONS: actions,
            HYDRALOOP_LOCAL: local,
          }
          expect(isCloudRun(env)).toBe(runPlace(env).cloud)
          count += 1
        }
      }
    }
    expect(count).toBe(values.length * values.length * 3)
  })

  it('reads the env and does not change it', () => {
    const env = Object.freeze({ CLAUDE_CODE_REMOTE: ' TRUE ', HYDRALOOP_LOCAL: 'no' })
    expectPlace(env, cloud('CLAUDE_CODE_REMOTE'))
    expect(env).toStrictEqual({ CLAUDE_CODE_REMOTE: ' TRUE ', HYDRALOOP_LOCAL: 'no' })
  })

  it('the reason is the key name, not its raw value', () => {
    expect(runPlace({ CLAUDE_CODE_REMOTE: ' True ' }).reason).toBe('CLAUDE_CODE_REMOTE')
    expect(runPlace({ HYDRALOOP_LOCAL: 'TRUE' }).reason).toBe('HYDRALOOP_LOCAL')
  })
})

describe('item 10: CLOUD_SIGNALS and LOCAL_OVERRIDE', () => {
  it('lists the two signals in order', () => {
    expect(CLOUD_SIGNALS.map((signal) => signal.name)).toEqual([
      'CLAUDE_CODE_REMOTE',
      'GITHUB_ACTIONS',
    ])
    expect(CLOUD_SIGNALS).toEqual([
      { name: 'CLAUDE_CODE_REMOTE', what: 'a Claude Code cloud session' },
      { name: 'GITHUB_ACTIONS', what: 'a GitHub Actions job' },
    ])
    for (const signal of CLOUD_SIGNALS) {
      expect(Object.keys(signal).sort()).toEqual(['name', 'what'])
    }
  })

  it('is deep frozen', () => {
    expect(Object.isFrozen(CLOUD_SIGNALS)).toBe(true)
    for (const signal of CLOUD_SIGNALS) {
      expect(Object.isFrozen(signal)).toBe(true)
    }
    const list = CLOUD_SIGNALS as CloudSignal[]
    expect(() => list.push({ name: 'CI', what: 'any CI' })).toThrow(TypeError)
    expect(() => {
      ;(list[0] as { name: string }).name = 'CI'
    }).toThrow(TypeError)
    expect(() => {
      list[1] = { name: 'CI', what: 'any CI' }
    }).toThrow(TypeError)
    expect(CLOUD_SIGNALS.map((signal) => signal.name)).toEqual([
      'CLAUDE_CODE_REMOTE',
      'GITHUB_ACTIONS',
    ])
    expect(runPlace({ CI: 'true' })).toStrictEqual(LOCAL)
  })

  it('each signal in the list makes a cloud run', () => {
    for (const signal of CLOUD_SIGNALS) {
      expectPlace({ [signal.name]: 'true' }, cloud(signal.name))
    }
  })

  it('LOCAL_OVERRIDE is HYDRALOOP_LOCAL', () => {
    expect(LOCAL_OVERRIDE).toBe('HYDRALOOP_LOCAL')
    expectPlace({ [LOCAL_OVERRIDE]: 'true', CLAUDE_CODE_REMOTE: 'true' }, FORCED)
  })
})
