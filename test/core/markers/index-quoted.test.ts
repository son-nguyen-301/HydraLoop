// Acceptance tests for HL-2011 items 1 to 4 and 6: parseMarkers skips a marker on a quote line
// or in a fenced code block, with one debug line each. The cases come from
// .hydraloop/specs/HL-2011/spec.md ("The rule" and "Acceptance items"). Item 5 is in
// query-quoted.test.ts. Items 7 and 8 are command proofs.
//
// Every body is built here from literal marker text. No GitHub call.
import { describe, expect, it } from 'vitest'
import { parseMarkers } from '../../../src/core/markers/index.js'

const QUOTE = 'marker skipped: in a quote line'
const FENCE = 'marker skipped: in a code fence'

/** parseMarkers with a loose result type, and the debug lines it gave. */
function parseWithLines(text: string): { markers: Record<string, unknown>[]; lines: string[] } {
  const lines: string[] = []
  const markers = parseMarkers(text, { debug: (line) => lines.push(line) }) as unknown as Record<
    string,
    unknown
  >[]
  return { markers, lines }
}

/** A claim marker with a given run, as literal text. */
function mark(run: string): string {
  return `<!-- hydraloop:claim run=${run} -->`
}

/** The parsed claim marker for a run. */
function claim(run: string): Record<string, unknown> {
  return { kind: 'claim', run }
}

/** The runs of the parsed markers, in order. */
function runs(markers: Record<string, unknown>[]): unknown[] {
  return markers.map((marker) => marker.run)
}

describe('item 1: a marker on a quote line is skipped', () => {
  it.each([
    ['> at the start', `> ${mark('a')}`],
    ['> with no space after it', `>${mark('a')}`],
    ['> after one space', ` > ${mark('a')}`],
    ['> after three spaces', `   > ${mark('a')}`],
    ['> after four spaces', `    > ${mark('a')}`],
    ['> after a tab', `\t> ${mark('a')}`],
    ['> after spaces and tabs', ` \t \t> ${mark('a')}`],
    ['>>', `>> ${mark('a')}`],
    ['> >', `> > ${mark('a')}`],
    ['> with text before the marker', `> son wrote: ${mark('a')}`],
    ['> on a later line', `Thanks.\n\n> ${mark('a')}`],
  ])('%s', (_name, body) => {
    expect(parseWithLines(body)).toEqual({ markers: [], lines: [QUOTE] })
  })

  it('gives one skip line per marker on a quote line', () => {
    expect(parseWithLines(`> ${mark('a')} ${mark('b')}`)).toEqual({
      markers: [],
      lines: [QUOTE, QUOTE],
    })
  })

  it('a > b <!-- ... --> still parses: > is not the first character', () => {
    expect(parseWithLines(`a > b ${mark('a')}`)).toEqual({ markers: [claim('a')], lines: [] })
  })

  it('a > after other text on the line does not make a quote line', () => {
    expect(parseWithLines(`x>${mark('a')}\n- > ${mark('b')}`)).toEqual({
      markers: [claim('a'), claim('b')],
      lines: [],
    })
  })

  it('a plain line after a quote line parses', () => {
    expect(parseWithLines(`> ${mark('a')}\n${mark('b')}`)).toEqual({
      markers: [claim('b')],
      lines: [QUOTE],
    })
  })

  it('the line of <!-- counts: a marker that starts on a quote line and ends on a plain one is skipped', () => {
    expect(parseWithLines(`> <!-- hydraloop:claim\nrun=a -->`)).toEqual({
      markers: [],
      lines: [QUOTE],
    })
  })
})

describe('item 2: a marker in a fence is skipped', () => {
  it.each([
    ['a ``` fence', '```', '```'],
    ['a ~~~ fence', '~~~', '~~~'],
    ['a ```` fence', '````', '````'],
    ['a ~~~~~ fence', '~~~~~', '~~~~~'],
    ['a ``` fence with an info string', '```text', '```'],
    ['a ``` fence with a spaced info string', '``` html title', '```'],
    ['a ~~~ fence with an info string', '~~~ yaml', '~~~'],
    ['an opener with one space before it', ' ```', '```'],
    ['an opener with two spaces before it', '  ```', '```'],
    ['an opener with three spaces before it', '   ~~~', '~~~'],
    ['a closer with three spaces before it', '```', '   ```'],
  ])('%s', (_name, opener, closer) => {
    expect(parseWithLines(`${opener}\n${mark('a')}\n${closer}`)).toEqual({
      markers: [],
      lines: [FENCE],
    })
  })

  it('a marker with text before it on a fence line is skipped', () => {
    expect(parseWithLines(`\`\`\`\nsee ${mark('a')} here\n\`\`\``)).toEqual({
      markers: [],
      lines: [FENCE],
    })
  })

  it('a marker on the opener line (in its info string) is skipped', () => {
    expect(parseWithLines(`\`\`\` ${mark('a')}\n\`\`\``)).toEqual({ markers: [], lines: [FENCE] })
    expect(parseWithLines(`~~~${mark('a')}\n~~~`)).toEqual({ markers: [], lines: [FENCE] })
  })

  it('a marker on a closer-like line is skipped, and that line does not close', () => {
    // A closer holds only spaces or tabs after its run, so a line with a marker is not a closer.
    expect(parseWithLines(`\`\`\`\nx\n\`\`\` ${mark('a')}\n${mark('b')}`)).toEqual({
      markers: [],
      lines: [FENCE, FENCE],
    })
  })

  it('gives one skip line per marker in a fence', () => {
    expect(parseWithLines(`\`\`\`\n${mark('a')}\n${mark('b')} ${mark('c')}\n\`\`\``)).toEqual({
      markers: [],
      lines: [FENCE, FENCE, FENCE],
    })
  })

  it('a marker that starts in a fence and ends after the closer is skipped', () => {
    expect(parseWithLines('```\n<!-- hydraloop:claim\n```\nrun=a -->')).toEqual({
      markers: [],
      lines: [FENCE],
    })
  })

  it('a marker that starts on a plain line is not skipped, though its fields cross a fence line', () => {
    // It reads as before: the ``` in its fields part does not parse.
    expect(parseWithLines('x <!-- hydraloop:claim run=a\n```\n-->')).toEqual({
      markers: [],
      lines: ['marker skipped: claim fields do not parse'],
    })
  })
})

describe('item 3: fence edges', () => {
  it('a marker after the closer parses', () => {
    expect(parseWithLines(`\`\`\`\n${mark('a')}\n\`\`\`\n${mark('b')}`)).toEqual({
      markers: [claim('b')],
      lines: [FENCE],
    })
  })

  it('a marker before the opener parses', () => {
    expect(parseWithLines(`${mark('a')}\n\`\`\`\n${mark('b')}\n\`\`\``)).toEqual({
      markers: [claim('a')],
      lines: [FENCE],
    })
  })

  it('a closer with spaces or tabs after it closes', () => {
    expect(parseWithLines(`\`\`\`\n${mark('a')}\n\`\`\` \t \n${mark('b')}`)).toEqual({
      markers: [claim('b')],
      lines: [FENCE],
    })
  })

  it('a longer run closes', () => {
    expect(parseWithLines(`\`\`\`\n${mark('a')}\n\`\`\`\`\`\n${mark('b')}`)).toEqual({
      markers: [claim('b')],
      lines: [FENCE],
    })
  })

  it('a second fence opens after the first closes', () => {
    const body = ['```', mark('a'), '```', mark('b'), '~~~', mark('c'), '~~~', mark('d')].join('\n')
    expect(parseWithLines(body)).toEqual({
      markers: [claim('b'), claim('d')],
      lines: [FENCE, FENCE],
    })
  })

  it('a tilde line does not close a backtick fence', () => {
    expect(parseWithLines(`\`\`\`\n${mark('a')}\n~~~\n${mark('b')}`)).toEqual({
      markers: [],
      lines: [FENCE, FENCE],
    })
  })

  it('a backtick line does not close a tilde fence', () => {
    expect(parseWithLines(`~~~\n${mark('a')}\n\`\`\`\n${mark('b')}`)).toEqual({
      markers: [],
      lines: [FENCE, FENCE],
    })
  })

  it('a shorter run does not close; a run as long as the opener does', () => {
    const body = ['````', mark('a'), '```', mark('b'), '````', mark('c')].join('\n')
    expect(parseWithLines(body)).toEqual({ markers: [claim('c')], lines: [FENCE, FENCE] })
    const tilde = ['~~~~', mark('a'), '~~~', mark('b'), '~~~~', mark('c')].join('\n')
    expect(parseWithLines(tilde)).toEqual({ markers: [claim('c')], lines: [FENCE, FENCE] })
  })

  it('a closer with text after it does not close', () => {
    expect(parseWithLines(`\`\`\`\n${mark('a')}\n\`\`\`x\n${mark('b')}`)).toEqual({
      markers: [],
      lines: [FENCE, FENCE],
    })
    expect(parseWithLines(`~~~\n${mark('a')}\n~~~ end\n${mark('b')}`)).toEqual({
      markers: [],
      lines: [FENCE, FENCE],
    })
  })

  it('a closer with four spaces before it does not close', () => {
    expect(parseWithLines(`\`\`\`\n${mark('a')}\n    \`\`\`\n${mark('b')}`)).toEqual({
      markers: [],
      lines: [FENCE, FENCE],
    })
  })

  it('a fence with no closer hides every later marker, quote lines too', () => {
    const body = ['```', mark('a'), '', 'text', mark('b'), `> ${mark('c')}`, mark('d')].join('\n')
    expect(parseWithLines(body)).toEqual({ markers: [], lines: [FENCE, FENCE, FENCE, FENCE] })
  })

  it.each([
    ['four spaces', '    ```'],
    ['a tab', '\t```'],
    ['a space and a tab', ' \t```'],
    ['four spaces, then tildes', '    ~~~'],
  ])('a line with %s before the fence is not an opener', (_name, line) => {
    expect(parseWithLines(`${line}\n${mark('a')}`)).toEqual({ markers: [claim('a')], lines: [] })
  })

  it('two backticks or two tildes are not an opener', () => {
    expect(parseWithLines(`\`\`\n${mark('a')}\n~~\n${mark('b')}`)).toEqual({
      markers: [claim('a'), claim('b')],
      lines: [],
    })
  })

  it('a backtick opener with a backtick in its info string is not an opener', () => {
    expect(parseWithLines(`\`\`\` a\`b\n${mark('a')}`)).toEqual({
      markers: [claim('a')],
      lines: [],
    })
    expect(parseWithLines(`\`\`\`\`\`\n${mark('a')}`)).toEqual({ markers: [], lines: [FENCE] })
  })

  it('a tilde opener with a backtick in its info string is an opener', () => {
    expect(parseWithLines(`~~~ a\`b\n${mark('a')}\n~~~\n${mark('b')}`)).toEqual({
      markers: [claim('b')],
      lines: [FENCE],
    })
  })

  it('\\r\\n line ends work like \\n', () => {
    const body = ['```', mark('a'), '```', mark('b'), `> ${mark('c')}`, mark('d')].join('\r\n')
    expect(parseWithLines(body)).toEqual({
      markers: [claim('b'), claim('d')],
      lines: [FENCE, QUOTE],
    })
  })

  it('lone \\r line ends work like \\n', () => {
    const body = ['```', mark('a'), '```', mark('b'), `> ${mark('c')}`, mark('d')].join('\r')
    expect(parseWithLines(body)).toEqual({
      markers: [claim('b'), claim('d')],
      lines: [FENCE, QUOTE],
    })
  })

  it('a lone \\r ends a quote line', () => {
    expect(parseWithLines(`> quote\r${mark('a')}`)).toEqual({ markers: [claim('a')], lines: [] })
  })

  it('mixed line ends in one body', () => {
    const body = `~~~\r\n${mark('a')}\r~~~\n${mark('b')}\r\n> ${mark('c')}\r${mark('d')}`
    expect(parseWithLines(body)).toEqual({
      markers: [claim('b'), claim('d')],
      lines: [FENCE, QUOTE],
    })
  })
})

describe('item 4: quoted fences, old markers, skip lines and order', () => {
  it('a quoted fence is skipped as a quote line, and a plain line after it parses', () => {
    const body = ['> ```', `> ${mark('a')}`, '> ```', mark('b')].join('\n')
    expect(parseWithLines(body)).toEqual({ markers: [claim('b')], lines: [QUOTE] })
  })

  it('a marker on a quoted opener line is a quote line skip', () => {
    expect(parseWithLines(`> \`\`\` ${mark('a')}\n> \`\`\``)).toEqual({
      markers: [],
      lines: [QUOTE],
    })
  })

  it('a quote line never opens a fence', () => {
    // No closer follows, so a fence would hide b. A quoted ``` opens nothing.
    expect(parseWithLines(`> \`\`\`\n${mark('b')}`)).toEqual({ markers: [claim('b')], lines: [] })
    expect(parseWithLines(`  > ~~~\n${mark('b')}`)).toEqual({ markers: [claim('b')], lines: [] })
  })

  it('a quote line inside a fence is a fence line', () => {
    expect(parseWithLines(`\`\`\`\n> ${mark('a')}\n\`\`\``)).toEqual({
      markers: [],
      lines: [FENCE],
    })
  })

  it.each([
    ['hk-loop: in a quote line', '> <!-- hk-loop:claim -->', QUOTE],
    ['hk-loop: in a fence', '```\n<!-- hk-loop:review round=1 -->\n```', FENCE],
    ['runner: in a quote line', '> <!-- runner:fixed -->', QUOTE],
    ['runner: in a fence', '~~~\n<!-- runner:claim -->\n~~~', FENCE],
    ['hk-loop: in a quoted fence', '> ```\n> <!-- hk-loop:claim -->\n> ```', QUOTE],
  ])('an old %s is skipped', (_name, body, line) => {
    expect(parseWithLines(body)).toEqual({ markers: [], lines: [line] })
  })

  it('an old marker on a plain line after a fence still parses', () => {
    expect(parseWithLines('```\n<!-- hk-loop:claim -->\n```\n<!-- hk-loop:claim -->')).toEqual({
      markers: [{ kind: 'claim', run: 'legacy', legacy: true }],
      lines: [FENCE],
    })
  })

  it.each([
    ['an unknown kind in a quote line', '> <!-- hydraloop:nope run=a -->', QUOTE],
    ['an unknown kind in a fence', '```\n<!-- hydraloop:nope run=a -->\n```', FENCE],
    ['an unknown old kind in a quote line', '> <!-- hk-loop:landed -->', QUOTE],
    ['an unknown old kind in a fence', '```\n<!-- runner:landed -->\n```', FENCE],
    ['fields that do not parse in a quote line', '> <!-- hydraloop:claim run=a junk -->', QUOTE],
    ['no valid run in a fence', '```\n<!-- hydraloop:claim run=-a -->\n```', FENCE],
    ['an unknown key in a quote line', '> <!-- hydraloop:claim run=a foo=1 -->', QUOTE],
    [
      'a bad field in a fence',
      '```\n<!-- hydraloop:review run=a round=0 stage=nope -->\n```',
      FENCE,
    ],
  ])('a skipped marker with %s gives only the skip line', (_name, body, line) => {
    expect(parseWithLines(body)).toEqual({ markers: [], lines: [line] })
  })

  it('kept markers and debug lines stay in text order', () => {
    const body = [
      '<!-- hydraloop:claim run=a foo=1 -->',
      `> ${mark('b')}`,
      '```',
      mark('c'),
      '```',
      mark('d'),
      '<!-- hydraloop:nope run=e -->',
      '> ```',
      `> ${mark('f')}`,
      '> ```',
      '~~~',
      mark('g'),
      '~~~',
      `x ${mark('h')}`,
      '<!-- hk-loop:landed -->',
      `> ${mark('i')}`,
      mark('j'),
    ].join('\n')
    const { markers, lines } = parseWithLines(body)
    expect(runs(markers)).toEqual(['a', 'd', 'h', 'j'])
    expect(lines).toEqual([
      'marker key ignored: claim foo',
      QUOTE,
      FENCE,
      'marker skipped: unknown kind nope',
      QUOTE,
      FENCE,
      'marker skipped: unknown old kind hk-loop:landed',
      QUOTE,
    ])
  })

  it('gives the same markers with no debug hook', () => {
    const body = [`> ${mark('a')}`, '```', mark('b'), '```', mark('c')].join('\n')
    expect(runs(parseMarkers(body) as unknown as Record<string, unknown>[])).toEqual(['c'])
  })
})

describe('item 6: speed', () => {
  /** A block of 10 lines: a ``` fence, a quote line, a plain marker, a ~~~ fence, a quoted ```. */
  const BLOCK = [
    '```',
    mark('a'),
    '```',
    `> ${mark('b')}`,
    mark('c'),
    'plain text a > b',
    '~~~ yaml',
    mark('d'),
    '~~~',
    '> ```',
  ].join('\n')

  it('a body of 100 000 lines that mixes fences, quote lines and markers parses in under 2 s', () => {
    const body = Array.from({ length: 10_000 }, () => BLOCK).join('\n')
    expect(body.split('\n')).toHaveLength(100_000)
    const lines: string[] = []
    const start = performance.now()
    const markers = parseMarkers(body, { debug: (line) => lines.push(line) })
    const took = performance.now() - start
    expect(took).toBeLessThan(2000)
    expect(markers).toHaveLength(10_000)
    expect(markers.every((marker) => marker.run === 'c')).toBe(true)
    expect(lines).toHaveLength(30_000)
  })

  it('an unclosed fence over 100 000 marker lines parses in under 2 s', () => {
    const body = `\`\`\`\n${Array.from({ length: 99_999 }, () => mark('a')).join('\n')}`
    let count = 0
    const start = performance.now()
    const markers = parseMarkers(body, {
      debug: (line) => {
        if (line === FENCE) {
          count += 1
        }
      },
    })
    expect(performance.now() - start).toBeLessThan(2000)
    expect(markers).toEqual([])
    expect(count).toBe(99_999)
  })

  it('100 000 lines with one marker at the end parses in under 2 s', () => {
    const body = `${'> quote\n```\n'.repeat(50_000)}${mark('a')}`
    const lines: string[] = []
    const start = performance.now()
    const markers = parseMarkers(body, { debug: (line) => lines.push(line) })
    expect(performance.now() - start).toBeLessThan(2000)
    // Each ``` line opens or closes; 50 000 of them leave the fence closed.
    expect(markers).toEqual([claim('a')])
    expect(lines).toEqual([])
  })
})
