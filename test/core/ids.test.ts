// Acceptance tests for HL-217 items 1 to 7: formatTaskId, parseTaskId and taskTitle in
// src/core/ids.ts, and their export from the core barrel. The cases come from
// .hydraloop/specs/HL-217/spec.md.
//
// Calls with wrong types go through the functions cast to loose types. Each such call must
// throw a TypeError whose message is the fixed text, so it never holds the bad value.
import { describe, expect, it } from 'vitest'
import { formatTaskId, parseTaskId, taskTitle } from '../../src/core/ids.js'
import * as core from '../../src/core/index.js'

const BAD_PREFIX = 'task ID prefix must be 2 to 5 capital letters'
const BAD_NUMBER = 'task number must be a whole number from 1 to 9007199254740991'
const BAD_PARSE_TITLE = 'task title must be a string'
const BAD_ID = 'task ID must be a prefix, a dash and a number as formatTaskId writes it'
const BAD_TITLE = 'task title must be one line of text'

/** The three functions with loose types, to pass wrong arguments. */
type Loose = (first: unknown, second: unknown) => unknown
const looseFormat = formatTaskId as unknown as Loose
const looseParse = parseTaskId as unknown as Loose
const looseTitle = taskTitle as unknown as Loose

/** A wrong argument, and the text of it that must not reach the message. */
interface Bad {
  name: string
  value: unknown
  text: string
}

/** An object whose text is a good prefix. */
const PREFIX_OBJECT = { toString: (): string => 'HR' }

/** Calls fn and gives what it threw. Fails when it does not throw. */
function thrown(fn: () => unknown): unknown {
  try {
    fn()
  } catch (error) {
    return error
  }
  throw new Error('expected a throw')
}

/**
 * The call throws a TypeError with exactly this message. When the bad value has text that
 * is not part of the fixed message, the message does not hold that text.
 */
function expectTypeError(fn: () => unknown, message: string, text = ''): void {
  const error = thrown(fn)
  expect(error).toBeInstanceOf(TypeError)
  expect((error as TypeError).message).toBe(message)
  if (text.trim() !== '' && !message.includes(text)) {
    expect((error as TypeError).message).not.toContain(text)
  }
}

/** Times one call. */
function timed<T>(fn: () => T): { result: T; took: number } {
  const start = performance.now()
  const result = fn()
  return { result, took: performance.now() - start }
}

describe('item 1: the three title forms', () => {
  it.each(['HR-031 - Add links', 'HR-031: Add links', '[HR-031] Add links'])(
    '%j gives HR-031',
    (title) => {
      expect(parseTaskId(title, 'HR')).toBe('HR-031')
    },
  )
})

describe('item 2: padding', () => {
  it.each([
    { n: 1, want: 'HR-001' },
    { n: 9, want: 'HR-009' },
    { n: 31, want: 'HR-031' },
    { n: 99, want: 'HR-099' },
    { n: 100, want: 'HR-100' },
    { n: 999, want: 'HR-999' },
    { n: 1000, want: 'HR-1000' },
    { n: 2001, want: 'HR-2001' },
    { n: 12345, want: 'HR-12345' },
  ])("formatTaskId('HR', $n) is $want", ({ n, want }) => {
    expect(formatTaskId('HR', n)).toBe(want)
  })

  it("formatTaskId('HL', 2001) is HL-2001", () => {
    expect(formatTaskId('HL', 2001)).toBe('HL-2001')
  })

  it("formatTaskId('HL', Number.MAX_SAFE_INTEGER) is HL-9007199254740991", () => {
    expect(formatTaskId('HL', Number.MAX_SAFE_INTEGER)).toBe('HL-9007199254740991')
  })

  it('a prefix of 2 letters and one of 5 letters work', () => {
    expect(formatTaskId('AB', 7)).toBe('AB-007')
    expect(formatTaskId('ABCDE', 7)).toBe('ABCDE-007')
    expect(formatTaskId('ABCDE', 1000)).toBe('ABCDE-1000')
  })
})

describe('item 3: parseTaskId', () => {
  it.each([
    'HR-031 - Add links',
    'HR-031: Add links',
    '[HR-031] Add links',
    '  HR-031 - x',
    'HR-031  -  x',
    'HR-031 -',
    'HR-031:',
    '[HR-031]',
  ])('%j gives HR-031', (title) => {
    expect(parseTaskId(title, 'HR')).toBe('HR-031')
  })

  it("'HR-1000: x' gives HR-1000", () => {
    expect(parseTaskId('HR-1000: x', 'HR')).toBe('HR-1000')
  })

  it.each([
    'Add links',
    'HR-031 Add links',
    'HR-031-x',
    'HR-031 -x',
    'HR-031:x',
    '[HR-031]x',
    '[HR-031 - x',
    'HR-031]',
    'x HR-031 - y',
    'hr-031 - x',
    'HL-031 - x',
    'HRX-031 - x',
    'HR-31 - x',
    'HR-0031 - x',
    'HR-000 - x',
    'HR- - x',
    'HR-031 \u2014 x',
    '',
  ])('%j gives null', (title) => {
    expect(parseTaskId(title, 'HR')).toBeNull()
  })

  it('the em dash case holds U+2014, not a hyphen', () => {
    expect('HR-031 \u2014 x'.charCodeAt(7)).toBe(0x2014)
  })

  it("'HR-9007199254740991 - x' gives that ID", () => {
    expect(parseTaskId('HR-9007199254740991 - x', 'HR')).toBe('HR-9007199254740991')
  })

  it("'HR-9007199254740992 - x' gives null", () => {
    expect(parseTaskId('HR-9007199254740992 - x', 'HR')).toBeNull()
  })

  describe.each([
    { name: 'a tab', space: '\t' },
    { name: 'a line feed', space: '\n' },
    { name: 'U+00A0', space: '\u00a0' },
  ])('a head followed by $name counts as followed by white space', ({ space }) => {
    it.each(['HR-031 -', 'HR-031:', '[HR-031]'])('%j then it, then x, gives HR-031', (head) => {
      expect(parseTaskId(`${head}${space}x`, 'HR')).toBe('HR-031')
    })
  })

  // The cases below are not listed in the spec. The words settle them: white space is what
  // String.prototype.trim removes, and the prefix must match exactly.
  it.each([
    { name: 'white space of many kinds at the start', title: '\t\n\u00a0\ufeff\u3000HR-031 - x' },
    { name: 'a tab between the ID and the dash', title: 'HR-031\t- x' },
    { name: 'U+3000 after the colon', title: 'HR-031:\u3000x' },
  ])('$name gives HR-031', ({ title }) => {
    expect(parseTaskId(title, 'HR')).toBe('HR-031')
  })

  it.each([
    { name: 'U+0085 at the start', title: '\u0085HR-031 - x' },
    { name: 'U+0085 after the colon', title: 'HR-031:\u0085x' },
    { name: 'U+200B after the bracket', title: '[HR-031]\u200bx' },
    { name: 'a space inside the brackets', title: '[ HR-031] x' },
  ])('$name gives null', ({ title }) => {
    expect(parseTaskId(title, 'HR')).toBeNull()
  })

  it('a longer prefix that starts with the title prefix does not match', () => {
    expect(parseTaskId('HR-031 - x', 'HRX')).toBeNull()
    expect(parseTaskId('HRX-031 - x', 'HRX')).toBe('HRX-031')
  })

  it('prefixes of 2 and 5 letters parse', () => {
    expect(parseTaskId('AB-007: x', 'AB')).toBe('AB-007')
    expect(parseTaskId('[ABCDE-1000] x', 'ABCDE')).toBe('ABCDE-1000')
  })
})

describe('item 4: taskTitle and the round trip', () => {
  it("taskTitle('HR-031', '  Add links ') is HR-031 - Add links", () => {
    expect(taskTitle('HR-031', '  Add links ')).toBe('HR-031 - Add links')
  })

  it.each([
    { id: 'HR-031', title: 'Add links', want: 'HR-031 - Add links' },
    { id: 'HL-2001', title: '\tFix it\n', want: 'HL-2001 - Fix it' },
    { id: 'ABCDE-001', title: 'x', want: 'ABCDE-001 - x' },
    { id: 'HR-031', title: 'a\u00a0b', want: 'HR-031 - a\u00a0b' },
  ])('taskTitle($id, $title) is $want', ({ id, title, want }) => {
    expect(taskTitle(id, title)).toBe(want)
  })

  const prefixes = ['HR', 'HL', 'ABCDE']
  const numbers = [1, 31, 999, 1000, 2001]
  const titles = ['Add links', '  Add links ', '- x', ': y', '[z]', 'HR-001 - inner']
  const rows = prefixes.flatMap((prefix) => numbers.map((n) => ({ prefix, n })))

  it.each(rows)('the round trip holds for prefix $prefix and number $n', ({ prefix, n }) => {
    const id = formatTaskId(prefix, n)
    for (const title of titles) {
      const written = taskTitle(id, title)
      expect(written).toBe(`${id} - ${title.trim()}`)
      expect(parseTaskId(written, prefix)).toBe(id)
    }
  })
})

describe('item 5: wrong arguments', () => {
  const badPrefixes: Bad[] = [
    { name: 'hr', value: 'hr', text: 'hr' },
    { name: 'H', value: 'H', text: 'H' },
    { name: 'ABCDEF', value: 'ABCDEF', text: 'ABCDEF' },
    { name: 'H1', value: 'H1', text: 'H1' },
    { name: 'HR with a space', value: 'HR ', text: 'HR ' },
    { name: 'empty', value: '', text: '' },
    { name: 'undefined', value: undefined, text: '' },
    { name: 'null', value: null, text: '' },
    { name: 'the number 1', value: 1, text: '1' },
    { name: 'a String object', value: new String('HR'), text: 'HR' },
    { name: 'an object', value: PREFIX_OBJECT, text: 'HR' },
  ]

  it.each(badPrefixes)('formatTaskId with prefix $name throws', ({ value, text }) => {
    expectTypeError(() => looseFormat(value, 31), BAD_PREFIX, text)
  })

  it.each(badPrefixes)('parseTaskId with prefix $name throws', ({ value, text }) => {
    expectTypeError(() => looseParse('HR-031 - x', value), BAD_PREFIX, text)
  })

  it('parseTaskId checks the prefix even when the title has no head', () => {
    expectTypeError(() => looseParse('Add links', 'hr'), BAD_PREFIX)
    expectTypeError(() => looseParse('', 'H'), BAD_PREFIX)
  })

  const badNumbers: Bad[] = [
    { name: '0', value: 0, text: '0' },
    { name: '-1', value: -1, text: '-1' },
    { name: '1.5', value: 1.5, text: '1.5' },
    { name: 'NaN', value: NaN, text: 'NaN' },
    { name: 'Infinity', value: Infinity, text: 'Infinity' },
    { name: '2 ** 53', value: 2 ** 53, text: '9007199254740992' },
    { name: "'31'", value: '31', text: '31' },
    { name: '31n', value: 31n, text: '31' },
    { name: 'undefined', value: undefined, text: '' },
  ]

  it.each(badNumbers)('formatTaskId with number $name throws', ({ value, text }) => {
    expectTypeError(() => looseFormat('HR', value), BAD_NUMBER, text)
  })

  const badParseTitles: Bad[] = [
    { name: 'undefined', value: undefined, text: '' },
    { name: 'null', value: null, text: '' },
    { name: '31', value: 31, text: '31' },
    { name: 'a String object', value: new String('HR-031 - x'), text: 'HR-031 - x' },
  ]

  it.each(badParseTitles)('parseTaskId with title $name throws', ({ value, text }) => {
    expectTypeError(() => looseParse(value, 'HR'), BAD_PARSE_TITLE, text)
  })

  const badIds: Bad[] = [
    { name: 'HR-31', value: 'HR-31', text: 'HR-31' },
    { name: 'HR-0031', value: 'HR-0031', text: 'HR-0031' },
    { name: 'HR-000', value: 'HR-000', text: 'HR-000' },
    { name: 'hr-031', value: 'hr-031', text: 'hr-031' },
    { name: 'H-031', value: 'H-031', text: 'H-031' },
    { name: 'HR-031 with a space', value: 'HR-031 ', text: 'HR-031 ' },
    { name: 'empty', value: '', text: '' },
    { name: 'undefined', value: undefined, text: '' },
  ]

  it.each(badIds)('taskTitle with id $name throws', ({ value, text }) => {
    expectTypeError(() => looseTitle(value, 'Add links'), BAD_ID, text)
  })

  // Not listed in the spec. The words settle them: an ID is a string, a prefix of 2 to 5
  // capitals, a dash and the digits of a safe integer of 1 or more, and nothing else.
  it.each([
    { name: 'ABCDEF-031', value: 'ABCDEF-031', text: 'ABCDEF-031' },
    { name: 'HR-9007199254740992', value: 'HR-9007199254740992', text: 'HR-9007199254740992' },
    { name: 'HR-031-x', value: 'HR-031-x', text: 'HR-031-x' },
    { name: 'HR-031 with a space first', value: ' HR-031', text: ' HR-031' },
    { name: 'HR031', value: 'HR031', text: 'HR031' },
    { name: 'HR-', value: 'HR-', text: 'HR-' },
    { name: 'null', value: null, text: '' },
    { name: 'a String object', value: new String('HR-031'), text: 'HR-031' },
  ])('taskTitle with id $name throws', ({ value, text }) => {
    expectTypeError(() => looseTitle(value, 'Add links'), BAD_ID, text)
  })

  const badTitles: Bad[] = [
    { name: 'empty', value: '', text: '' },
    { name: 'only spaces', value: '   ', text: '' },
    { name: 'a line feed inside', value: 'a\nb', text: 'a\nb' },
    { name: 'a tab inside', value: 'a\tb', text: 'a\tb' },
    { name: 'U+0085 inside', value: 'a\u0085b', text: 'a\u0085b' },
    { name: 'U+2028 inside', value: 'a\u2028b', text: 'a\u2028b' },
    { name: 'U+007F inside', value: 'a\u007fb', text: 'a\u007fb' },
    { name: 'undefined', value: undefined, text: '' },
  ]

  it.each(badTitles)('taskTitle with title $name throws', ({ value, text }) => {
    expectTypeError(() => looseTitle('HR-031', value), BAD_TITLE, text)
  })

  // Not listed in the spec. The words settle them: the title must be a string, and after the
  // trim it holds no character from U+0000 to U+001F, U+007F to U+009F, U+2028 or U+2029.
  it.each([
    { name: 'U+2029 inside', value: 'a\u2029b', text: 'a\u2029b' },
    { name: 'U+0000 inside', value: 'a\u0000b', text: 'a\u0000b' },
    { name: 'U+001F inside', value: 'a\u001fb', text: 'a\u001fb' },
    { name: 'U+009F inside', value: 'a\u009fb', text: 'a\u009fb' },
    { name: 'a carriage return inside', value: 'a\rb', text: 'a\rb' },
    { name: 'U+0085 alone', value: '\u0085', text: '\u0085' },
    { name: 'null', value: null, text: '' },
    { name: '31', value: 31, text: '31' },
    { name: 'a String object', value: new String('Add links'), text: 'Add links' },
  ])('taskTitle with title $name throws', ({ value, text }) => {
    expectTypeError(() => looseTitle('HR-031', value), BAD_TITLE, text)
  })

  it('the message never holds a long or secret-looking value', () => {
    const value = 'SECRET-VALUE-zq81 '.repeat(20)
    expectTypeError(() => looseFormat(value, 31), BAD_PREFIX, value.trim())
    expectTypeError(() => looseParse('HR-031 - x', value), BAD_PREFIX, value.trim())
    expectTypeError(() => looseTitle(value, 'Add links'), BAD_ID, value.trim())
    const title = `${value}\n${value}`
    expectTypeError(() => looseTitle('HR-031', title), BAD_TITLE, 'SECRET-VALUE-zq81')
  })

  describe('when both arguments are bad, the first one gives the message', () => {
    it('formatTaskId gives the prefix message', () => {
      expectTypeError(() => looseFormat('hr', 0), BAD_PREFIX)
      expectTypeError(() => looseFormat(undefined, undefined), BAD_PREFIX)
      expectTypeError(() => looseFormat(new String('HR'), '31'), BAD_PREFIX)
    })

    it('parseTaskId gives the title message', () => {
      expectTypeError(() => looseParse(undefined, 'hr'), BAD_PARSE_TITLE)
      expectTypeError(() => looseParse(31, undefined), BAD_PARSE_TITLE)
      expectTypeError(() => looseParse(null, 'ABCDEF'), BAD_PARSE_TITLE)
    })

    it('taskTitle gives the id message', () => {
      expectTypeError(() => looseTitle('HR-31', ''), BAD_ID)
      expectTypeError(() => looseTitle(undefined, undefined), BAD_ID)
      expectTypeError(() => looseTitle('', 'a\nb'), BAD_ID)
    })
  })
})

describe('item 6: long input stays fast', () => {
  const MILLION = 1_000_000

  it('1,000,000 spaces then HR-031 - x gives HR-031 in under 1 second', () => {
    const title = `${' '.repeat(MILLION)}HR-031 - x`
    const { result, took } = timed(() => parseTaskId(title, 'HR'))
    expect(result).toBe('HR-031')
    expect(took).toBeLessThan(1000)
  })

  it('HR- then 1,000,000 digits gives null in under 1 second', () => {
    const title = `HR-${'1'.repeat(MILLION)}`
    const { result, took } = timed(() => parseTaskId(title, 'HR'))
    expect(result).toBeNull()
    expect(took).toBeLessThan(1000)
  })

  it('[HR-031 then 1,000,000 spaces gives null in under 1 second', () => {
    const title = `[HR-031${' '.repeat(MILLION)}`
    const { result, took } = timed(() => parseTaskId(title, 'HR'))
    expect(result).toBeNull()
    expect(took).toBeLessThan(1000)
  })

  it('taskTitle on 1,000,000 letters gives the title in under 1 second', () => {
    const title = 'a'.repeat(MILLION)
    const { result, took } = timed(() => taskTitle('HR-031', title))
    expect(result).toBe(`HR-031 - ${title}`)
    expect(took).toBeLessThan(1000)
  })
})

describe('item 7: the core barrel', () => {
  it('src/core/index.ts exports the same three functions as src/core/ids.ts', () => {
    expect(typeof core.parseTaskId).toBe('function')
    expect(typeof core.formatTaskId).toBe('function')
    expect(typeof core.taskTitle).toBe('function')
    expect(core.parseTaskId).toBe(parseTaskId)
    expect(core.formatTaskId).toBe(formatTaskId)
    expect(core.taskTitle).toBe(taskTitle)
  })
})
