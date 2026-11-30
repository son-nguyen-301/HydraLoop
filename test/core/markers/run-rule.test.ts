// Acceptance tests for HL-107 item 5: the marker run rule, exported as
// isRunId, from .hydraloop/specs/HL-107/spec.md and design.md ("The parts").
//
// isRunId is the rule writeMarker and parseMarkers use for run. These tests
// check that the three agree on every sample, so the rule did not change.
import { describe, expect, it } from 'vitest'
import {
  encodeMarkerValue,
  isRunId,
  parseMarkers,
  writeMarker,
} from '../../../src/core/markers/index.js'

const AT = '2026-11-30T04:12:00Z'

/** Text that passes the run rule. */
const GOOD = [
  'a',
  'Z',
  '7',
  '20261130-0941-359f',
  '20261130-ab12',
  'legacy',
  'LEGACY',
  'a.b_c-d',
  'x-',
  'x.',
  'x_',
  '0..',
  'a'.repeat(64),
  `9${'-'.repeat(63)}`,
]

/** Text that breaks the run rule. */
const BAD = [
  '',
  'a'.repeat(65),
  '.a',
  '-a',
  '_a',
  '.',
  '-',
  'a b',
  ' a',
  'a ',
  'a\n',
  '\na',
  'a\nb',
  'a\tb',
  'éa',
  'aé',
  '１',
  'a/b',
  'a:b',
  'a=b',
  'a"b',
  'a+b',
  'a@b',
  '<a',
  'a-->',
  'a\u0000',
]

describe('item 5: isRunId', () => {
  it('is exported as a function', () => {
    expect(typeof isRunId).toBe('function')
  })

  it.each(GOOD.map((value) => [JSON.stringify(value), value] as const))(
    '%s is a run',
    (_shown, value) => {
      expect(isRunId(value)).toBe(true)
    },
  )

  it.each(BAD.map((value) => [JSON.stringify(value), value] as const))(
    '%s is not a run',
    (_shown, value) => {
      expect(isRunId(value)).toBe(false)
    },
  )

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a number', 20261130],
    ['a bigint', 20261130n],
    ['true', true],
    ['a symbol', Symbol('20261130-ab12')],
    ['an object', { run: '20261130-ab12' }],
    ['an object with a good toString', { toString: () => '20261130-ab12' }],
    ['an array', ['20261130-ab12']],
    ['a String object', new String('20261130-ab12')],
    ['a function', () => '20261130-ab12'],
    ['an object with no prototype', Object.create(null) as unknown],
  ] as const)('%s is not a run', (_name, value) => {
    expect(isRunId(value)).toBe(false)
  })

  it('narrows unknown to string', () => {
    const value: unknown = '20261130-ab12'
    if (!isRunId(value)) {
      throw new Error('expected a run')
    }
    const text: string = value
    expect(text.length).toBe(13)
  })
})

describe('item 5: writeMarker and parseMarkers keep the same rule', () => {
  const ALL = [...GOOD, ...BAD].map((value) => [JSON.stringify(value), value] as const)

  it.each(ALL)('writeMarker takes run %s only when isRunId does', (_shown, run) => {
    if (isRunId(run)) {
      expect(writeMarker('claim', { run, at: AT })).toBe(
        `<!-- hydraloop:claim run=${encodeMarkerValue(run)} at=${AT} -->`,
      )
    } else {
      expect(() => writeMarker('claim', { run, at: AT })).toThrow(
        new TypeError('claim marker field run is not valid'),
      )
    }
  })

  it.each(ALL)(
    'parseMarkers keeps a hydraloop marker with run %s only when isRunId does',
    (_shown, run) => {
      const text = `<!-- hydraloop:claim run=${encodeMarkerValue(run)} at=${AT} -->`
      const markers = parseMarkers(text)
      if (isRunId(run)) {
        expect(markers).toEqual([{ kind: 'claim', run, at: AT }])
      } else {
        expect(markers).toEqual([])
      }
    },
  )

  it.each(ALL)('an old marker with run %s keeps it only when isRunId does', (_shown, run) => {
    const text = `<!-- hk-loop:claim run=${encodeMarkerValue(run)} -->`
    const markers = parseMarkers(text)
    expect(markers).toEqual([{ kind: 'claim', run: isRunId(run) ? run : 'legacy', legacy: true }])
  })

  it('every generated-style run ID passes all three', () => {
    for (const run of ['20261130-0941-359f', '20260102-0304-000a', '99991231-2359-ffff']) {
      expect(isRunId(run)).toBe(true)
      const text = writeMarker('claim', { run, at: AT })
      expect(parseMarkers(text)).toEqual([{ kind: 'claim', run, at: AT }])
    }
  })
})
