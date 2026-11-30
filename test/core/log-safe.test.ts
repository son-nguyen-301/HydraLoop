// Test for HL-107 item 12: a log line folds every line break, blanks other control characters
// and takes linear time. From review round 1 in PR #429.
import { describe, expect, it } from 'vitest'
import { createLogger, formatLogLine } from '../../src/core/log.js'

describe('item 12: a safe log line', () => {
  it.each([
    ['VT', 'a\vb', 'a b'],
    ['FF', 'a\fb', 'a b'],
    ['U+0085', 'a\u0085b', 'a b'],
    ['U+2028', 'a\u2028b', 'a b'],
    ['U+2029', 'a\u2029b', 'a b'],
    ['mixed breaks with spaces around', 'a \u2028 \r\n \v b', 'a b'],
  ])('the line break %s folds to one space: %j becomes %j', (_name, message, want) => {
    expect(formatLogLine('info', message)).toBe(`hydraloop: info: ${want}\n`)
  })

  it.each([
    ['ESC', 'a\u001b[1Ab', 'a [1Ab'],
    ['NUL', 'a\u0000b', 'a b'],
    ['BEL', 'a\u0007b', 'a b'],
    ['DEL', 'a\u007fb', 'a b'],
    ['U+009B (CSI)', 'a\u009b2Kb', 'a 2Kb'],
    ['a control character at the end', 'a\u001b', 'a'],
  ])('the control character %s becomes a space: %j becomes %j', (_name, message, want) => {
    expect(formatLogLine('warn', message)).toBe(`hydraloop: warn: ${want}\n`)
  })

  it('a tab inside the text stays', () => {
    expect(formatLogLine('info', 'a\tb')).toBe('hydraloop: info: a\tb\n')
  })

  it('a message of only control characters is blank', () => {
    expect(formatLogLine('error', '\u001b\u0000\u007f')).toBe('hydraloop: error:\n')
  })

  it('a faked error line stays inside the one log line', () => {
    const line = formatLogLine('info', 'x\u001b[2K\rhydraloop: INTERNAL: fake')
    expect(line).toBe('hydraloop: info: x [2K hydraloop: INTERNAL: fake\n')
    expect(line.slice(0, -1)).not.toMatch(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/) // eslint-disable-line no-control-regex -- the test looks for control characters
  })

  it('a long run of spaces takes linear time', () => {
    const message = `a${' '.repeat(200_000)}b`
    const start = performance.now()
    const line = formatLogLine('info', message)
    const took = performance.now() - start
    expect(line).toBe(`hydraloop: info: ${message}\n`)
    // The old regex took about 14 s at 100,000 spaces; linear work takes a few ms.
    expect(took).toBeLessThan(1000)
  })

  it('the logger writes the safe line', () => {
    const lines: string[] = []
    const log = createLogger({ write: (text) => lines.push(text) })
    log.error('a\u001b[1Ab\u2028c')
    expect(lines).toEqual(['hydraloop: error: a [1Ab c\n'])
  })
})
