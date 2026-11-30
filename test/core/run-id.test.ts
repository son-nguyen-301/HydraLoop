// Acceptance tests for HL-107 items 1, 2 and 3: the run ID format, the
// HYDRALOOP_RUN_ID override and one ID per process. The cases come from
// .hydraloop/specs/HL-107/spec.md and design.md ("The run ID").
//
// newRunId and resolveRunId get a fixed clock, fixed bytes and a plain env.
// runId keeps state in its module, so each runId test loads a fresh copy and
// sets and restores process.env.HYDRALOOP_RUN_ID.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Env } from '../../src/core/env.js'
import { HydraError } from '../../src/core/errors.js'
import { isRunId } from '../../src/core/markers/index.js'
import { RUN_ID_ENV, newRunId, resolveRunId } from '../../src/core/run-id.js'
import type { NewRunIdOptions } from '../../src/core/run-id.js'

const KEY = 'HYDRALOOP_RUN_ID'
const FORMAT = /^\d{8}-\d{4}-[0-9a-f]{4}$/
const BAD_DATE = 'run ID clock gave no valid date'
const BAD_BYTES = 'run ID random source gave too few bytes'
const BAD_ENV =
  'HYDRALOOP_RUN_ID is not a valid run ID: use 1 to 64 of A-Z a-z 0-9 . _ -, starting with a letter or digit, and not "legacy"'

/** A fixed clock and fixed bytes, and the ID they give. */
const FIXED: NewRunIdOptions = {
  now: () => new Date('2026-11-30T09:41:07.123Z'),
  randomBytes: () => Uint8Array.of(0x35, 0x9f),
}
const FIXED_ID = '20261130-0941-359f'

/** An object that looks like a Date but is not one. */
const DATE_LIKE: unknown = {
  getTime: (): number => 0,
  getUTCFullYear: (): number => 2026,
  toISOString: (): string => '2026-11-30T09:41:07.000Z',
}

/** A Date in UTC with the given year, set so years under 100 stay as given. */
function utcDate(year: number, month = 0, day = 1, hour = 0, minute = 0): Date {
  const date = new Date(0)
  date.setUTCFullYear(year, month, day)
  date.setUTCHours(hour, minute, 0, 0)
  return date
}

/** The YYYYMMDD-HHMM part for a date, in UTC. */
function stamp(date: Date): string {
  return date.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-')
}

/** Calls fn and gives what it threw. Fails when it does not throw. */
function thrown(fn: () => unknown): unknown {
  try {
    fn()
  } catch (error) {
    return error
  }
  throw new Error('expected a throw')
}

/** The call throws a TypeError with exactly this message. */
function expectTypeError(fn: () => unknown, message: string): void {
  const error = thrown(fn)
  expect(error).toBeInstanceOf(TypeError)
  expect((error as TypeError).message).toBe(message)
}

/** The call throws HydraError CONFIG_INVALID with the fixed message. */
function expectBadEnv(fn: () => unknown): void {
  const error = thrown(fn)
  expect(error).toBeInstanceOf(HydraError)
  expect((error as HydraError).code).toBe('CONFIG_INVALID')
  expect((error as HydraError).exitCode).toBe(20)
  expect((error as HydraError).message).toBe(BAD_ENV)
}

describe('item 1: the format', () => {
  it('a fixed clock and fixed bytes give the exact ID', () => {
    expect(newRunId(FIXED)).toBe(FIXED_ID)
  })

  it.each([
    ['zero padded', utcDate(2026, 0, 2, 3, 4), [0x00, 0x0a], '20260102-0304-000a'],
    ['lower-case hex', utcDate(2026, 11, 31, 23, 59), [0xab, 0xcd], '20261231-2359-abcd'],
    ['all ones', utcDate(2026, 5, 15, 12, 0), [0xff, 0xff], '20260615-1200-ffff'],
    ['all zeros', utcDate(2026, 5, 15, 0, 0), [0x00, 0x00], '20260615-0000-0000'],
    ['year 1000', utcDate(1000, 0, 1, 0, 0), [0x01, 0x02], '10000101-0000-0102'],
    ['year 9999', utcDate(9999, 11, 31, 23, 59), [0x10, 0x20], '99991231-2359-1020'],
  ] as const)('%s', (_name, date, bytes, want) => {
    expect(newRunId({ now: () => date, randomBytes: () => Uint8Array.from(bytes) })).toBe(want)
  })

  it('the date and the time are UTC', () => {
    // 23:30 at -05:00 is 04:30 the next day in UTC.
    const date = new Date('2026-11-30T23:30:00-05:00')
    expect(newRunId({ now: () => date, randomBytes: () => Uint8Array.of(1, 2) })).toBe(
      '20261201-0430-0102',
    )
  })

  it.each(['America/New_York', 'Asia/Kolkata', 'Pacific/Kiritimati'])(
    'the ID is UTC when the local time zone is %s',
    (zone) => {
      const saved = process.env.TZ
      process.env.TZ = zone
      try {
        const date = new Date('2026-11-30T23:30:00Z')
        expect(date.getHours() * 60 + date.getMinutes()).not.toBe(23 * 60 + 30)
        expect(newRunId({ now: () => date, randomBytes: () => Uint8Array.of(1, 2) })).toBe(
          '20261130-2330-0102',
        )
      } finally {
        if (saved === undefined) {
          delete process.env.TZ
        } else {
          process.env.TZ = saved
        }
      }
    },
  )

  it('takes the first 2 bytes when the source gives more', () => {
    const randomBytes = (): Uint8Array => Uint8Array.of(0x12, 0x34, 0x56, 0x78)
    expect(newRunId({ now: FIXED.now, randomBytes })).toBe('20261130-0941-1234')
  })

  it('a Buffer counts as bytes', () => {
    const randomBytes = (): Uint8Array => Buffer.from([0x35, 0x9f])
    expect(newRunId({ now: FIXED.now, randomBytes })).toBe(FIXED_ID)
  })

  it('reads the clock once and asks for 2 random bytes', () => {
    let clockCalls = 0
    const sizes: number[] = []
    const id = newRunId({
      now: () => {
        clockCalls += 1
        return new Date('2026-11-30T09:41:07.123Z')
      },
      randomBytes: (size) => {
        sizes.push(size)
        return Uint8Array.of(0x35, 0x9f)
      },
    })
    expect(id).toBe(FIXED_ID)
    expect(clockCalls).toBe(1)
    expect(sizes).toEqual([2])
  })

  it('the real clock and random source give an ID of the format that passes isRunId', () => {
    const before = new Date()
    const id = newRunId()
    const after = new Date()
    expect(id).toMatch(FORMAT)
    expect(isRunId(id)).toBe(true)
    expect([stamp(before), stamp(after)]).toContain(id.slice(0, 13))
  })

  it('the real random source gives different IDs', () => {
    const ids = new Set<string>()
    for (let i = 0; i < 20; i += 1) {
      const id = newRunId({ now: FIXED.now })
      expect(id).toMatch(FORMAT)
      expect(id.slice(0, 14)).toBe('20261130-0941-')
      ids.add(id)
    }
    expect(ids.size).toBeGreaterThan(1)
  })

  it('a fixed clock with the real random source, and the reverse, both work', () => {
    expect(newRunId({ now: FIXED.now })).toMatch(/^20261130-0941-[0-9a-f]{4}$/)
    const id = newRunId({ randomBytes: FIXED.randomBytes })
    expect(id).toMatch(/^\d{8}-\d{4}-359f$/)
    expect(isRunId(id)).toBe(true)
  })

  it.each([
    ['an invalid Date', new Date(NaN)],
    ['a Date from bad text', new Date('not a date')],
    ['a string', '2026-11-30T09:41:07Z'],
    ['a number', Date.UTC(2026, 10, 30)],
    ['null', null],
    ['undefined', undefined],
    ['an empty object', {}],
    ['a Date-like object', DATE_LIKE],
    ['year 999', utcDate(999, 11, 31, 23, 59)],
    ['year 10000', utcDate(10000, 0, 1, 0, 0)],
    ['year 0', utcDate(0)],
    ['year -1', utcDate(-1)],
    ['year 99', utcDate(99)],
  ] as const)(
    'a clock that gives %s throws TypeError(run ID clock gave no valid date)',
    (_name, value) => {
      const now = (): Date => value as Date
      expectTypeError(() => newRunId({ now, randomBytes: FIXED.randomBytes }), BAD_DATE)
    },
  )

  it.each([
    ['no bytes', new Uint8Array(0)],
    ['one byte', Uint8Array.of(0x35)],
    ['a plain array', [0x35, 0x9f]],
    ['a string', '359f'],
    ['null', null],
    ['undefined', undefined],
    ['an ArrayBuffer', new ArrayBuffer(2)],
    ['a Uint16Array', Uint16Array.of(0x35, 0x9f)],
    ['an Int8Array', Int8Array.of(0x35, 0x1f)],
    ['a Uint8ClampedArray', Uint8ClampedArray.of(0x35, 0x9f)],
  ] as const)(
    'a random source that gives %s throws TypeError(run ID random source gave too few bytes)',
    (_name, value) => {
      const randomBytes = (): Uint8Array => value as unknown as Uint8Array
      expectTypeError(() => newRunId({ now: FIXED.now, randomBytes }), BAD_BYTES)
    },
  )
})

describe('item 2: the env override', () => {
  it('RUN_ID_ENV is HYDRALOOP_RUN_ID', () => {
    expect(RUN_ID_ENV).toBe(KEY)
  })

  it.each([
    '20261130-ab12',
    '20261130-0941-359f',
    'a',
    'Z',
    '7',
    'a'.repeat(64),
    'my.run_1-x',
    'MixedCase.Run',
    'legacy2',
    'legacy-1',
    'x-',
    'x.',
  ])('%s is returned as is', (value) => {
    expect(resolveRunId({ [KEY]: value }, FIXED)).toBe(value)
  })

  it.each([
    [' 20261130-ab12 ', '20261130-ab12'],
    ['  20261130-0941-359f\n', '20261130-0941-359f'],
    ['\t20261130-ab12\r\n', '20261130-ab12'],
    ['\n\n20261130-0941-359f  ', '20261130-0941-359f'],
    [' run-1 ', 'run-1'],
  ])('%j is returned trimmed', (value, want) => {
    expect(resolveRunId({ [KEY]: value }, FIXED)).toBe(want)
  })

  it.each([
    ['no key', {}],
    ['undefined', { [KEY]: undefined }],
    ['empty', { [KEY]: '' }],
    ['only spaces', { [KEY]: '   ' }],
    ['only a tab', { [KEY]: '\t' }],
    ['only line breaks', { [KEY]: '\n\r\n' }],
    ['spaces and line breaks', { [KEY]: ' \n \n ' }],
    ['other keys only', { PATH: '/usr/bin', HYDRALOOP_LOCAL: 'true' }],
    ['a lower-case key', { hydraloop_run_id: '20261130-ab12' }],
    ['a key with a space', { ' HYDRALOOP_RUN_ID': '20261130-ab12' }],
  ] as const)('%s gives a new ID', (_name, env) => {
    expect(resolveRunId(env as Env, FIXED)).toBe(FIXED_ID)
  })

  it.each([
    ['a number', 20261130],
    ['true', true],
    ['null', null],
    ['an object with a good toString', { toString: () => '20261130-ab12' }],
    ['an array', ['20261130-ab12']],
    ['a String object', new String('20261130-ab12')],
    ['a bad number', -1],
    ['an object with a bad toString', { toString: () => 'legacy' }],
  ] as const)('a value that is %s is not a string and gives a new ID', (_name, value) => {
    const env = { [KEY]: value } as unknown as Env
    expect(resolveRunId(env, FIXED)).toBe(FIXED_ID)
  })

  it.each(['20261130-ab12', 'legacy', 'a b', ''])(
    'an inherited key %j does not count and gives a new ID',
    (value) => {
      const env = Object.create({ [KEY]: value }) as Env
      expect(env[KEY]).toBe(value)
      expect(resolveRunId(env, FIXED)).toBe(FIXED_ID)
    },
  )

  it('an env with no prototype works', () => {
    const env = Object.create(null) as Record<string, string>
    expect(resolveRunId(env, FIXED)).toBe(FIXED_ID)
    env[KEY] = '20261130-ab12'
    expect(resolveRunId(env, FIXED)).toBe('20261130-ab12')
    env[KEY] = 'legacy'
    expectBadEnv(() => resolveRunId(env, FIXED))
  })

  it('reads the env and does not change it', () => {
    const env = Object.freeze({ [KEY]: ' 20261130-ab12 ' })
    expect(resolveRunId(env, FIXED)).toBe('20261130-ab12')
    expect(env).toStrictEqual({ [KEY]: ' 20261130-ab12 ' })
    const empty: Env = Object.freeze({})
    expect(resolveRunId(empty, FIXED)).toBe(FIXED_ID)
    expect(Object.keys(empty)).toEqual([])
  })

  it('a new ID with no options has the format', () => {
    const id = resolveRunId({})
    expect(id).toMatch(FORMAT)
    expect(isRunId(id)).toBe(true)
  })

  it.each([
    ['two lines', 'run1\nrun2'],
    ['two lines with CR LF', '20261130-ab12\r\n20261130-cd34'],
    ['65 characters', 'a'.repeat(65)],
    ['65 characters after the trim', ` ${'b'.repeat(65)} `],
    ['a space inside', '20261130 ab12'],
    ['a tab inside', '20261130\tab12'],
    ['a leading dot', '.run'],
    ['a leading dash', '-run'],
    ['a leading underscore', '_run'],
    ['a leading <', '<run'],
    ['an HTML comment', '<!-- x -->'],
    ['a comment end', 'run-->'],
    ['an equals sign', 'run=1'],
    ['a quote', 'run"1'],
    ['a slash', 'run/1'],
    ['a colon', 'run:1'],
    ['a non-ASCII letter first', 'érun'],
    ['a non-ASCII letter inside', 'résumé'],
    ['a full-width digit', '２０２６'],
    ['a NUL', 'run\u0000'],
    ['legacy', 'legacy'],
    ['LEGACY', 'LEGACY'],
    ['Legacy', 'Legacy'],
    ['lEgAcY', 'lEgAcY'],
    ['legacy with spaces', '  legacy  '],
    ['legacy with a line break', 'legacy\n'],
  ])('%s throws CONFIG_INVALID with the fixed message', (_name, value) => {
    expectBadEnv(() => resolveRunId({ [KEY]: value }, FIXED))
  })

  it('the message never holds the value', () => {
    for (const value of [
      'SECRET-VALUE '.repeat(20),
      'not-a-token-value x',
      '<script>alert(1)</script>',
      'line one\nline two',
      'x'.repeat(10000),
    ]) {
      const error = thrown(() => resolveRunId({ [KEY]: value }, FIXED)) as HydraError
      expect(error.message).toBe(BAD_ENV)
      expect(error.message).not.toContain(value.trim())
    }
  })

  describe('with no env given', () => {
    let saved: string | undefined

    beforeEach(() => {
      saved = process.env[KEY]
    })

    afterEach(() => {
      if (saved === undefined) {
        delete process.env[KEY]
      } else {
        process.env[KEY] = saved
      }
    })

    it('reads process.env', () => {
      process.env[KEY] = ' 20261130-ab12 '
      expect(resolveRunId()).toBe('20261130-ab12')
      process.env[KEY] = 'legacy'
      expectBadEnv(() => resolveRunId())
      delete process.env[KEY]
      expect(resolveRunId(undefined, FIXED)).toBe(FIXED_ID)
    })

    it('a given env wins over process.env', () => {
      process.env[KEY] = 'legacy'
      expect(resolveRunId({}, FIXED)).toBe(FIXED_ID)
      expect(resolveRunId({ [KEY]: '20261130-cd34' }, FIXED)).toBe('20261130-cd34')
    })
  })
})

describe('item 3: one ID per process', () => {
  type RunIdModule = typeof import('../../src/core/run-id.js')

  let saved: string | undefined

  /** A fresh copy of the module, so runId has no ID kept yet. */
  async function fresh(): Promise<RunIdModule> {
    vi.resetModules()
    return import('../../src/core/run-id.js')
  }

  /** The call throws a CONFIG_INVALID error with the fixed message. The class comes from a fresh module. */
  function expectFreshBadEnv(fn: () => unknown): void {
    const error = thrown(fn)
    expect(error).toBeInstanceOf(Error)
    expect((error as HydraError).name).toBe('HydraError')
    expect((error as HydraError).code).toBe('CONFIG_INVALID')
    expect((error as HydraError).message).toBe(BAD_ENV)
  }

  beforeEach(() => {
    saved = process.env[KEY]
    delete process.env[KEY]
  })

  afterEach(() => {
    if (saved === undefined) {
      delete process.env[KEY]
    } else {
      process.env[KEY] = saved
    }
  })

  it('gives the same new ID on every call when HYDRALOOP_RUN_ID is unset', async () => {
    const { runId } = await fresh()
    const first = runId()
    expect(first).toMatch(FORMAT)
    expect(isRunId(first)).toBe(true)
    for (let i = 0; i < 5; i += 1) {
      expect(runId()).toBe(first)
    }
  })

  it('never writes process.env', async () => {
    const { runId } = await fresh()
    runId()
    runId()
    expect(Object.prototype.hasOwnProperty.call(process.env, KEY)).toBe(false)
  })

  it.each([
    ['20261130-ab12', '20261130-ab12'],
    ['20261130-0941-359f', '20261130-0941-359f'],
    ['  20261130-ab12\n', '20261130-ab12'],
  ])('gives HYDRALOOP_RUN_ID=%j when it is set before the first call', async (value, want) => {
    process.env[KEY] = value
    const { runId } = await fresh()
    expect(runId()).toBe(want)
    expect(runId()).toBe(want)
    expect(process.env[KEY]).toBe(value)
  })

  it('keeps the first ID when HYDRALOOP_RUN_ID changes later', async () => {
    process.env[KEY] = '20261130-ab12'
    const { runId } = await fresh()
    expect(runId()).toBe('20261130-ab12')
    process.env[KEY] = '20261130-cd34'
    expect(runId()).toBe('20261130-ab12')
    process.env[KEY] = 'legacy'
    expect(runId()).toBe('20261130-ab12')
    delete process.env[KEY]
    expect(runId()).toBe('20261130-ab12')
  })

  it('keeps a new ID when HYDRALOOP_RUN_ID is set later', async () => {
    const { runId } = await fresh()
    const first = runId()
    process.env[KEY] = '20261130-ab12'
    expect(runId()).toBe(first)
  })

  it('a first call that throws keeps nothing, and a later call with a good env works', async () => {
    process.env[KEY] = 'legacy'
    const { runId } = await fresh()
    expectFreshBadEnv(() => runId())
    expectFreshBadEnv(() => runId())
    process.env[KEY] = '20261130-ab12'
    expect(runId()).toBe('20261130-ab12')
    process.env[KEY] = 'legacy'
    expect(runId()).toBe('20261130-ab12')
  })

  it('a first call that throws, then an unset env, gives one new ID', async () => {
    process.env[KEY] = 'two\nlines'
    const { runId } = await fresh()
    expectFreshBadEnv(() => runId())
    delete process.env[KEY]
    const id = runId()
    expect(id).toMatch(FORMAT)
    expect(runId()).toBe(id)
  })

  it('a fresh module gives the env ID again', async () => {
    process.env[KEY] = '20261130-ab12'
    const one = await fresh()
    expect(one.runId()).toBe('20261130-ab12')
    process.env[KEY] = '20261130-cd34'
    const two = await fresh()
    expect(two.runId()).toBe('20261130-cd34')
    expect(one.runId()).toBe('20261130-ab12')
  })
})
