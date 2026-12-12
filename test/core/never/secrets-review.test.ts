// Tests added in review round 1 of HL-216: an empty context line inside a hunk, and
// diffHeaderLines, which gives the lines that name the files. Tokens are built at run time,
// so this file holds no token shape.
import { describe, expect, it } from 'vitest'
import * as core from '../../../src/core/index.js'
import { addedLines, diffHeaderLines, scanSecrets } from '../../../src/core/never/secrets.js'

const ghToken = (): string => ['ghp', 'aB3dE5fG7hJ9kM2nP4qR6sT8uV0wZ1cLaB3d'].join('_')

/** A hunk whose blank context line git printed as an empty line (diff.suppressBlankEmpty). */
const blankContextDiff = (): string =>
  [
    'diff --git a/a.env b/a.env',
    'index 1111111..2222222 100644',
    '--- a/a.env',
    '+++ b/a.env',
    '@@ -1,5 +1,6 @@',
    ' one',
    '-two',
    '+TWO',
    '',
    ' four',
    `+T=${ghToken()}`,
    ' five',
    '',
  ].join('\n')

describe('round 1: an empty line inside a hunk is a context line', () => {
  it('the added lines after it are still read, at the right numbers', () => {
    expect(addedLines(blankContextDiff())).toEqual([
      {
        path: 'a.env',
        lines: [
          { line: 2, text: 'TWO' },
          { line: 5, text: `T=${ghToken()}` },
        ],
      },
    ])
  })

  it('so the scan finds the token after it', () => {
    expect(scanSecrets(addedLines(blankContextDiff()))).toEqual([
      { path: 'a.env', line: 5, kind: 'github-token' },
    ])
  })

  it('an empty line after the hunk counts is not a context line', () => {
    const diff = ['+++ b/a', '@@ -0,0 +1 @@', '+x', '', '+++ b/c', '@@ -0,0 +1 @@', '+y'].join('\n')
    expect(addedLines(diff)).toEqual([
      { path: 'a', lines: [{ line: 1, text: 'x' }] },
      { path: 'c', lines: [{ line: 1, text: 'y' }] },
    ])
  })
})

describe('round 1: diffHeaderLines', () => {
  it('gives every line outside a hunk, and no hunk line', () => {
    const name = `${ghToken()}.txt`
    const diff = [
      `diff --git a/${name} b/${name}`,
      'new file mode 100644',
      'index 0000000..e69de29',
      'diff --git a/a.env b/a.env',
      '--- a/a.env',
      '+++ b/a.env',
      '@@ -1,2 +1,2 @@',
      '-+++ b/old',
      '+--- a/new',
      '',
      'Binary files a/x.png and b/x.png differ',
      '',
    ].join('\n')

    expect(diffHeaderLines(diff)).toEqual([
      `diff --git a/${name} b/${name}`,
      'new file mode 100644',
      'index 0000000..e69de29',
      'diff --git a/a.env b/a.env',
      '--- a/a.env',
      '+++ b/a.env',
      'Binary files a/x.png and b/x.png differ',
    ])
    expect(Object.isFrozen(diffHeaderLines(diff))).toBe(true)
  })

  it('a wrong call throws the fixed TypeError', () => {
    expect(() => diffHeaderLines(5 as unknown as string)).toThrow(
      new TypeError('diffHeaderLines needs the diff text as a string.'),
    )
  })

  it('the core exports it', () => {
    expect(core.diffHeaderLines).toBe(diffHeaderLines)
  })

  it('is linear: 100,000 hunks read in under 2 seconds', () => {
    const diff = '+++ b/a\n' + '@@ -0,0 +1 @@\n+x\n'.repeat(100000)
    const start = performance.now()
    expect(diffHeaderLines(diff)).toEqual(['+++ b/a'])
    expect(performance.now() - start).toBeLessThan(2000)
  })
})
