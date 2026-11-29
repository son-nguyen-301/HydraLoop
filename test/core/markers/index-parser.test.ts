// Acceptance tests for HL-210 items 8 and 9: what parseMarkers skips, drops and
// ignores, with the exact debug line for each, and why it never throws. The
// cases come from .hydraloop/specs/HL-210/spec.md and design.md ("The parser").
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseMarkers } from '../../../src/core/markers/index.js'
import type { ParseMarkersOptions } from '../../../src/core/markers/index.js'

const RUN = '20261130-0412-a3f9'
const AT = '2026-11-30T04:12:00Z'
const GOOD = `<!-- hydraloop:claim run=${RUN} at=${AT} -->`
const GOOD_MARKER = { kind: 'claim', run: RUN, at: AT }

/** parseMarkers with a loose result type, and the debug lines it gave. */
function parseWithLines(text: string): { markers: Record<string, unknown>[]; lines: string[] } {
  const lines: string[] = []
  const markers = parseMarkers(text, { debug: (line) => lines.push(line) }) as unknown as Record<
    string,
    unknown
  >[]
  return { markers, lines }
}

/** parseMarkers with loose types, so a test can pass any input and options. */
const parseLoose = parseMarkers as unknown as (
  text: unknown,
  options?: unknown,
) => Record<string, unknown>[]

afterEach(() => {
  vi.restoreAllMocks()
})

describe('item 8: step 1, an unknown kind is skipped', () => {
  it.each([
    ['stop', `<!-- hydraloop:stop run=${RUN} reason="tests fail" -->`],
    ['note', `<!-- hydraloop:note run=${RUN} -->`],
    ['learned', `<!-- hydraloop:learned run=${RUN} entry=docs/x.md -->`],
    ['section', '<!-- hydraloop:section name -->'],
    ['contract', '<!-- hydraloop:contract v3 -->'],
    ['priority', '<!-- hydraloop:priority -->'],
    ['live-check', '<!-- hydraloop:live-check -->'],
    ['Claim', `<!-- hydraloop:Claim run=${RUN} -->`],
    ['CLAIM', `<!-- hydraloop:CLAIM run=${RUN} -->`],
    ['needs_ask', `<!-- hydraloop:needs_ask run=${RUN} who=owner -->`],
  ])('%s', (kind, text) => {
    const { markers, lines } = parseWithLines(`${text}\n${GOOD}`)
    expect(markers).toEqual([GOOD_MARKER])
    expect(lines).toEqual([`marker skipped: unknown kind ${kind}`])
  })

  it('checks the kind before the fields', () => {
    expect(parseWithLines(`<!-- hydraloop:stop run="x -->`)).toEqual({
      markers: [],
      lines: ['marker skipped: unknown kind stop'],
    })
  })

  it.each(['__proto__', 'toString', 'constructor', 'hasOwnProperty'])(
    '%s is an unknown kind',
    (kind) => {
      expect(parseWithLines(`<!-- hydraloop:${kind} run=${RUN} -->`)).toEqual({
        markers: [],
        lines: [`marker skipped: unknown kind ${kind}`],
      })
    },
  )
})

describe('item 8: step 2, fields that do not parse are skipped', () => {
  it.each([
    ['an unclosed quote', `<!-- hydraloop:review run=${RUN} round="2 -->`],
    ['an item with no =', `<!-- hydraloop:review run=${RUN} round -->`],
    ['a bad key', `<!-- hydraloop:review run=${RUN} Round=2 -->`],
    ['__proto__ as a key', `<!-- hydraloop:review run=${RUN} __proto__=x -->`],
    ['an unknown escape', `<!-- hydraloop:review run=${RUN} round=1 note="a\\xb" -->`],
    ['a short \\u', `<!-- hydraloop:review run=${RUN} round=1 note="\\u12" -->`],
    ['text after a closing quote', `<!-- hydraloop:review run="${RUN}"x round=1 -->`],
    ['a quote inside a bare value', `<!-- hydraloop:review run=${RUN} round=1"2 -->`],
    ['a repeated key', `<!-- hydraloop:review run=${RUN} round=1 round=2 -->`],
    ['a repeated run', `<!-- hydraloop:review run=${RUN} run=${RUN} round=1 -->`],
  ])('%s', (_name, text) => {
    const { markers, lines } = parseWithLines(`${text}\n${GOOD}`)
    expect(markers).toEqual([GOOD_MARKER])
    expect(lines).toEqual(['marker skipped: review fields do not parse'])
  })

  it('checks the fields before run', () => {
    expect(parseWithLines('<!-- hydraloop:claim round="x -->')).toEqual({
      markers: [],
      lines: ['marker skipped: claim fields do not parse'],
    })
  })
})

describe('item 8: step 3, a missing or bad run is skipped', () => {
  it.each([
    ['no fields', '<!-- hydraloop:claim -->'],
    ['no fields and no space', '<!-- hydraloop:claim-->'],
    ['no run', `<!-- hydraloop:claim at=${AT} -->`],
    ['an empty run', `<!-- hydraloop:claim run= at=${AT} -->`],
    ['an empty quoted run', `<!-- hydraloop:claim run="" at=${AT} -->`],
    ['a run with a leading -', `<!-- hydraloop:claim run=-x at=${AT} -->`],
    ['a run of 65 characters', `<!-- hydraloop:claim run=${'a'.repeat(65)} -->`],
    ['a run with a space', '<!-- hydraloop:claim run="a b" -->'],
  ])('%s', (_name, text) => {
    const { markers, lines } = parseWithLines(`${text}\n${GOOD}`)
    expect(markers).toEqual([GOOD_MARKER])
    expect(lines).toEqual(['marker skipped: claim has no valid run'])
  })

  it('a review with every other field good but no run is skipped', () => {
    expect(parseWithLines(`<!-- hydraloop:review at=${AT} round=2 stage=spec -->`)).toEqual({
      markers: [],
      lines: ['marker skipped: review has no valid run'],
    })
  })
})

describe('item 8: step 4, a bad other field is dropped and the marker kept', () => {
  it.each([
    ['claim', 'at', `run=${RUN} at=yesterday`, { kind: 'claim', run: RUN }],
    [
      'review',
      'at',
      `run=${RUN} at=2026-02-30T00:00:00Z round=2`,
      { kind: 'review', run: RUN, round: 2 },
    ],
    [
      'review',
      'round',
      `run=${RUN} at=${AT} round=0 stage=spec`,
      { kind: 'review', run: RUN, at: AT, stage: 'spec' },
    ],
    ['review', 'stage', `run=${RUN} round=2 stage=code`, { kind: 'review', run: RUN, round: 2 }],
    ['fixed', 'round', `run=${RUN} round=abc`, { kind: 'fixed', run: RUN }],
    [
      'needs-ask',
      'who',
      `run=${RUN} who=Owner for=merge`,
      { kind: 'needs-ask', run: RUN, for: 'merge' },
    ],
    [
      'needs-ask',
      'for',
      `run=${RUN} who=owner for=later`,
      { kind: 'needs-ask', run: RUN, who: 'owner' },
    ],
    ['parked', 'approver', `run=${RUN} approver=-son`, { kind: 'parked', run: RUN }],
    [
      'landed',
      'pr',
      `run=${RUN} pr=01 decisions=D-001`,
      { kind: 'landed', run: RUN, decisions: ['D-001'] },
    ],
    ['landed', 'decisions', `run=${RUN} pr=7 decisions=D-1`, { kind: 'landed', run: RUN, pr: 7 }],
  ] as const)('%s %s', (kind, field, fields, want) => {
    const { markers, lines } = parseWithLines(`<!-- hydraloop:${kind} ${fields} -->`)
    expect(markers).toEqual([want])
    expect(Object.keys(markers[0] ?? {})).toEqual(Object.keys(want))
    expect(lines).toEqual([`marker field dropped: ${kind} ${field} is not valid`])
  })

  it('drops each bad field, one line each', () => {
    const { markers, lines } = parseWithLines(
      `<!-- hydraloop:landed run=${RUN} at=x pr=0 decisions=, -->`,
    )
    expect(markers).toEqual([{ kind: 'landed', run: RUN }])
    expect([...lines].sort()).toEqual([
      'marker field dropped: landed at is not valid',
      'marker field dropped: landed decisions is not valid',
      'marker field dropped: landed pr is not valid',
    ])
  })

  it('a field that is missing gives no line', () => {
    expect(parseWithLines(`<!-- hydraloop:review run=${RUN} -->`)).toEqual({
      markers: [{ kind: 'review', run: RUN }],
      lines: [],
    })
  })
})

describe('item 8: step 5, an unknown key is ignored, never set', () => {
  it.each([
    ['legacy', 'legacy=true'],
    ['kind', 'kind=review'],
    ['reason', 'reason="tests fail"'],
    ['constructor', 'constructor=x'],
    ['round on claim', 'round=2'],
    ['a later field', 'entry=docs/x.md'],
    ['an empty value', 'extra='],
  ])('%s', (_name, item) => {
    const key = item.slice(0, item.indexOf('='))
    const { markers, lines } = parseWithLines(
      `<!-- hydraloop:claim run=${RUN} ${item} at=${AT} -->`,
    )
    expect(markers).toEqual([GOOD_MARKER])
    expect(Object.keys(markers[0] ?? {})).toEqual(['kind', 'run', 'at'])
    if (key !== 'kind') {
      expect(Object.hasOwn(markers[0] ?? {}, key)).toBe(false)
    }
    expect(markers[0]?.['kind']).toBe('claim')
    expect(lines).toEqual([`marker key ignored: claim ${key}`])
  })

  it('text cannot set kind or legacy', () => {
    const [marker] = parseWithLines(
      `<!-- hydraloop:claim kind=review legacy=true run=${RUN} -->`,
    ).markers
    expect(marker?.['kind']).toBe('claim')
    expect(marker !== undefined && 'legacy' in marker).toBe(false)
  })

  it('text cannot reach the prototype', () => {
    const { markers } = parseWithLines(
      `<!-- hydraloop:claim run=${RUN} constructor=x tostring=y -->`,
    )
    const marker = markers[0] ?? {}
    const proto: unknown = Object.getPrototypeOf(marker)
    expect(proto === Object.prototype || proto === null).toBe(true)
    expect(Object.hasOwn(marker, 'constructor')).toBe(false)
    expect(Object.hasOwn(marker, 'tostring')).toBe(false)
    expect(({} as Record<string, unknown>)['tostring']).toBeUndefined()
  })

  it('a field of the kind is never shown as ignored', () => {
    expect(
      parseWithLines(`<!-- hydraloop:review run=${RUN} at=${AT} round=1 stage=plan -->`).lines,
    ).toEqual([])
  })
})

describe('item 8: the debug lines', () => {
  it('come one per skip, drop or ignore, in text order across markers', () => {
    const body = [
      `<!-- hydraloop:stop run=${RUN} -->`,
      `<!-- hydraloop:claim run="x -->`,
      `<!-- hydraloop:built at=${AT} -->`,
      `<!-- hydraloop:review run=${RUN} round=0 -->`,
      `<!-- hydraloop:proved run=${RUN} legacy=true -->`,
      GOOD,
    ].join('\n')
    const { markers, lines } = parseWithLines(body)
    expect(markers).toEqual([
      { kind: 'review', run: RUN },
      { kind: 'proved', run: RUN },
      GOOD_MARKER,
    ])
    expect(lines).toEqual([
      'marker skipped: unknown kind stop',
      'marker skipped: claim fields do not parse',
      'marker skipped: built has no valid run',
      'marker field dropped: review round is not valid',
      'marker key ignored: proved legacy',
    ])
  })

  it('each call gets one string', () => {
    const debug = vi.fn()
    parseMarkers(`<!-- hydraloop:note run=${RUN} -->`, { debug })
    expect(debug.mock.calls).toEqual([['marker skipped: unknown kind note']])
  })

  it('never shows a value', () => {
    const { lines } = parseWithLines(
      `<!-- hydraloop:review run=${RUN} at=SECRET1 round=SECRET2 stage=SECRET3 secret=SECRET4 -->`,
    )
    expect(lines.length).toBeGreaterThan(0)
    for (const line of lines) {
      expect(line).not.toContain('SECRET')
    }
  })

  it('with no debug option nothing is logged and nothing throws', () => {
    const spies = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'info'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'error'),
      vi.spyOn(console, 'debug'),
      vi.spyOn(process.stdout, 'write'),
      vi.spyOn(process.stderr, 'write'),
    ]
    const body = [
      `<!-- hydraloop:stop run=${RUN} -->`,
      `<!-- hydraloop:claim run="x -->`,
      `<!-- hydraloop:built at=${AT} -->`,
      `<!-- hydraloop:review run=${RUN} round=0 legacy=true -->`,
    ].join('\n')
    let result: unknown
    expect(() => {
      result = parseMarkers(body)
    }).not.toThrow()
    expect(() => parseMarkers(body, {})).not.toThrow()
    expect(result).toEqual([{ kind: 'review', run: RUN }])
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled()
    }
  })
})

describe('item 9: parseMarkers never throws', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a number', 42],
    ['a BigInt', 1n],
    ['a boolean', true],
    ['a symbol', Symbol('x')],
    ['an object', { body: GOOD }],
    ['an array', [GOOD]],
    ['a String object', new String(GOOD)],
    [
      'an object whose toString throws',
      {
        toString(): string {
          throw new Error('boom')
        },
      },
    ],
  ] as const)('%s as text gives []', (_name, text) => {
    let result: unknown
    expect(() => {
      result = parseLoose(text)
    }).not.toThrow()
    expect(result).toEqual([])
  })

  it.each([
    ['an empty body', ''],
    ['a body with no marker', 'Just text.\n<!-- a comment -->'],
    [
      'a body of only broken markers',
      [
        '<!-- hydraloop:claim -->',
        '<!-- hydraloop:claim at=2026-11-30T04:12:00Z -->',
        '<!-- hydraloop:stop run=x -->',
        '<!-- hydraloop:claim run="x -->',
        '<!-- hydraloop:claim run=x',
        '<!-- hydraloop: run=x -->',
        '<!-- hydraloop:review run=-x round=1 -->',
      ].join('\n'),
    ],
  ])('%s gives []', (_name, text) => {
    expect(parseWithLines(text).markers).toEqual([])
    expect(parseMarkers(text)).toEqual([])
  })

  it('a debug hook that throws is caught, and the parse goes on', () => {
    const debug = vi.fn(() => {
      throw new Error('hook failed')
    })
    const body = [
      `<!-- hydraloop:stop run=${RUN} -->`,
      `<!-- hydraloop:review run=${RUN} round=0 legacy=true -->`,
      GOOD,
      `<!-- hydraloop:note run=${RUN} -->`,
    ].join('\n')
    let result: unknown
    expect(() => {
      result = parseMarkers(body, { debug })
    }).not.toThrow()
    expect(result).toEqual([{ kind: 'review', run: RUN }, GOOD_MARKER])
    expect(debug).toHaveBeenCalled()
  })

  it('a debug hook that throws a value that is not an Error is caught', () => {
    for (const value of [undefined, null, 1n, Symbol('x'), Object.create(null) as object]) {
      const debug = (): void => {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- the test throws a non-Error on purpose.
        throw value
      }
      expect(parseMarkers(`<!-- hydraloop:stop run=x -->${GOOD}`, { debug })).toEqual([GOOD_MARKER])
    }
  })

  it.each([
    ['null', null],
    ['a string', 'debug'],
    ['a number', 1],
    ['a function', () => undefined],
    ['an array', []],
    ['a debug that is a string', { debug: 'yes' }],
    ['a debug that is a number', { debug: 1 }],
    ['a debug that is an object', { debug: {} }],
    ['a debug that is null', { debug: null }],
  ] as const)('options as %s: debug is off and the parse works', (_name, options) => {
    let result: unknown
    expect(() => {
      result = parseLoose(`<!-- hydraloop:stop run=x -->\n${GOOD}`, options)
    }).not.toThrow()
    expect(result).toEqual([GOOD_MARKER])
  })

  it('a debug getter that throws means debug is off', () => {
    const options = {}
    Object.defineProperty(options, 'debug', {
      get(): never {
        throw new Error('getter failed')
      },
    })
    expect(parseLoose(`<!-- hydraloop:stop run=x -->\n${GOOD}`, options)).toEqual([GOOD_MARKER])
  })

  it('options that are a Proxy that throws on every read mean debug is off', () => {
    const options = new Proxy(
      {},
      {
        get(): never {
          throw new Error('trap')
        },
        has(): never {
          throw new Error('trap')
        },
      },
    )
    expect(parseLoose(`<!-- hydraloop:stop run=x -->\n${GOOD}`, options)).toEqual([GOOD_MARKER])
  })

  it('reads options.debug once', () => {
    let reads = 0
    const lines: string[] = []
    const options: ParseMarkersOptions = {}
    Object.defineProperty(options, 'debug', {
      get() {
        reads += 1
        return (line: string) => lines.push(line)
      },
    })
    parseMarkers(`<!-- hydraloop:stop run=x --><!-- hydraloop:note run=x -->${GOOD}`, options)
    expect(reads).toBe(1)
    expect(lines).toEqual([
      'marker skipped: unknown kind stop',
      'marker skipped: unknown kind note',
    ])
  })
})

describe('item 9: the results', () => {
  it('gives the own fields in MARKER_TABLE order, whatever the text order', () => {
    const { markers } = parseWithLines(
      [
        `<!-- hydraloop:review stage=spec round=2 at=${AT} run=${RUN} -->`,
        `<!-- hydraloop:needs-ask for=merge who=owner at=${AT} run=${RUN} -->`,
        `<!-- hydraloop:landed decisions=D-001 pr=3 at=${AT} run=${RUN} -->`,
        `<!-- hydraloop:parked approver=son at=${AT} run=${RUN} -->`,
        `<!-- hydraloop:fixed round=1 at=${AT} run=${RUN} -->`,
        `<!-- hydraloop:claim at=${AT} run=${RUN} -->`,
      ].join('\n'),
    )
    expect(markers.map((marker) => Object.keys(marker))).toEqual([
      ['kind', 'run', 'at', 'round', 'stage'],
      ['kind', 'run', 'at', 'who', 'for'],
      ['kind', 'run', 'at', 'pr', 'decisions'],
      ['kind', 'run', 'at', 'approver'],
      ['kind', 'run', 'at', 'round'],
      ['kind', 'run', 'at'],
    ])
  })

  it('each result marker and its decisions array are frozen', () => {
    const { markers } = parseWithLines(
      `<!-- hydraloop:landed run=${RUN} at=${AT} pr=3 decisions=D-001,D-002 -->\n${GOOD}`,
    )
    expect(markers).toHaveLength(2)
    for (const marker of markers) {
      expect(Object.isFrozen(marker)).toBe(true)
    }
    const decisions = markers[0]?.['decisions']
    expect(Array.isArray(decisions)).toBe(true)
    expect(Object.isFrozen(decisions)).toBe(true)
    expect(() => {
      markers[0]['run'] = 'other'
    }).toThrow(TypeError)
    expect(() => (decisions as string[]).push('D-003')).toThrow(TypeError)
    expect(markers[0]).toEqual({
      kind: 'landed',
      run: RUN,
      at: AT,
      pr: 3,
      decisions: ['D-001', 'D-002'],
    })
  })

  it('each result is a plain object, a new one on each call', () => {
    const first = parseMarkers(GOOD)[0]
    const second = parseMarkers(GOOD)[0]
    expect(first).not.toBe(second)
    expect(first).toEqual(second)
    const proto: unknown = Object.getPrototypeOf(first)
    expect(proto === Object.prototype || proto === null).toBe(true)
  })

  it('never fills at from anywhere', () => {
    const [marker] = parseMarkers(`<!-- hydraloop:claim run=${RUN} -->`)
    expect(marker !== undefined && 'at' in marker).toBe(false)
  })

  it('gives a count as a number and decisions as an array of text', () => {
    const [marker] = parseWithLines(
      `<!-- hydraloop:landed run=${RUN} pr=12 decisions=D-001 -->`,
    ).markers
    expect(marker?.['pr']).toBe(12)
    expect(marker?.['decisions']).toEqual(['D-001'])
  })
})
