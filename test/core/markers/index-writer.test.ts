// Acceptance tests for HL-210 item 4: the errors writeMarker throws, from
// .hydraloop/specs/HL-210/spec.md and design.md ("The writer").
//
// Each error is a TypeError with a fixed message that names only the kind and
// field from the table, never a value.
import { describe, expect, it } from 'vitest'
import { parseMarkers, writeMarker } from '../../../src/core/markers/index.js'

const RUN = '20261130-0412-a3f9'
const AT = '2026-11-30T04:12:00Z'

/** writeMarker with loose types, so a test can make a wrong call. */
const write = writeMarker as unknown as (kind: unknown, fields: unknown) => string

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

/**
 * A landed marker whose fields part (every character between the kind and "-->",
 * both end spaces included) is exactly `length` characters. 108 decisions of 8
 * characters fill most of it; the run length makes up the rest.
 */
function landedOfLength(length: number): {
  fields: { run: string; at: string; pr: number; decisions: string[] }
  text: string
} {
  const decisions = Array.from({ length: 108 }, (_, i) => `D-${String(i + 1).padStart(6, '0')}`)
  // " run=" + run + " at=" + at + " pr=1" + " decisions=" + list + " "
  const fixed = 5 + 4 + AT.length + 5 + 11 + decisions.join(',').length + 1
  const runLength = length - fixed
  expect(runLength).toBeGreaterThanOrEqual(1)
  expect(runLength).toBeLessThanOrEqual(64)
  const run = 'r'.repeat(runLength)
  const text = `<!-- hydraloop:landed run=${run} at=${AT} pr=1 decisions=${decisions.join(',')} -->`
  expect(text.slice('<!-- hydraloop:landed'.length, -'-->'.length)).toHaveLength(length)
  return { fields: { run, at: AT, pr: 1, decisions }, text }
}

describe('item 4: not a kind', () => {
  it.each([
    ['stop', 'stop'],
    ['note', 'note'],
    ['Claim', 'Claim'],
    ['claim with a space', 'claim '],
    ['the empty string', ''],
    ['__proto__', '__proto__'],
    ['toString', 'toString'],
    ['a number', 1],
    ['undefined', undefined],
    ['null', null],
    ['a BigInt', 1n],
    ['a symbol', Symbol('claim')],
    ['an object', { kind: 'claim' }],
  ] as const)('%s throws TypeError(not a marker kind)', (_name, kind) => {
    expectTypeError(() => write(kind, { run: RUN, at: AT }), 'not a marker kind')
  })

  it('checks the kind before the fields', () => {
    expectTypeError(() => write('stop', null), 'not a marker kind')
  })
})

describe('item 4: fields not a plain object', () => {
  class Fields {
    run = RUN
    at = AT
  }

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['an array', [RUN, AT]],
    ['an empty array', []],
    ['a string', 'run=x'],
    ['a number', 1],
    ['a boolean', true],
    ['a function', () => ({ run: RUN, at: AT })],
    ['a class instance', new Fields()],
    ['a Map', new Map([['run', RUN]])],
    ['a Date', new Date(AT)],
    [
      'an object with another prototype',
      Object.assign(Object.create({ x: 1 }) as object, { run: RUN, at: AT }),
    ],
  ] as const)('%s throws TypeError(marker fields must be an object)', (_name, fields) => {
    expectTypeError(() => write('claim', fields), 'marker fields must be an object')
  })

  it('takes a frozen object', () => {
    expect(writeMarker('claim', Object.freeze({ run: RUN, at: AT }))).toBe(
      `<!-- hydraloop:claim run=${RUN} at=${AT} -->`,
    )
  })

  it('takes a null-prototype object', () => {
    const fields = Object.assign(Object.create(null) as object, { run: RUN, at: AT, round: 2 })
    expect(write('review', fields)).toBe(`<!-- hydraloop:review run=${RUN} at=${AT} round=2 -->`)
  })

  it('takes a marker from parseMarkers (frozen, with its kind)', () => {
    const text = `<!-- hydraloop:landed run=${RUN} at=${AT} pr=4 decisions=D-001 -->`
    const [marker] = parseMarkers(text)
    expect(Object.isFrozen(marker)).toBe(true)
    expect(write(marker?.kind, marker)).toBe(text)
  })
})

describe('item 4: unknown field', () => {
  it.each([
    ['legacy', 'claim', { run: RUN, at: AT, legacy: true }],
    ['legacy on review', 'review', { run: RUN, at: AT, round: 1, legacy: true }],
    ['a field of another kind', 'claim', { run: RUN, at: AT, round: 1 }],
    ['stage on fixed', 'fixed', { run: RUN, at: AT, round: 1, stage: 'spec' }],
    ['reason', 'claim', { run: RUN, at: AT, reason: 'done' }],
    ['an upper-case field', 'claim', { run: RUN, at: AT, Run: RUN }],
    ['an unknown key that holds undefined', 'claim', { run: RUN, at: AT, extra: undefined }],
    ['constructor', 'claim', { run: RUN, at: AT, constructor: 'x' }],
    ['toString', 'claim', { run: RUN, at: AT, toString: 'x' }],
  ] as const)('%s throws TypeError(unknown marker field for <kind>)', (_name, kind, fields) => {
    expectTypeError(() => write(kind, fields), `unknown marker field for ${kind}`)
  })

  it('an own __proto__ key throws, and the message does not echo it', () => {
    const fields = JSON.parse(`{"run":"${RUN}","at":"${AT}","__proto__":{"run":"x"}}`) as object
    expect(Object.hasOwn(fields, '__proto__')).toBe(true)
    expectTypeError(() => write('claim', fields), 'unknown marker field for claim')
  })

  it('the message never holds the key', () => {
    const error = thrown(() => write('claim', { run: RUN, at: AT, ghp_secret_value: 'x' }))
    expect((error as Error).message).toBe('unknown marker field for claim')
    expect((error as Error).message).not.toContain('ghp_secret_value')
  })

  it('does not read symbol keys or non-enumerable keys', () => {
    const fields: Record<string | symbol, unknown> = { run: RUN, at: AT, [Symbol('extra')]: 'x' }
    Object.defineProperty(fields, 'extra', { value: 'x', enumerable: false })
    expect(write('claim', fields)).toBe(`<!-- hydraloop:claim run=${RUN} at=${AT} -->`)
  })

  it('does not read inherited keys of a plain object', () => {
    // A plain object has Object.prototype; its keys (toString, constructor) are not own keys.
    expect(write('claim', { run: RUN, at: AT })).toBe(
      `<!-- hydraloop:claim run=${RUN} at=${AT} -->`,
    )
  })
})

describe('item 4: the kind key', () => {
  it('a kind key equal to kind works', () => {
    expect(write('review', { kind: 'review', run: RUN, at: AT, round: 2 })).toBe(
      `<!-- hydraloop:review run=${RUN} at=${AT} round=2 -->`,
    )
  })

  it.each([
    ['another kind', 'claim'],
    ['the same kind in upper case', 'Review'],
    ['a kind that is not a kind', 'stop'],
    ['a number', 1],
  ] as const)('%s throws TypeError(marker kind does not match)', (_name, value) => {
    expectTypeError(
      () => write('review', { kind: value, run: RUN, at: AT, round: 2 }),
      'marker kind does not match',
    )
  })
})

describe('item 4: a required field missing or undefined', () => {
  it.each([
    ['claim', 'run', { at: AT }],
    ['claim', 'at', { run: RUN }],
    ['verify-failed', 'at', { run: RUN }],
    ['review', 'round', { run: RUN, at: AT }],
    ['review', 'round', { run: RUN, at: AT, stage: 'spec' }],
    ['fixed', 'round', { run: RUN, at: AT }],
    ['needs-ask', 'who', { run: RUN, at: AT }],
    ['needs-ask', 'who', { run: RUN, at: AT, for: 'merge' }],
    ['parked', 'approver', { run: RUN, at: AT }],
    ['landed', 'pr', { run: RUN, at: AT }],
    ['landed', 'pr', { run: RUN, at: AT, decisions: ['D-001'] }],
  ] as const)(
    '%s without %s (%j) throws TypeError(<kind> marker needs <field>)',
    (kind, field, fields) => {
      expectTypeError(() => write(kind, fields), `${kind} marker needs ${field}`)
    },
  )

  it.each([
    ['claim', 'run', { run: undefined, at: AT }],
    ['claim', 'at', { run: RUN, at: undefined }],
    ['review', 'round', { run: RUN, at: AT, round: undefined }],
    ['fixed', 'round', { run: RUN, at: AT, round: undefined }],
    ['needs-ask', 'who', { run: RUN, at: AT, who: undefined }],
    ['parked', 'approver', { run: RUN, at: AT, approver: undefined }],
    ['landed', 'pr', { run: RUN, at: AT, pr: undefined }],
  ] as const)(
    '%s with %s set to undefined throws TypeError(<kind> marker needs <field>)',
    (kind, field, fields) => {
      expectTypeError(() => write(kind, fields), `${kind} marker needs ${field}`)
    },
  )

  it('a required field that holds null is not valid, not missing', () => {
    expectTypeError(
      () => write('review', { run: RUN, at: AT, round: null }),
      'review marker field round is not valid',
    )
  })

  it('an optional field that holds null is not valid, not left out', () => {
    expectTypeError(
      () => write('review', { run: RUN, at: AT, round: 1, stage: null }),
      'review marker field stage is not valid',
    )
  })
})

describe("item 4: the checks come in the design's order", () => {
  it('an unknown field comes before a missing field', () => {
    expectTypeError(() => write('claim', { legacy: true }), 'unknown marker field for claim')
  })

  it('a kind that does not match comes before a missing field', () => {
    expectTypeError(() => write('claim', { kind: 'review' }), 'marker kind does not match')
  })

  it('a missing field comes before a bad value', () => {
    expectTypeError(() => write('review', { run: '-bad', at: AT }), 'review marker needs round')
  })
})

describe('item 4: each value is read once', () => {
  it('reads a getter once and writes the value it gave', () => {
    let reads = 0
    const fields = { at: AT } as Record<string, unknown>
    Object.defineProperty(fields, 'run', {
      enumerable: true,
      get() {
        reads += 1
        return reads === 1 ? RUN : '-bad value'
      },
    })
    expect(write('claim', fields)).toBe(`<!-- hydraloop:claim run=${RUN} at=${AT} -->`)
    expect(reads).toBe(1)
  })
})

describe('item 4: too long', () => {
  it('a fields part of 1024 characters is written and parses back', () => {
    const { fields, text } = landedOfLength(1024)
    expect(writeMarker('landed', fields)).toBe(text)
    const result = parseMarkers(text) as unknown as Record<string, unknown>[]
    expect(result).toHaveLength(1)
    expect(result[0]).toEqual({ kind: 'landed', ...fields })
  })

  it('a fields part of 1025 characters throws TypeError(landed marker is too long)', () => {
    const { fields } = landedOfLength(1025)
    expectTypeError(() => writeMarker('landed', fields), 'landed marker is too long')
  })

  it('a bad value comes before the length check', () => {
    const { fields } = landedOfLength(1025)
    expectTypeError(
      () => write('landed', { ...fields, decisions: [...fields.decisions, 'D-1'] }),
      'landed marker field decisions is not valid',
    )
  })
})

describe('item 4: no message holds the bad value', () => {
  it.each([
    [
      'claim',
      { run: 'ghp_SECRETTOKEN0123456789 x', at: AT },
      'claim marker field run is not valid',
    ],
    ['claim', { run: RUN, at: 'SECRET-at-value' }, 'claim marker field at is not valid'],
    [
      'parked',
      { run: RUN, at: AT, approver: 'SECRET_login' },
      'parked marker field approver is not valid',
    ],
    [
      'review',
      { run: RUN, at: AT, round: 1, stage: 'SECRET' },
      'review marker field stage is not valid',
    ],
    [
      'landed',
      { run: RUN, at: AT, pr: 1, decisions: ['SECRET'] },
      'landed marker field decisions is not valid',
    ],
  ] as const)('%s: %j', (kind, fields, message) => {
    const error = thrown(() => write(kind, fields))
    expect(error).toBeInstanceOf(TypeError)
    expect((error as Error).message).toBe(message)
    expect((error as Error).message).not.toMatch(/SECRET/)
  })

  it('a BigInt, a symbol and a cyclic object give the fixed message', () => {
    const cyclic: Record<string, unknown> = {}
    cyclic['self'] = cyclic
    for (const value of [10n, Symbol('x'), cyclic]) {
      expectTypeError(
        () => write('fixed', { run: RUN, at: AT, round: value }),
        'fixed marker field round is not valid',
      )
      expectTypeError(
        () => write('claim', { run: value, at: AT }),
        'claim marker field run is not valid',
      )
    }
  })
})
