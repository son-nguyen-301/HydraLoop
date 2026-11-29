// Acceptance tests for HL-210 item 6: splitMarkerFields, the key=value parser
// of the fields part. The cases come from .hydraloop/specs/HL-210/spec.md and
// design.md ("Quoting and escaping").
import { describe, expect, it } from 'vitest'
import { splitMarkerFields } from '../../../src/core/markers/index.js'

/** The map as a plain list of [key, value] pairs, in insertion order. */
function entries(text: string): [string, string][] | null {
  const map = splitMarkerFields(text)
  return map === null ? null : [...map.entries()]
}

describe('item 6: splitMarkerFields parses', () => {
  it('gives a Map', () => {
    expect(splitMarkerFields('run=x')).toBeInstanceOf(Map)
  })

  it.each([
    ['no text', '', []],
    ['only whitespace', ' \t\r\n ', []],
    ['one bare value', 'run=x', [['run', 'x']]],
    [
      'a bare value with text from a marker',
      'at=2026-11-30T04:12:00Z',
      [['at', '2026-11-30T04:12:00Z']],
    ],
    ['an empty bare value', 'run=', [['run', '']]],
    ['an empty quoted value', 'run=""', [['run', '']]],
    ['a quoted value', 'run="x"', [['run', 'x']]],
    [
      'several items',
      'run=x at=2026-11-30T04:12:00Z round=2',
      [
        ['run', 'x'],
        ['at', '2026-11-30T04:12:00Z'],
        ['round', '2'],
      ],
    ],
    [
      'an empty bare value before another item',
      'a= b=1',
      [
        ['a', ''],
        ['b', '1'],
      ],
    ],
    [
      'an empty quoted value before another item',
      'a="" b=1',
      [
        ['a', ''],
        ['b', '1'],
      ],
    ],
    ['spaces at both ends', '  run=x  ', [['run', 'x']]],
    [
      'tabs, line feeds and CRLF between items',
      '\ta=1\n b=2\r\n\tc=3\r\n',
      [
        ['a', '1'],
        ['b', '2'],
        ['c', '3'],
      ],
    ],
    [
      'many spaces between items',
      'a=1      b=2',
      [
        ['a', '1'],
        ['b', '2'],
      ],
    ],
    [
      "a quoted value right before the next item's whitespace",
      'a="x y"\tb=2',
      [
        ['a', 'x y'],
        ['b', '2'],
      ],
    ],
    ['a bare value with = in it', 'v=a=b', [['v', 'a=b']]],
    ['a bare value with < and > in it', 'v=a<b>c', [['v', 'a<b>c']]],
    ['a bare value with non-Latin text', 'v=日本', [['v', '日本']]],
    ['a bare value with a backslash', 'v=a\\b', [['v', 'a\\b']]],
    [
      'keys with digits, _ and -',
      'a1=1 b_c=2 d-e=3',
      [
        ['a1', '1'],
        ['b_c', '2'],
        ['d-e', '3'],
      ],
    ],
    ['a 64-character key', `${'k'.repeat(64)}=1`, [['k'.repeat(64), '1']]],
    ['constructor as a key', 'constructor=x', [['constructor', 'x']]],
  ] as const)('%s', (_name, text, want) => {
    expect(entries(text)).toEqual(want)
  })

  it('keeps the items in text order', () => {
    expect(entries('stage=spec round=2 run=x')?.map(([key]) => key)).toEqual([
      'stage',
      'round',
      'run',
    ])
  })
})

describe('item 6: quoted values', () => {
  it.each([
    ['spaces inside are kept', 'v="  a  b  "', '  a  b  '],
    ['only spaces', 'v="   "', '   '],
    ['\\" is a double quote', 'v="a\\"b"', 'a"b'],
    ['\\\\ is a backslash', 'v="a\\\\b"', 'a\\b'],
    ['\\n is a line feed', 'v="a\\nb"', 'a\nb'],
    ['\\r is a carriage return', 'v="a\\rb"', 'a\rb'],
    ['\\t is a tab', 'v="a\\tb"', 'a\tb'],
    ['\\u with lower-case hex', 'v="\\u003c\\u00e9"', '<é'],
    ['\\u with upper-case hex', 'v="\\u003C\\u00E9"', '<é'],
    ['\\u with mixed-case hex', 'v="\\u00eF"', 'ï'],
    ['\\u0000', 'v="\\u0000"', '\u0000'],
    ['\\u2028', 'v="\\u2028"', '\u2028'],
    ['a raw line feed is taken as is', 'v="a\nb"', 'a\nb'],
    ['a raw tab is taken as is', 'v="a\tb"', 'a\tb'],
    ['a raw < and > are taken as is', 'v="<!-- -->"', '<!-- -->'],
    ['a raw control character is taken as is', 'v="a\u0001b"', 'a\u0001b'],
    ['an = is taken as is', 'v="a=b c=d"', 'a=b c=d'],
    ['non-Latin text and emoji', 'v="日本 \u{1F680}"', '日本 \u{1F680}'],
    ['an escaped backslash alone', 'v="\\\\"', '\\'],
  ] as const)('%s', (_name, text, value) => {
    const map = splitMarkerFields(text)
    expect(map).not.toBeNull()
    expect(map?.get('v')).toBe(value)
    expect(map?.size).toBe(1)
  })
})

describe('item 6: splitMarkerFields gives null', () => {
  it.each([
    ['an item with no =', 'run'],
    ['an item with no = after a good one', 'run=x at'],
    ['a space before =', 'run =x'],
    ['an empty key', '=x'],
    ['a key with upper case', 'Run=x'],
    ['a key that starts with a digit', '1a=x'],
    ['a key that starts with _', '_a=x'],
    ['a key that starts with -', '-a=x'],
    ['__proto__ as a key', '__proto__=x'],
    ['a key with a dot', 'a.b=x'],
    ['a key with a colon', 'a:b=x'],
    ['a 65-character key', `${'k'.repeat(65)}=1`],
    ['an unclosed quote', 'v="abc'],
    ['an unclosed quote at the end', 'v="'],
    ['an escaped quote that leaves the quote open', 'v="abc\\"'],
    ['an unknown escape \\x', 'v="a\\xb"'],
    ['an unknown escape \\b', 'v="a\\bb"'],
    ['an unknown escape \\f', 'v="a\\fb"'],
    ['an unknown escape \\/', 'v="a\\/b"'],
    ["an unknown escape \\'", 'v="a\\\'b"'],
    ['an unknown escape \\0', 'v="a\\0b"'],
    ['a backslash then a space', 'v="a\\ b"'],
    ['\\u with no digits', 'v="\\u"'],
    ['\\u with 2 hex digits', 'v="\\u12"'],
    ['\\u with 3 hex digits', 'v="\\u123"'],
    ['\\u with a non-hex digit', 'v="\\u12g4"'],
    ['\\u{...} form', 'v="\\u{1F680}"'],
    ['text right after a closing quote', 'v="a"b'],
    ['a quote right after a closing quote', 'v="a""b"'],
    ['an item right after a closing quote', 'v="a"x=1'],
    ['a quote inside a bare value', 'v=a"b'],
    ['a quote at the end of a bare value', 'v=ab"'],
    ['a key that comes twice', 'v=a v=b'],
    ['a key that comes twice with the same value', 'v=a v=a'],
    ['a key that comes twice, once quoted', 'run=x run="x"'],
  ] as const)('%s', (_name, text) => {
    expect(splitMarkerFields(text)).toBeNull()
  })
})
