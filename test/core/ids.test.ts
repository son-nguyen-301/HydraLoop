// Acceptance tests for HL-217 items 1 to 7: formatTaskId, parseTaskId and taskTitle in
// src/core/ids.ts, and their export from the core barrel. The cases come from
// .hydraloop/specs/HL-217/spec.md.
//
// Calls with wrong types go through the functions cast to loose types. Each such call must
// throw a TypeError whose message is the fixed text, so it never holds the bad value.
import { describe, expect, it } from 'vitest'
import { formatTaskId, parseTaskId, taskTitle } from '../../src/core/ids.js'
import { branchFor, prTitle, specDir, type BranchConfig } from '../../src/core/ids.js'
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

// Acceptance tests for HL-218 items 1 to 9: branchFor, specDir and prTitle in src/core/ids.ts,
// and their export from the core barrel. The cases come from .hydraloop/specs/HL-218/spec.md.
// Every letter outside ASCII and every control character is written as a \u escape.

const BAD_CONFIG = 'config must be an object'
const BAD_BRANCH = 'config branch must be one lower-case word'
const BAD_ID_PREFIX = 'task ID prefix must be the config id'
const BAD_BASE = 'branch prefix and task number must fit in 50 characters'
const BAD_ISSUE = 'issue must be an object with a string title'
const BAD_HEAD = 'issue title must start with a task ID'

/** branchFor, specDir and prTitle with loose types, to pass wrong arguments. */
type Loose3 = (first: unknown, second: unknown, third: unknown) => unknown
type Loose1 = (first: unknown) => unknown
const looseBranch = branchFor as unknown as Loose3
const looseSpecDir = specDir as unknown as Loose1
const loosePrTitle = prTitle as unknown as Loose1

const HR: BranchConfig = { id: 'HR' }
const HL: BranchConfig = { id: 'HL' }

/** The HL-218 title and the branch it gives, 50 characters. */
const HL_TITLE = 'Build branch names, spec paths and PR titles'
const HL_BRANCH = 'hl/218-build-branch-names-spec-paths-and-pr-titles'

/** The branch for HR-031 and title, with config { id: 'HR' }. */
function hr031(title: string): string {
  return branchFor(HR, 'HR-031', title)
}

/** Text that a throwing getter or trap puts in its error. The fixed message must not hold it. */
const SECRET = 'SECRET-VALUE-zq81'

/** An object whose key has a getter that throws. */
function throwingGetter(key: string, rest: Record<string, unknown> = {}): object {
  return Object.defineProperty({ ...rest }, key, {
    enumerable: true,
    get(): never {
      throw new Error(SECRET)
    },
  })
}

/** A Proxy whose get trap throws. */
function throwingProxy(): object {
  return new Proxy(
    {},
    {
      get(): never {
        throw new Error(SECRET)
      },
    },
  )
}

/** A revoked Proxy: typeof gives 'object', and every read throws. */
function revokedProxy(): object {
  const { proxy, revoke } = Proxy.revocable({ id: 'HR', title: 'HR-031 - x' }, {})
  revoke()
  return proxy
}

describe('HL-218 item 1: a long title', () => {
  const rows: { name: string; config: BranchConfig; id: string; title: string; want: string }[] = [
    { name: 'the HL-218 title', config: HL, id: 'HL-218', title: HL_TITLE, want: HL_BRANCH },
    {
      name: 'Make the queue ...',
      config: HR,
      id: 'HR-031',
      title: 'Make the queue skip tasks that wait on a parked pull request',
      want: 'hr/031-make-the-queue-skip-tasks-that-wait-on-a',
    },
    {
      name: '60 a letters',
      config: HR,
      id: 'HR-031',
      title: 'a'.repeat(60),
      want: `hr/031-${'a'.repeat(43)}`,
    },
    {
      name: 'a branch prefix of 44 letters',
      config: { id: 'HR', branch: 'a'.repeat(44) },
      id: 'HR-031',
      title: 'Add',
      want: `${'a'.repeat(44)}/031-a`,
    },
    {
      name: 'a branch prefix of 46 letters',
      config: { id: 'HR', branch: 'a'.repeat(46) },
      id: 'HR-031',
      title: 'Add',
      want: `${'a'.repeat(46)}/031`,
    },
  ]

  it.each(rows)('$name gives the listed branch', ({ config, id, title, want }) => {
    expect(branchFor(config, id, title)).toBe(want)
  })

  it.each(rows)('$name gives at most 50 characters', ({ config, id, title }) => {
    expect(branchFor(config, id, title).length).toBeLessThanOrEqual(50)
  })

  it('the lengths are the listed ones: 50, 47, 50, 50 and 50', () => {
    expect(rows.map(({ config, id, title }) => branchFor(config, id, title).length)).toEqual([
      50, 47, 50, 50, 50,
    ])
  })

  // Not listed in the spec. The words settle it: the room is 50 minus 49, so 0, and a room
  // under 1 gives no slug.
  it('a branch prefix of 45 letters gives the prefix and /031 (49 characters)', () => {
    const want = `${'a'.repeat(45)}/031`
    expect(branchFor({ id: 'HR', branch: 'a'.repeat(45) }, 'HR-031', 'Add')).toBe(want)
  })

  // Not listed in the spec. The words settle it: as many whole words as fit, so a word that
  // would pass the room is left out whole, even when part of it would fit.
  it('a word that does not fit is left out whole', () => {
    const title = `${'a'.repeat(40)} bcdef`
    expect(hr031(title)).toBe(`hr/031-${'a'.repeat(40)}`)
  })
})

describe('HL-218 item 2: accents', () => {
  it.each([
    {
      name: 'Vietnamese: Them trinh kiem tra duong dan',
      title: 'Th\u00eam tr\u00ecnh ki\u1ec3m tra \u0111\u01b0\u1eddng d\u1eabn',
      want: 'hr/031-them-trinh-kiem-tra-duong-dan',
    },
    {
      name: 'Vietnamese: Dinh dang DAU RA',
      title: '\u0110\u1ecbnh d\u1ea1ng \u0110\u1ea6U RA',
      want: 'hr/031-dinh-dang-dau-ra',
    },
    {
      name: 'Latin: Cafe naive facade',
      title: 'Caf\u00e9 na\u00efve fa\u00e7ade',
      want: 'hr/031-cafe-naive-facade',
    },
    {
      name: 'the table: Strasse Aero Lodz Oeuvre Thing',
      title: 'Stra\u00dfe \u00c6r\u00f8 \u0141\u00f3d\u017a \u0152uvre \u00deing',
      want: 'hr/031-strasse-aero-lodz-oeuvre-thing',
    },
    {
      name: 'a ligature and full-width letters: U+FB01 le U+FF36 U+FF12',
      title: '\ufb01le \uff36\uff12',
      want: 'hr/031-file-v2',
    },
    {
      name: 'a dotted capital I: U+0130 stanbul',
      title: '\u0130stanbul',
      want: 'hr/031-istanbul',
    },
    { name: 'the Kelvin sign U+212A then elvin', title: '\u212aelvin', want: 'hr/031-kelvin' },
  ])('$name gives $want', ({ title, want }) => {
    expect(hr031(title)).toBe(want)
  })

  it('the Vietnamese and Kelvin cases hold the characters the spec names', () => {
    expect('\u0110\u1ecbnh'.normalize('NFC')).toBe('\u0110\u1ecbnh')
    expect('\u212aelvin'.charCodeAt(0)).toBe(0x212a)
    expect('\u0130stanbul'.charCodeAt(0)).toBe(0x130)
  })

  // Not listed as an example. The table in the spec settles it: each of its 17 letters, upper
  // and lower case, gives its ASCII text.
  it('every letter of the table gives its ASCII text', () => {
    const title =
      '\u0110\u0111 \u00d0\u00f0 \u00d8\u00f8 \u0141\u0142 \u0131 \u00df \u1e9e \u00c6\u00e6 \u0152\u0153 \u00de\u00fe'
    expect(hr031(title)).toBe('hr/031-dd-dd-oo-ll-i-ss-ss-aeae-oeoe-thth')
  })

  // Not listed in the spec. The words settle it: NFKD first, so a title already in NFD gives
  // the same branch as the same title in NFC.
  it('the Vietnamese title in NFD gives the same branch', () => {
    const title = 'Th\u00eam tr\u00ecnh ki\u1ec3m tra \u0111\u01b0\u1eddng d\u1eabn'.normalize(
      'NFD',
    )
    expect(hr031(title)).toBe('hr/031-them-trinh-kiem-tra-duong-dan')
  })
})

describe('HL-218 item 3: symbols', () => {
  it.each([
    {
      name: 'Fix: the `--json` flag (v2.0) & 100% "quotes"!',
      title: 'Fix: the `--json` flag (v2.0) & 100% "quotes"!',
      want: 'hr/031-fix-the-json-flag-v2-0-100-quotes',
    },
    { name: 'C++ / C# U+2014 ok?', title: 'C++ / C# \u2014 ok?', want: 'hr/031-c-c-ok' },
    { name: 'a line feed and a tab', title: 'Add\nlinks\there', want: 'hr/031-add-links-here' },
    { name: '!!!', title: '!!!', want: 'hr/031' },
    { name: 'Chinese letters', title: '\u6dfb\u52a0\u94fe\u63a5', want: 'hr/031' },
    { name: 'an empty title', title: '', want: 'hr/031' },
  ])('$name gives $want', ({ title, want }) => {
    expect(hr031(title)).toBe(want)
  })

  // Not listed in the spec. The words settle them: every character that is not an ASCII
  // letter or digit separates words, and a key of Object.prototype in a title is only text.
  it.each([
    {
      name: 'U+2028, U+0085 and U+00A0 between words',
      title: 'Add\u2028links\u0085here\u00a0now',
      want: 'hr/031-add-links-here-now',
    },
    {
      name: 'keys of Object.prototype',
      title: '__proto__ toString constructor',
      want: 'hr/031-proto-tostring-constructor',
    },
    { name: 'separators at both ends', title: '  --Add--  ', want: 'hr/031-add' },
  ])('$name gives $want', ({ title, want }) => {
    expect(hr031(title)).toBe(want)
  })
})

describe('HL-218 item 4: the prefix and the head', () => {
  it('the story example: Add a link checker gives hr/031-add-a-link-checker', () => {
    expect(hr031('Add a link checker')).toBe('hr/031-add-a-link-checker')
  })

  it("branch 'task' gives task/031-add-a-link-checker", () => {
    expect(branchFor({ id: 'HR', branch: 'task' }, 'HR-031', 'Add a link checker')).toBe(
      'task/031-add-a-link-checker',
    )
  })

  it("{ id: 'HL', branch: 'hl' } gives the same branch as { id: 'HL' }", () => {
    expect(branchFor({ id: 'HL', branch: 'hl' }, 'HL-218', HL_TITLE)).toBe(HL_BRANCH)
  })

  it.each([`HL-218 - ${HL_TITLE}`, `HL-218: ${HL_TITLE}`, `[HL-218] ${HL_TITLE}`])(
    'the head of the same ID is dropped: %j',
    (title) => {
      expect(branchFor(HL, 'HL-218', title)).toBe(HL_BRANCH)
    },
  )

  it.each([
    { title: 'HR-032 - Add', want: 'hr/031-hr-032-add' },
    { title: 'HR-031 Add', want: 'hr/031-hr-031-add' },
  ])('$title is kept whole: $want', ({ title, want }) => {
    expect(hr031(title)).toBe(want)
  })

  it('the largest safe ID: HL-9007199254740991 and x give hl/9007199254740991-x', () => {
    expect(branchFor(HL, 'HL-9007199254740991', 'x')).toBe('hl/9007199254740991-x')
  })

  // Not listed in the spec. The words settle them: the head rules of parseTaskId, a head
  // dropped once, the digits as written, and branch undefined read as no branch.
  it.each([
    { name: 'white space before the head', title: '  HR-031 - Add', want: 'hr/031-add' },
    { name: 'a head and nothing more', title: 'HR-031 -', want: 'hr/031' },
    { name: 'a colon with no space after it', title: 'HR-031:x', want: 'hr/031-hr-031-x' },
    {
      name: 'a head of the same ID twice',
      title: 'HR-031 - HR-031 - Add',
      want: 'hr/031-hr-031-add',
    },
  ])('$name gives $want', ({ title, want }) => {
    expect(hr031(title)).toBe(want)
  })

  it('branch undefined gives the id in lower case', () => {
    expect(branchFor({ id: 'HR', branch: undefined }, 'HR-031', 'Add')).toBe('hr/031-add')
  })

  it('a prefix of 5 letters and a number of 4 digits', () => {
    expect(branchFor({ id: 'ABCDE' }, 'ABCDE-001', 'x')).toBe('abcde/001-x')
    expect(branchFor(HR, 'HR-1000', 'Add')).toBe('hr/1000-add')
  })

  it('a config with more keys works', () => {
    const config = { id: 'HR', name: 'site', extra: 1 }
    expect(branchFor(config, 'HR-031', 'Add')).toBe('hr/031-add')
  })
})

describe('HL-218 item 5: specDir', () => {
  it.each([
    { id: 'HR-031', want: '.hydraloop/specs/HR-031' },
    { id: 'HL-2001', want: '.hydraloop/specs/HL-2001' },
    { id: 'ABCDE-001', want: '.hydraloop/specs/ABCDE-001' },
  ])('specDir($id) is $want', ({ id, want }) => {
    expect(specDir(id)).toBe(want)
  })

  // Not listed in the spec. The words settle it: any task ID works.
  it('specDir of the largest safe ID', () => {
    expect(specDir('HL-9007199254740991')).toBe('.hydraloop/specs/HL-9007199254740991')
  })
})

describe('HL-218 item 6: prTitle', () => {
  const rows = [
    { title: 'HR-031 - Add links', prefix: 'HR', id: 'HR-031', want: 'HR-031 - Add links' },
    { title: 'HR-031: Add links', prefix: 'HR', id: 'HR-031', want: 'HR-031 - Add links' },
    { title: '[HR-031] Add links', prefix: 'HR', id: 'HR-031', want: 'HR-031 - Add links' },
    {
      title: '  HR-031  -   Add links  ',
      prefix: 'HR',
      id: 'HR-031',
      want: 'HR-031 - Add links',
    },
    { title: 'HL-2001: Fix it', prefix: 'HL', id: 'HL-2001', want: 'HL-2001 - Fix it' },
    { title: 'ABCDE-001 - x', prefix: 'ABCDE', id: 'ABCDE-001', want: 'ABCDE-001 - x' },
  ]

  it.each(rows)('$title gives $want', ({ title, want }) => {
    expect(prTitle({ title })).toBe(want)
  })

  it.each(rows)('parseTaskId of the result for $title gives $id', ({ title, prefix, id }) => {
    expect(parseTaskId(prTitle({ title }), prefix)).toBe(id)
  })

  // Not listed in the spec. The words settle them: any of the three heads for any prefix, the
  // rest kept as it is after the trim, and more keys on the issue ignored.
  it.each([
    { title: '[ABCDE-001] x', want: 'ABCDE-001 - x' },
    { title: 'HR-031 - HR-032 - x', want: 'HR-031 - HR-032 - x' },
    { title: 'HR-1000:\tAdd links', want: 'HR-1000 - Add links' },
  ])('$title gives $want', ({ title, want }) => {
    expect(prTitle({ title })).toBe(want)
  })

  it('an issue with more keys works', () => {
    const issue = { title: 'HR-031: Add links', number: 42, body: 'x' }
    expect(prTitle(issue)).toBe('HR-031 - Add links')
  })
})

describe('HL-218 item 7: wrong arguments', () => {
  const badConfigs: Bad[] = [
    { name: 'null', value: null, text: '' },
    { name: 'undefined', value: undefined, text: '' },
    { name: "'HR'", value: 'HR', text: 'HR' },
    { name: 'a getter on id that throws', value: throwingGetter('id'), text: SECRET },
    {
      name: 'a getter on branch that throws',
      value: throwingGetter('branch', { id: 'HR' }),
      text: SECRET,
    },
    { name: 'a Proxy whose get throws', value: throwingProxy(), text: SECRET },
    { name: 'a revoked Proxy', value: revokedProxy(), text: '' },
  ]

  it.each(badConfigs)('branchFor with config $name throws', ({ value, text }) => {
    expectTypeError(() => looseBranch(value, 'HR-031', 'Add'), BAD_CONFIG, text)
  })

  const badConfigIds: Bad[] = [
    { name: 'hr', value: 'hr', text: 'hr' },
    { name: 'H', value: 'H', text: 'H' },
    { name: 'ABCDEF', value: 'ABCDEF', text: 'ABCDEF' },
    { name: 'a number', value: 31, text: '31' },
    { name: 'undefined (not listed; the words settle it)', value: undefined, text: '' },
  ]

  it.each(badConfigIds)('branchFor with config id $name throws', ({ value, text }) => {
    expectTypeError(() => looseBranch({ id: value }, 'HR-031', 'Add'), BAD_PREFIX, text)
  })

  const badBranches: Bad[] = [
    { name: "''", value: '', text: '' },
    { name: 'Hl', value: 'Hl', text: 'Hl' },
    { name: 'h-l', value: 'h-l', text: 'h-l' },
    { name: 'h1', value: 'h1', text: 'h1' },
    { name: 'null', value: null, text: '' },
    { name: '1', value: 1, text: '1' },
  ]

  it.each(badBranches)('branchFor with config branch $name throws', ({ value, text }) => {
    expectTypeError(
      () => looseBranch({ id: 'HR', branch: value }, 'HR-031', 'Add'),
      BAD_BRANCH,
      text,
    )
  })

  const badIds: Bad[] = [
    { name: 'HR-31', value: 'HR-31', text: 'HR-31' },
    { name: 'HR-0031', value: 'HR-0031', text: 'HR-0031' },
    { name: 'hr-031', value: 'hr-031', text: 'hr-031' },
    { name: "''", value: '', text: '' },
    { name: 'undefined', value: undefined, text: '' },
    { name: '31', value: 31, text: '31' },
  ]

  it.each(badIds)('branchFor with id $name throws', ({ value, text }) => {
    expectTypeError(() => looseBranch(HR, value, 'Add'), BAD_ID, text)
  })

  it('branchFor with id HL-031 and config HR throws', () => {
    expectTypeError(() => looseBranch(HR, 'HL-031', 'Add'), BAD_ID_PREFIX, 'HL-031')
  })

  const badTitles: Bad[] = [
    { name: 'undefined', value: undefined, text: '' },
    { name: 'null', value: null, text: '' },
    { name: '31', value: 31, text: '31' },
    { name: 'a String object', value: new String('Add links'), text: 'Add links' },
  ]

  it.each(badTitles)('branchFor with title $name throws', ({ value, text }) => {
    expectTypeError(() => looseBranch(HR, 'HR-031', value), BAD_PARSE_TITLE, text)
  })

  it('branchFor with a branch prefix of 47 letters throws', () => {
    const branch = 'a'.repeat(47)
    expectTypeError(() => looseBranch({ id: 'HR', branch }, 'HR-031', 'Add'), BAD_BASE, branch)
  })

  const badSpecIds: Bad[] = [
    { name: 'HR-31', value: 'HR-31', text: 'HR-31' },
    { name: 'HR-031 with a space', value: 'HR-031 ', text: 'HR-031 ' },
    { name: "''", value: '', text: '' },
    { name: 'undefined', value: undefined, text: '' },
    { name: 'null', value: null, text: '' },
  ]

  it.each(badSpecIds)('specDir of $name throws', ({ value, text }) => {
    expectTypeError(() => looseSpecDir(value), BAD_ID, text)
  })

  const badIssues: Bad[] = [
    { name: 'null', value: null, text: '' },
    { name: 'undefined', value: undefined, text: '' },
    { name: "'HR-031 - x'", value: 'HR-031 - x', text: 'HR-031 - x' },
    { name: '{}', value: {}, text: '' },
    { name: '{ title: 31 }', value: { title: 31 }, text: '31' },
    { name: 'a getter on title that throws', value: throwingGetter('title'), text: SECRET },
    { name: 'a Proxy whose get throws', value: throwingProxy(), text: SECRET },
    { name: 'a revoked Proxy', value: revokedProxy(), text: '' },
    {
      name: 'a String object title (not listed; the words settle it)',
      value: { title: new String('HR-031 - x') },
      text: 'HR-031 - x',
    },
  ]

  it.each(badIssues)('prTitle of $name throws', ({ value, text }) => {
    expectTypeError(() => loosePrTitle(value), BAD_ISSUE, text)
  })

  it.each(['Add links', 'HR-31 - x', 'hr-031 - x', 'ABCDEF-001 - x', 'HR-031 x'])(
    'prTitle of title %j throws the head message',
    (title) => {
      expectTypeError(() => loosePrTitle({ title }), BAD_HEAD, title)
    },
  )

  it.each(['HR-031 -', '[HR-031]', 'HR-031: a\nb'])(
    'prTitle of title %j throws the title message',
    (title) => {
      expectTypeError(() => loosePrTitle({ title }), BAD_TITLE, title)
    },
  )

  it('the HR-031: a\\nb case holds a line feed', () => {
    expect('HR-031: a\nb'.charCodeAt(9)).toBe(10)
  })

  describe('when two arguments are bad, the first one gives the message', () => {
    it('branchFor checks in the listed order', () => {
      expectTypeError(() => looseBranch(null, 'HR-31', 31), BAD_CONFIG)
      expectTypeError(() => looseBranch({ id: 'hr', branch: 'Hl' }, 'HR-31', 31), BAD_PREFIX)
      expectTypeError(() => looseBranch({ id: 'HR', branch: 'Hl' }, 'HR-31', 31), BAD_BRANCH)
      expectTypeError(() => looseBranch(HR, 'HR-31', 31), BAD_ID)
      expectTypeError(() => looseBranch(HR, 'HL-031', 31), BAD_ID_PREFIX)
      const long = { id: 'HR', branch: 'a'.repeat(47) }
      expectTypeError(() => looseBranch(long, 'HR-031', 31), BAD_PARSE_TITLE)
    })

    it('prTitle checks the head before the rest', () => {
      expectTypeError(() => loosePrTitle({ title: 'Add\nlinks' }), BAD_HEAD)
      expectTypeError(() => loosePrTitle({ title: 'HR-31 -' }), BAD_HEAD)
    })
  })
})

describe('HL-218 item 8: long input stays fast', () => {
  const MILLION = 1_000_000

  it('branchFor on 1,000,000 letters gives 43 of them in under 1 second', () => {
    const title = 'a'.repeat(MILLION)
    const { result, took } = timed(() => hr031(title))
    expect(result).toBe(`hr/031-${'a'.repeat(43)}`)
    expect(took).toBeLessThan(1000)
  })

  it('branchFor on 1,000,000 U+00E9 gives 43 e letters in under 1 second', () => {
    const title = '\u00e9'.repeat(MILLION)
    const { result, took } = timed(() => hr031(title))
    expect(result).toBe(`hr/031-${'e'.repeat(43)}`)
    expect(took).toBeLessThan(1000)
  })

  it('branchFor on 1,000,000 spaces gives hr/031 in under 1 second', () => {
    const title = ' '.repeat(MILLION)
    const { result, took } = timed(() => hr031(title))
    expect(result).toBe('hr/031')
    expect(took).toBeLessThan(1000)
  })

  it('prTitle on 1,000,000 spaces then HR-031 - x gives HR-031 - x in under 1 second', () => {
    const title = `${' '.repeat(MILLION)}HR-031 - x`
    const { result, took } = timed(() => prTitle({ title }))
    expect(result).toBe('HR-031 - x')
    expect(took).toBeLessThan(1000)
  })

  it('prTitle on HR-031 - then 1,000,000 letters gives the title in under 1 second', () => {
    const letters = 'a'.repeat(MILLION)
    const { result, took } = timed(() => prTitle({ title: `HR-031 - ${letters}` }))
    expect(result).toBe(`HR-031 - ${letters}`)
    expect(took).toBeLessThan(1000)
  })

  it('prTitle on 1,000,000 capitals then -001 - x throws the head message in under 1 second', () => {
    const title = `${'A'.repeat(MILLION)}-001 - x`
    const { result, took } = timed(() => thrown(() => loosePrTitle({ title })))
    expect(result).toBeInstanceOf(TypeError)
    expect((result as TypeError).message).toBe(BAD_HEAD)
    expect(took).toBeLessThan(1000)
  })
})

describe('HL-218 item 9: the core barrel', () => {
  it('src/core/index.ts exports the same branchFor, specDir and prTitle as src/core/ids.ts', () => {
    expect(typeof core.branchFor).toBe('function')
    expect(typeof core.specDir).toBe('function')
    expect(typeof core.prTitle).toBe('function')
    expect(core.branchFor).toBe(branchFor)
    expect(core.specDir).toBe(specDir)
    expect(core.prTitle).toBe(prTitle)
  })
})
