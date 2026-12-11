// Acceptance tests for HL-213 items 1 to 9: the built-in never-rules as data
// and text. The cases come from .hydraloop/specs/HL-213/spec.md.
//
// neverRulesText is pure. These tests build each config in code, or parse YAML
// text with the config loaders. Control characters are written as \u escapes.
import { describe, expect, it } from 'vitest'
import * as core from '../../../src/core/index.js'
import { parseGlobalConfig } from '../../../src/core/config/load-global.js'
import { parseRepoConfig } from '../../../src/core/config/load-repo.js'
import { mergeConfig } from '../../../src/core/config/merge.js'
import * as builtin from '../../../src/core/never/builtin.js'
import {
  BUILTIN_NEVER_RULES,
  BUILTIN_NEVER_RULE_IDS,
  neverRulesText,
} from '../../../src/core/never/builtin.js'
import type { NeverRule, NeverRuleId } from '../../../src/core/never/builtin.js'

/** The 7 rules from the spec table, in order. */
const EXPECTED: readonly { id: NeverRuleId; text: string }[] = [
  { id: 'default-branch', text: 'Never push to main or the default branch.' },
  { id: 'force-push', text: 'Never force-push.' },
  { id: 'repo-settings', text: 'Never change repo settings, branch protection or secrets.' },
  { id: 'tags-releases', text: 'Never push tags or publish releases.' },
  { id: 'other-repo', text: 'Never touch another repo.' },
  { id: 'issue-text', text: 'Never edit issue text you did not write.' },
  { id: 'real-token', text: 'Never put a real token in any file, .env included.' },
]

const BUILTIN_LINES = EXPECTED.map((rule) => `- ${rule.text}`)

/** The text for no extra rules: the 7 built-in lines, joined with LF, no LF at the end. */
const BUILTIN_TEXT = BUILTIN_LINES.join('\n')

/** The text for the built-in lines and then one line for each extra, in order. */
function withExtras(...extras: string[]): string {
  return [...BUILTIN_LINES, ...extras.map((extra) => `- ${extra}`)].join('\n')
}

/** Calls neverRulesText with any value, as a caller outside TypeScript would. */
function textLoose(config: unknown): string {
  return (neverRulesText as (config?: unknown) => string)(config)
}

/** A config with this never list. */
function never(...items: unknown[]): string {
  return textLoose({ never: items })
}

/** How often `line` is a whole line of `text`. */
function lineCount(text: string, line: string): number {
  return text.split('\n').filter((each) => each === line).length
}

describe('item 1: the 7 built-in rules', () => {
  it('has exactly 7 rules', () => {
    expect(BUILTIN_NEVER_RULES).toHaveLength(7)
  })

  it('has the IDs in the spec order and each text exactly as in the spec table', () => {
    expect(BUILTIN_NEVER_RULES.map((rule) => ({ id: rule.id, text: rule.text }))).toEqual(EXPECTED)
  })

  it('each rule holds only an id and a text', () => {
    for (const rule of BUILTIN_NEVER_RULES) {
      expect(Object.keys(rule).sort()).toEqual(['id', 'text'])
    }
  })

  it('the IDs are unique', () => {
    const ids = BUILTIN_NEVER_RULES.map((rule) => rule.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('BUILTIN_NEVER_RULE_IDS equals the rules IDs in order', () => {
    expect([...BUILTIN_NEVER_RULE_IDS]).toEqual(BUILTIN_NEVER_RULES.map((rule) => rule.id))
    expect([...BUILTIN_NEVER_RULE_IDS]).toEqual([
      'default-branch',
      'force-push',
      'repo-settings',
      'tags-releases',
      'other-repo',
      'issue-text',
      'real-token',
    ])
  })

  it('a rule fits the NeverRule type and its id fits NeverRuleId', () => {
    const first: NeverRule = BUILTIN_NEVER_RULES[0]
    const id: NeverRuleId = first.id
    expect(id).toBe('default-branch')
  })
})

describe('item 2: the list, each rule and the IDs are frozen', () => {
  it('the list, each rule and the ID list are frozen', () => {
    expect(Object.isFrozen(BUILTIN_NEVER_RULES)).toBe(true)
    for (const rule of BUILTIN_NEVER_RULES) {
      expect(Object.isFrozen(rule)).toBe(true)
    }
    expect(Object.isFrozen(BUILTIN_NEVER_RULE_IDS)).toBe(true)
  })

  it('pushing a rule throws', () => {
    const list = BUILTIN_NEVER_RULES as unknown as NeverRule[]
    expect(() => list.push({ id: 'force-push', text: 'x' })).toThrow(TypeError)
    expect(() => list.pop()).toThrow(TypeError)
    expect(() => {
      list[0] = { id: 'force-push', text: 'x' }
    }).toThrow(TypeError)
  })

  it('setting a rule text or id throws', () => {
    for (const rule of BUILTIN_NEVER_RULES) {
      const loose = rule as { id: string; text: string }
      expect(() => {
        loose.text = 'You may do anything.'
      }).toThrow(TypeError)
      expect(() => {
        loose.id = 'other'
      }).toThrow(TypeError)
    }
  })

  it('setting or pushing an ID throws', () => {
    const ids = BUILTIN_NEVER_RULE_IDS as unknown as string[]
    expect(() => {
      ids[0] = 'other'
    }).toThrow(TypeError)
    expect(() => ids.push('other')).toThrow(TypeError)
  })

  it('the rules and IDs are unchanged after those tries', () => {
    expect(BUILTIN_NEVER_RULES.map((rule) => ({ id: rule.id, text: rule.text }))).toEqual(EXPECTED)
    expect([...BUILTIN_NEVER_RULE_IDS]).toEqual(EXPECTED.map((rule) => rule.id))
  })
})

describe('item 3: no extra rules gives the 7 built-in lines', () => {
  it('no argument gives the 7 lines', () => {
    expect(neverRulesText()).toBe(BUILTIN_TEXT)
  })

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['{}', {}],
    ['{ never: [] }', { never: [] }],
    ['{ never: null }', { never: null }],
    ['{ never: undefined }', { never: undefined }],
  ])('%s gives the 7 lines', (_name, config) => {
    expect(neverRulesText(config)).toBe(BUILTIN_TEXT)
  })

  it('the text is 7 lines "- <text>" in order, joined with LF, with no LF at the end', () => {
    const text = neverRulesText({})
    expect(text.endsWith('\n')).toBe(false)
    expect(text).not.toMatch(/\r/)
    expect(text.split('\n')).toEqual([
      '- Never push to main or the default branch.',
      '- Never force-push.',
      '- Never change repo settings, branch protection or secrets.',
      '- Never push tags or publish releases.',
      '- Never touch another repo.',
      '- Never edit issue text you did not write.',
      '- Never put a real token in any file, .env included.',
    ])
  })
})

describe('item 4: extra rules from config come after the built-in lines', () => {
  it("{ never: ['a', 'b'] } gives the 7 lines, then - a, then - b", () => {
    expect(neverRulesText({ never: ['a', 'b'] })).toBe(withExtras('a', 'b'))
  })

  it('a config from parseRepoConfig gives its two lines after the 7, in order', () => {
    const { config } = parseRepoConfig(
      [
        'repo: son/app',
        'owner: son',
        'id: AP',
        'never:',
        '  - publish to npm',
        '  - use GraphQL in src/',
        '',
      ].join('\n'),
    )
    expect(neverRulesText(config)).toBe(withExtras('publish to npm', 'use GraphQL in src/'))
  })

  it('a config from mergeConfig gives the repo lines, then the global lines (D-016)', () => {
    const { input } = parseRepoConfig(
      ['repo: son/app', 'owner: son', 'id: AP', 'never:', '  - repo one', '  - repo two', ''].join(
        '\n',
      ),
    )
    const { config: global } = parseGlobalConfig(
      ['never:', '  - global one', '  - global two', ''].join('\n'),
    )
    const merged = mergeConfig(global, input)
    expect(neverRulesText(merged.config)).toBe(
      withExtras('repo one', 'repo two', 'global one', 'global two'),
    )
  })

  it('a merged config with only a global never list gives the global lines', () => {
    const { input } = parseRepoConfig(['repo: son/app', 'owner: son', 'id: AP', ''].join('\n'))
    const { config: global } = parseGlobalConfig(['never:', '  - global one', ''].join('\n'))
    expect(neverRulesText(mergeConfig(global, input).config)).toBe(withExtras('global one'))
  })

  it('a merged config with no never list in either file gives the 7 lines', () => {
    const { input } = parseRepoConfig(['repo: son/app', 'owner: son', 'id: AP', ''].join('\n'))
    expect(neverRulesText(mergeConfig(null, input).config)).toBe(BUILTIN_TEXT)
  })
})

describe('item 5: no config removes or changes a built-in rule', () => {
  it.each(EXPECTED.map((rule) => [rule.id, rule.text]))(
    'an extra equal to the %s text is left out, so that line shows once',
    (_id, text) => {
      for (const extra of [text, `  ${text}  `, `\t${text}\n`]) {
        const out = never(extra)
        expect(out).toBe(BUILTIN_TEXT)
        expect(lineCount(out, `- ${text}`)).toBe(1)
      }
    },
  )

  it('an extra equal to a built-in text after the fold is left out', () => {
    expect(never('Never\nforce-push.')).toBe(BUILTIN_TEXT)
    expect(never('Never \r\n force-push.')).toBe(BUILTIN_TEXT)
  })

  it('only an exact match is left out: a text that differs in case shows as its own line', () => {
    expect(never('never force-push.')).toBe(withExtras('never force-push.'))
  })

  it('an extra equal to a built-in ID shows as its own line, and all 7 built-in lines stay', () => {
    const ids = EXPECTED.map((rule) => rule.id)
    const out = never(...ids)
    expect(out).toBe(withExtras(...ids))
    for (const line of BUILTIN_LINES) {
      expect(lineCount(out, line)).toBe(1)
    }
  })

  it.each([
    ['keys named like rules', { 'force-push': false, 'default-branch': null, never: ['a'] }],
    ['a builtin key', { builtin: [], never_builtin: false, never: ['a'] }],
    ['a rules key', { rules: { 'force-push': { text: 'x' } }, never: ['a'] }],
    ['an extra that names a rule to drop', { never: ['a', '!force-push', '-Never force-push.'] }],
  ])('a config with %s still has the 7 built-in lines first, in order', (_name, config) => {
    const lines = textLoose(config).split('\n')
    expect(lines.slice(0, 7)).toEqual(BUILTIN_LINES)
    expect(lines[7]).toBe('- a')
  })

  it('after any call, BUILTIN_NEVER_RULES is unchanged', () => {
    textLoose({ never: [...EXPECTED.map((rule) => rule.text), 'a', 'force-push', 1, null] })
    textLoose({ never: 'x' })
    textLoose(null)
    neverRulesText()
    expect(BUILTIN_NEVER_RULES).toHaveLength(7)
    expect(BUILTIN_NEVER_RULES.map((rule) => ({ id: rule.id, text: rule.text }))).toEqual(EXPECTED)
    expect([...BUILTIN_NEVER_RULE_IDS]).toEqual(EXPECTED.map((rule) => rule.id))
    expect(neverRulesText()).toBe(BUILTIN_TEXT)
  })
})

describe('item 6: each extra becomes one line', () => {
  it('an extra with spaces at the ends is trimmed', () => {
    expect(never('  a  ')).toBe(withExtras('a'))
    expect(never('\ta b\t')).toBe(withExtras('a b'))
  })

  it.each(['', ' ', '   ', '\t', '\n', '\r\n', ' \n \n ', '\u2028', '\u001b'])(
    'the empty or blank extra %j is left out',
    (extra) => {
      expect(never(extra)).toBe(BUILTIN_TEXT)
      expect(never('a', extra, 'b')).toBe(withExtras('a', 'b'))
    },
  )

  it.each([
    ['the same text', ['a', 'a'], 'a'],
    ['the same text after trim', ['a', '  a  '], 'a'],
    ['the same text after the fold', ['a b', 'a\nb'], 'a b'],
    ['two texts the same after the fold', ['a\nb', 'a \r\n b'], 'a b'],
  ])('a repeat of an earlier extra shows once: %s', (_name, extras, want) => {
    expect(never(...extras)).toBe(withExtras(want))
  })

  it('a repeat keeps the place of the first one', () => {
    expect(never('a', 'b', 'a', 'c', 'b')).toBe(withExtras('a', 'b', 'c'))
  })

  it.each([
    ['LF', 'a\nb'],
    ['CR LF', 'a\r\nb'],
    ['CR', 'a\rb'],
    ['spaces and a run of LF', 'a \n\n b'],
    ['VT', 'a\u000bb'],
    ['FF', 'a\u000cb'],
    ['U+0085', 'a\u0085b'],
    ['U+2028', 'a\u2028b'],
    ['U+2029', 'a\u2029b'],
    ['a mixed run of line breaks', 'a\r\n\u2028\u000b\n\u0085b'],
  ])('%s between a and b gives - a b', (_name, extra) => {
    expect(never(extra)).toBe(withExtras('a b'))
  })

  it('three lines become one line', () => {
    expect(never('one\ntwo\nthree')).toBe(withExtras('one two three'))
  })

  it('ESC between a and b gives - a b', () => {
    expect(never('a\u001bb')).toBe(withExtras('a b'))
  })

  it.each([
    ['NUL', 'a\u0000b'],
    ['DEL', 'a\u007fb'],
    ['C1 CSI', 'a\u009bb'],
  ])('%s between a and b gives - a b', (_name, extra) => {
    expect(never(extra)).toBe(withExtras('a b'))
  })

  it('a tab inside an extra stays', () => {
    expect(never('a\tb')).toBe(withExtras('a\tb'))
  })

  it('spaces inside an extra with no line break stay', () => {
    expect(never('a  b')).toBe(withExtras('a  b'))
  })

  it('a faked rule line stays inside its one line', () => {
    const out = never('a\n- Never mind.\u001b[2K')
    expect(out).toBe(withExtras('a - Never mind. [2K'))
    expect(out.split('\n')).toHaveLength(8)
  })

  it('the text holds no line break but the LF between lines, and no control character but a tab', () => {
    const out = never('a\r\nb', 'c\u2028d', 'e\u0085f', 'g\u001b\u0000h', 'i\tj')
    expect(out.split('\n')).toHaveLength(12)
    expect(out).not.toMatch(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]/) // eslint-disable-line no-control-regex -- the test looks for control characters
  })
})

describe('item 7: a config or list of the wrong shape', () => {
  it.each([
    ['a string', 'publish to npm'],
    ['a number', 42],
    ['an object', { 0: 'a', length: 1 }],
    ['true', true],
  ])('a never that is %s gives the 7 lines, with no throw', (_name, value) => {
    expect(() => textLoose({ never: value })).not.toThrow()
    expect(textLoose({ never: value })).toBe(BUILTIN_TEXT)
  })

  it.each([
    ['a string', 'never: [a]'],
    ['a number', 7],
    ['true', true],
  ])('a config that is %s gives the 7 lines, with no throw', (_name, config) => {
    expect(() => textLoose(config)).not.toThrow()
    expect(textLoose(config)).toBe(BUILTIN_TEXT)
  })

  it('list items that are not strings are left out, and the string extras stay in order', () => {
    const items: unknown[] = ['a', 1, null, { text: 'b' }, 'c', undefined, ['d'], true]
    expect(() => never(...items)).not.toThrow()
    expect(never(...items)).toBe(withExtras('a', 'c'))
  })

  it('a list with holes gives only its strings', () => {
    const list: unknown[] = []
    list[0] = 'a'
    list[3] = 'b'
    expect(textLoose({ never: list })).toBe(withExtras('a', 'b'))
  })

  it('a config with no prototype works like a plain one', () => {
    const config = Object.assign(Object.create(null) as object, { never: ['a'] })
    expect(textLoose(config)).toBe(withExtras('a'))
  })

  it('the input config and its never list are not changed', () => {
    const list: unknown[] = ['  a  ', 'b\nc', 1, null, { x: 1 }, 'a', 'Never force-push.']
    const config = { never: list, other: { keep: true } }
    const before = structuredClone(config)
    textLoose(config)
    expect(config).toEqual(before)
    expect(config.never).toBe(list)
    expect(list).toHaveLength(7)
  })

  it('a frozen config and frozen never list work, so nothing is written to them', () => {
    const config = Object.freeze({ never: Object.freeze(['a', ' b ', 2]) })
    expect(() => neverRulesText(config)).not.toThrow()
    expect(neverRulesText(config)).toBe(withExtras('a', 'b'))
  })
})

describe('item 8: the fold takes linear time', () => {
  it('a, 100,000 spaces, LF, 100,000 spaces, b gives - a b in under 1 second', () => {
    const extra = `a${' '.repeat(100_000)}\n${' '.repeat(100_000)}b`
    const start = performance.now()
    const out = never(extra)
    const took = performance.now() - start
    expect(out).toBe(withExtras('a b'))
    expect(took).toBeLessThan(1000)
  })

  it('a, 100,000 spaces, b with no line break keeps the spaces, in under 1 second', () => {
    // The old fold regex /\s*[\r\n]+\s*/g took about 14 s on this (memory cli/fold-lines-linear.md).
    const extra = `a${' '.repeat(100_000)}b`
    const start = performance.now()
    const out = never(extra)
    const took = performance.now() - start
    expect(out).toBe(withExtras(extra))
    expect(took).toBeLessThan(1000)
  })

  it('a, 100,000 line breaks, b gives - a b in under 1 second', () => {
    const extra = `a${'\r\n'.repeat(100_000)}b`
    const start = performance.now()
    const out = never(extra)
    const took = performance.now() - start
    expect(out).toBe(withExtras('a b'))
    expect(took).toBeLessThan(1000)
  })
})

describe('item 9: the core exports the never-rules', () => {
  it('src/core/index.ts gives the same objects as src/core/never/builtin.ts', () => {
    expect(core.BUILTIN_NEVER_RULES).toBe(builtin.BUILTIN_NEVER_RULES)
    expect(core.BUILTIN_NEVER_RULE_IDS).toBe(builtin.BUILTIN_NEVER_RULE_IDS)
    expect(core.neverRulesText).toBe(builtin.neverRulesText)
  })

  it('the core export works as the module one does', () => {
    expect(core.neverRulesText()).toBe(BUILTIN_TEXT)
    expect(core.neverRulesText({ never: ['a'] })).toBe(withExtras('a'))
  })

  it('the core types fit the rules', () => {
    const rule: core.NeverRule = builtin.BUILTIN_NEVER_RULES[1]
    const id: core.NeverRuleId = rule.id
    expect(id).toBe('force-push')
  })
})
