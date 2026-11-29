// Acceptance test for HL-110 item 6, with the parts of items 4 and 5 it can check:
// AGENTS.md holds the "Hard rules" and "Who may merge" sections of CLAUDE.md word for word,
// and names CLAUDE.md as the source before the first copied section.
//
// A section runs from its exact `## ` heading line up to, not including, the next line that
// starts with `## `, or to the end of the file. Headings match as whole lines, case-sensitive.
// The test reads only repo files. No network.
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))

/** The sections AGENTS.md copies from CLAUDE.md, as their exact heading lines. */
const COPIED = ['## Hard rules', '## Who may merge'] as const

/** Reads a repo file, or gives null when it does not exist. */
function readRepoFile(name: string): string | null {
  const path = ROOT + name
  return existsSync(path) ? readFileSync(path, 'utf8') : null
}

/** The index of each line that is exactly the heading. */
function headingLines(text: string, heading: string): number[] {
  const found: number[] = []
  text.split('\n').forEach((line, index) => {
    if (line === heading) {
      found.push(index)
    }
  })
  return found
}

/**
 * The section that starts at the first line that is exactly `heading`, up to, not including,
 * the next line that starts with `## `, or to the end of the text. Null when no line is the
 * heading.
 */
function readSection(text: string, heading: string): string | null {
  const lines = text.split('\n')
  const start = lines.indexOf(heading)
  if (start === -1) {
    return null
  }
  let end = start + 1
  while (end < lines.length && !lines[end].startsWith('## ')) {
    end++
  }
  return lines.slice(start, end).join('\n')
}

/** True when the section holds a non-blank line after its heading. */
function hasBody(section: string): boolean {
  return section
    .split('\n')
    .slice(1)
    .some((line) => line.trim() !== '')
}

describe('the section reader', () => {
  const doc = [
    '# Title',
    '',
    '## Hard rules',
    '',
    '1. Rule one.',
    '### A sub heading stays in the section',
    '2. Rule two.',
    '',
    '## Who may merge',
    '',
    'Son merges.',
    '',
  ].join('\n')

  it('reads a section in the middle, up to the next ## line', () => {
    expect(readSection(doc, '## Hard rules')).toBe(
      [
        '## Hard rules',
        '',
        '1. Rule one.',
        '### A sub heading stays in the section',
        '2. Rule two.',
        '',
      ].join('\n'),
    )
  })

  it('reads a section at the end of the file, to the end', () => {
    expect(readSection(doc, '## Who may merge')).toBe(
      ['## Who may merge', '', 'Son merges.', ''].join('\n'),
    )
  })

  it('reads a last section with no newline at the end', () => {
    expect(readSection('# T\n\n## Who may merge\n\nSon merges.', '## Who may merge')).toBe(
      '## Who may merge\n\nSon merges.',
    )
  })

  it('gives null for a missing section', () => {
    expect(readSection('# Title\n\n## Build and test\n\nRun it.\n', '## Hard rules')).toBeNull()
    expect(readSection('', '## Hard rules')).toBeNull()
  })

  it('makes the sections differ when one line changes', () => {
    const changed = doc.replace('2. Rule two.', '2. Rule 2.')
    expect(readSection(changed, '## Hard rules')).not.toBe(readSection(doc, '## Hard rules'))
    expect(readSection(changed, '## Who may merge')).toBe(readSection(doc, '## Who may merge'))
  })

  it('makes the sections differ when a line is added at the end of a section', () => {
    const added = doc.replace('Son merges.\n', 'Son merges.\nAnyone merges.\n')
    expect(readSection(added, '## Who may merge')).not.toBe(readSection(doc, '## Who may merge'))
  })

  it.each([
    ['a longer heading', '## Hard rules for X'],
    ['a level 3 heading', '### Hard rules'],
    ['a level 1 heading', '# Hard rules'],
    ['another case', '## Hard Rules'],
    ['a lower case heading', '## hard rules'],
    ['a leading space', ' ## Hard rules'],
    ['a trailing space', '## Hard rules '],
    ['a heading in a sentence', 'See ## Hard rules below.'],
  ])('does not match %s', (_name, lookAlike) => {
    const text = ['# Title', '', lookAlike, '', '1. Rule one.', ''].join('\n')
    expect(readSection(text, '## Hard rules')).toBeNull()
    expect(headingLines(text, '## Hard rules')).toEqual([])
  })

  it('skips a look-alike heading and reads the real one', () => {
    const text = ['## Hard rules for X', 'wrong', '## Hard rules', 'right', ''].join('\n')
    expect(readSection(text, '## Hard rules')).toBe('## Hard rules\nright\n')
  })

  it('ends a section at a look-alike ## heading too', () => {
    const text = ['## Hard rules', 'one', '## Hard rules for X', 'two', ''].join('\n')
    expect(readSection(text, '## Hard rules')).toBe('## Hard rules\none')
  })

  it('tells a section with a body from an empty one', () => {
    expect(hasBody('## Hard rules\n\n1. Rule one.\n')).toBe(true)
    expect(hasBody('## Hard rules\n\n  \n')).toBe(false)
    expect(hasBody('## Hard rules')).toBe(false)
  })
})

describe('AGENTS.md copies CLAUDE.md', () => {
  it('CLAUDE.md exists', () => {
    expect(readRepoFile('CLAUDE.md'), 'CLAUDE.md is missing').not.toBeNull()
  })

  it('AGENTS.md exists', () => {
    expect(readRepoFile('AGENTS.md'), 'AGENTS.md is missing').not.toBeNull()
  })

  describe.each(COPIED)('section %s', (heading) => {
    it('is in CLAUDE.md once and is not empty', () => {
      const claude = readRepoFile('CLAUDE.md') ?? ''
      expect(headingLines(claude, heading), `CLAUDE.md: "${heading}" lines`).toHaveLength(1)
      const section = readSection(claude, heading)
      expect(section, `CLAUDE.md has no "${heading}" section`).not.toBeNull()
      expect(hasBody(section ?? ''), `CLAUDE.md "${heading}" is empty`).toBe(true)
    })

    it('is in AGENTS.md once', () => {
      const agents = readRepoFile('AGENTS.md') ?? ''
      expect(headingLines(agents, heading), `AGENTS.md: "${heading}" lines`).toHaveLength(1)
    })

    it('is the same in AGENTS.md as in CLAUDE.md, word for word', () => {
      const claude = readSection(readRepoFile('CLAUDE.md') ?? '', heading)
      const agents = readSection(readRepoFile('AGENTS.md') ?? '', heading)
      expect(claude, `CLAUDE.md has no "${heading}" section`).not.toBeNull()
      expect(agents, `AGENTS.md has no "${heading}" section`).not.toBeNull()
      expect(agents).toBe(claude)
    })
  })

  it('names `CLAUDE.md` as the source on a line before the first copied section', () => {
    const agents = readRepoFile('AGENTS.md') ?? ''
    const lines = agents.split('\n')
    const starts = COPIED.map((heading) => lines.indexOf(heading)).filter((index) => index !== -1)
    expect(starts, 'AGENTS.md has no copied section').not.toEqual([])
    const before = lines.slice(0, Math.min(...starts))
    const names = before.filter((line) => line.includes('`CLAUDE.md`') && /\bsource\b/.test(line))
    expect(
      names,
      'no line before the first copied section names `CLAUDE.md` as the source',
    ).not.toEqual([])
  })
})
