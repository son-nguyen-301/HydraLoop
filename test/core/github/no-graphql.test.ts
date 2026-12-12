// Acceptance tests for HL-304 items 1 to 5: no file under src/ names GraphQL, gh issue or
// gh pr. The cases come from .hydraloop/specs/HL-304/spec.md.
//
// Item 1 scans the real src/ folder, found from this file's path. Items 2 and 5 build their
// files in temp folders under os.tmpdir() and remove them after each test. No test writes
// under src/. No network.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { scanText, scanTree } from '../../support/no-graphql.js'
import type { GraphqlHit } from '../../support/no-graphql.js'

const SRC = fileURLToPath(new URL('../../../src/', import.meta.url))

/** The temp folders made in this test. afterEach removes them. */
const made: string[] = []

/** Makes a new empty temp folder. */
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'hl-304-'))
  made.push(dir)
  return dir
}

/** Writes a file under root at a path with `/` between parts, making its folders. */
function put(root: string, path: string, text: string): void {
  const file = join(root, ...path.split('/'))
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text, 'utf8')
}

/** One line per hit, as `src/<path>:<line>: <text>`. */
function listHits(hits: readonly GraphqlHit[]): string {
  return hits.map((hit) => `src/${hit.path}:${hit.line}: ${hit.text}`).join('\n')
}

/** The hit scanText gives for a one-line text at path `x.ts`. */
function oneHit(text: string): GraphqlHit[] {
  return [{ path: 'x.ts', line: 1, text }]
}

afterEach(() => {
  for (const dir of made.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('item 1: the real src/ folder', () => {
  it('has no line that names GraphQL, gh issue or gh pr', () => {
    const hits = scanTree(SRC)
    expect(hits, `Banned lines in src/:\n${listHits(hits)}`).toEqual([])
  })
})

describe('item 2: a fake banned file', () => {
  it('gives one hit with its path, line and text, and none once it is gone', () => {
    const root = tempDir()
    put(root, 'clean.ts', 'export const ok = 1\n')
    put(root, 'a/b/fake.ts', "// a fake file\nconst u = '/graphql'\n")
    expect(scanTree(root)).toEqual([{ path: 'a/b/fake.ts', line: 2, text: "const u = '/graphql'" }])

    rmSync(join(root, 'a', 'b', 'fake.ts'))
    expect(scanTree(root)).toEqual([])
  })
})

describe('item 3: scanText flags each banned form', () => {
  it.each([
    "fetch('/graphql')",
    'gh api graphql',
    'GraphQL',
    'GRAPHQL',
    'graphqlUrl',
    'gh issue list',
    'gh pr merge 5',
    'GH PR',
    'gh\tpr',
    'gh   issue',
  ])('flags %j', (line) => {
    expect(scanText('x.ts', line)).toEqual(oneHit(line))
  })

  it.each([
    ['a string', "const cmd = 'gh pr merge 5'"],
    ['a template', 'const url = `${base}/graphql`'],
    ['a plain // comment', '// this calls gh issue list'],
    ['a block comment line', ' * Sends a GraphQL query.'],
    ['a one-line block comment', '/* gh api graphql */'],
  ])('flags the banned text inside %s', (_where, line) => {
    expect(scanText('x.ts', line)).toEqual(oneHit(line.trim()))
  })

  it('gives one hit for a line with two banned forms', () => {
    expect(scanText('x.ts', 'gh api graphql && gh pr merge 5')).toEqual(
      oneHit('gh api graphql && gh pr merge 5'),
    )
  })

  it('gives the hits in line order, with line numbers from 1 and trimmed text', () => {
    const text = [
      'const a = 1',
      "  const u = '/graphql'  ",
      '',
      '\tgh issue list\t',
      'const b = 2',
      '    // GraphQL here',
      'gh pr merge 5',
    ].join('\n')
    expect(scanText('core/x.ts', text)).toEqual([
      { path: 'core/x.ts', line: 2, text: "const u = '/graphql'" },
      { path: 'core/x.ts', line: 4, text: 'gh issue list' },
      { path: 'core/x.ts', line: 6, text: '// GraphQL here' },
      { path: 'core/x.ts', line: 7, text: 'gh pr merge 5' },
    ])
  })

  it('drops a trailing \\r from the text', () => {
    expect(scanText('x.ts', 'ok\r\ngh pr list\r\n')).toEqual([
      { path: 'x.ts', line: 2, text: 'gh pr list' },
    ])
  })
})

describe('item 4: scanText does not flag', () => {
  it.each(['gh prs', 'high issue', 'gh-pr', 'ghpr', 'gh api repos/x', 'graph ql'])(
    'does not flag %j',
    (line) => {
      expect(scanText('x.ts', line)).toEqual([])
    },
  )

  it('gives [] for an empty text', () => {
    expect(scanText('x.ts', '')).toEqual([])
  })

  it.each([
    '// no graphql: why',
    '  /* no graphql: why */',
    '/** no graphql: why */',
    ' * no graphql: why',
    '//no graphql: why',
    '//   no graphql: why',
    '\t//\tno graphql: why',
    '// no graphql: gh issue edit takes a value',
  ])('does not flag the allowed line %j', (line) => {
    expect(scanText('x.ts', line)).toEqual([])
  })

  it.each([
    "fetch('/graphql') // no graphql: why",
    '// No GraphQL: why',
    '// see no graphql: why',
    '// no graphql why',
    '// graphql',
    '# no graphql: why',
  ])('flags the not-allowed line %j', (line) => {
    expect(scanText('x.ts', line)).toEqual(oneHit(line))
  })

  it('allows only the comment line, not the banned lines around it', () => {
    const text = ['// no graphql: the next line is code', "const u = '/graphql'"].join('\n')
    expect(scanText('x.ts', text)).toEqual([
      { path: 'x.ts', line: 2, text: "const u = '/graphql'" },
    ])
  })
})

describe('item 5: scanTree', () => {
  it('reads every file whatever its extension, in every subfolder, in plain sort order', () => {
    const root = tempDir()
    put(root, 'sub/deeper/e.ts', 'gh pr list\n')
    put(root, 'noext', 'gh issue list\n')
    put(root, 'd.md', 'See GraphQL.\n')
    put(root, 'c.json', '{ "url": "/graphql" }\n')
    put(root, 'b.js', "export const u = '/graphql'\n")
    put(root, 'a/b.ts', 'gh api graphql\n')
    put(root, 'a-b.ts', 'GH PR\n')
    put(root, 'Z.ts', 'graphqlUrl\n')
    put(root, 'clean.ts', 'export const ok = 1\n')
    expect(scanTree(root)).toEqual([
      { path: 'Z.ts', line: 1, text: 'graphqlUrl' },
      { path: 'a-b.ts', line: 1, text: 'GH PR' },
      { path: 'a/b.ts', line: 1, text: 'gh api graphql' },
      { path: 'b.js', line: 1, text: "export const u = '/graphql'" },
      { path: 'c.json', line: 1, text: '{ "url": "/graphql" }' },
      { path: 'd.md', line: 1, text: 'See GraphQL.' },
      { path: 'noext', line: 1, text: 'gh issue list' },
      { path: 'sub/deeper/e.ts', line: 1, text: 'gh pr list' },
    ])
  })

  it('handles \\r\\n line ends, with no \\r in the text', () => {
    const root = tempDir()
    put(root, 'win.ts', "const a = 1\r\nconst u = '/graphql'\r\n// no graphql: why\r\n")
    expect(scanTree(root)).toEqual([{ path: 'win.ts', line: 2, text: "const u = '/graphql'" }])
  })

  it('does not follow a symbolic link to a folder or a file outside root', () => {
    const outside = tempDir()
    put(outside, 'bad/fake.ts', "const u = '/graphql'\n")
    const root = tempDir()
    put(root, 'clean.ts', 'export const ok = 1\n')
    symlinkSync(join(outside, 'bad'), join(root, 'linked-dir'), 'dir')
    symlinkSync(join(outside, 'bad', 'fake.ts'), join(root, 'linked-file.ts'), 'file')
    expect(scanTree(root)).toEqual([])
  })

  it('gives [] for an empty folder', () => {
    expect(scanTree(tempDir())).toEqual([])
  })

  it('throws the node:fs error when root is missing', () => {
    const missing = join(tempDir(), 'missing')
    expect(() => scanTree(missing)).toThrow()
    let code: unknown
    try {
      scanTree(missing)
    } catch (err) {
      code = (err as { code?: unknown }).code
    }
    expect(code).toBe('ENOENT')
  })
})
