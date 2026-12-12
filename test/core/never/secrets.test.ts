// Acceptance tests for HL-216 items 1 to 7 and 10: scanSecrets and addedLines, the token scan
// in the core. The cases come from .hydraloop/specs/HL-216/spec.md.
//
// Both functions are pure, so no test runs git or touches the network. Every token-shaped
// string is built at run time: the scan reads the added lines of this PR's own diff, so this
// file must hold no token shape as written text.
import { describe, expect, it } from 'vitest'
import * as core from '../../../src/core/index.js'
import type {
  ScanFile as CoreScanFile,
  ScanLine as CoreScanLine,
  SecretFinding as CoreSecretFinding,
  SecretKind as CoreSecretKind,
} from '../../../src/core/index.js'
import { addedLines, scanSecrets } from '../../../src/core/never/secrets.js'
import type { ScanFile, SecretFinding, SecretKind } from '../../../src/core/never/secrets.js'

const SCAN_MESSAGE = 'scanSecrets needs a list of files, each { path, lines: [{ line, text }] }.'
const DIFF_MESSAGE = 'addedLines needs the diff text as a string.'

// ---------------------------------------------------------------- builders

/** Letters and digits with no placeholder word in them, in any case. */
const ALNUM = 'aB3dE5fG7hJ9kM2nP4qR6sT8uV0wZ1cL'

/** n letters and digits, with many different characters. */
function mixed(n: number): string {
  return ALNUM.repeat(Math.ceil(n / ALNUM.length)).slice(0, n)
}

/** Upper-case letters and digits for an AKIA body. */
const UPPER = 'Q3R7T2W9Z4K8M1P6N5'

/** 32 hex digits with 16 different characters. */
const HEX32 = '0123456789abcdef'.repeat(2)
const HEX31 = HEX32.slice(0, 31)

/** Each token prefix, put together at run time. */
const GHP = ['gh', 'p_'].join('')
const PAT = ['github', 'pat', ''].join('_')
const SK = ['s', 'k-'].join('')
const AKIA = ['AK', 'IA'].join('')
const slackPrefix = (letter: string): string => ['xo', 'x', letter, '-'].join('')

/** A classic GitHub token with a body of n letters and digits. */
const ghp = (n = 36): string => GHP + mixed(n)
/** An sk- key: 20 letters, digits, _ and -, with letters and digits. */
const skKey = (): string => SK + 'aB3_dE5-fG7hJ9kM2nP4'
/** A Slack token: xoxb- and a body with digits. */
const slack = (letter = 'b'): string => slackPrefix(letter) + '1234567890-aBcDeFgH'
/** An AWS key id: AKIA and 16 upper-case letters or digits. */
const aws = (): string => AKIA + UPPER.slice(0, 16)
/** A hex secret after a name that holds KEY. */
const namedHex = (): string => 'API_KEY=' + HEX32

/** Scans one line of one file and gives the findings. */
function scanLine(text: string, line = 7, path = 'src/a.ts'): readonly SecretFinding[] {
  return scanSecrets([{ path, lines: [{ line, text }] }])
}

/** The one finding a line gives, or the empty list. */
function expectKind(text: string, kind: SecretKind | undefined): void {
  const found = scanLine(text)
  if (kind === undefined) {
    expect(found).toEqual([])
  } else {
    expect(found).toEqual([{ path: 'src/a.ts', line: 7, kind }])
  }
}

interface Row {
  readonly name: string
  readonly text: string
  readonly kind: SecretKind | undefined
}

const hit = (name: string, text: string, kind: SecretKind): Row => ({ name, text, kind })
const miss = (name: string, text: string): Row => ({ name, text, kind: undefined })

function checkRows(rows: readonly Row[]): void {
  for (const row of rows) {
    it(`${row.kind === undefined ? 'no finding' : row.kind}: ${row.name}`, () => {
      expectKind(row.text, row.kind)
    })
  }
}

/** What a call threw, or undefined. */
function thrown(fn: () => unknown): unknown {
  try {
    fn()
  } catch (error) {
    return error
  }
  return undefined
}

function expectTypeError(fn: () => unknown, message: string): void {
  const error = thrown(fn)
  expect(error).toBeInstanceOf(TypeError)
  expect((error as TypeError).message).toBe(message)
}

/** Calls scanSecrets with any value, as a wrong caller would. */
const scanAny = (value: unknown): unknown => scanSecrets(value as readonly ScanFile[])
/** Calls addedLines with any value, as a wrong caller would. */
const readAny = (value: unknown): unknown => addedLines(value as string)

/** A Proxy handler whose every trap throws. */
const THROWING_HANDLER = new Proxy(
  {},
  {
    get: () => () => {
      throw new Error('trap 1a2b3c4d5e6f')
    },
  },
) as ProxyHandler<object>

function revoked<T extends object>(target: T): T {
  const { proxy, revoke } = Proxy.revocable(target, {})
  revoke()
  return proxy
}

// ---------------------------------------------------------------- item 1

describe('item 1: the issue check', () => {
  it('finds a fake ghp_ token built at run time', () => {
    const token = [GHP.slice(0, 3), mixed(36)].join('_')
    const found = scanSecrets([{ path: '.env', lines: [{ line: 3, text: `GH_TOKEN=${token}` }] }])

    expect(found).toEqual([{ path: '.env', line: 3, kind: 'github-token' }])
  })

  it('allows a placeholder: ghp_ and 36 x', () => {
    expectKind(GHP + 'x'.repeat(36), undefined)
  })
})

// ---------------------------------------------------------------- item 2

describe('item 2: shape 1, ghp_ and its kin', () => {
  checkRows([
    hit('ghp_ and 36 at the start', ghp(36), 'github-token'),
    miss('ghp_ and 35', ghp(35)),
    hit('ghp_ and 40', ghp(40), 'github-token'),
    hit('gho_', 'gho_' + mixed(36), 'github-token'),
    hit('ghu_', 'ghu_' + mixed(36), 'github-token'),
    hit('ghs_', 'ghs_' + mixed(36), 'github-token'),
    hit('ghr_', 'ghr_' + mixed(36), 'github-token'),
    miss('ghx_ is not a prefix', 'ghx_' + mixed(36)),
    miss('GHP_ in upper case is not a prefix', GHP.toUpperCase() + mixed(36)),
    hit('after a space', `token ${ghp()}`, 'github-token'),
    hit('after a quote', `"${ghp()}"`, 'github-token'),
    hit('after an underscore', `a_${ghp()}`, 'github-token'),
    hit('after =', `GH_TOKEN=${ghp()}`, 'github-token'),
    miss('right after a letter', `x${ghp()}`),
    miss('right after a digit', `1${ghp()}`),
    miss('the run ends at _ after 20', GHP + mixed(20) + '_' + mixed(16)),
    hit('the run ends at - after 36', GHP + mixed(36) + '-rest', 'github-token'),
  ])
})

describe('item 2: shape 2, github_pat_', () => {
  checkRows([
    hit('github_pat_ and 22', PAT + '11ABCDEFG0_' + mixed(11), 'github-token'),
    miss('github_pat_ and 21', PAT + '11ABCDEFG0_' + mixed(10)),
    hit('github_pat_ and 82', PAT + mixed(40) + '_' + mixed(41), 'github-token'),
    hit('after a space', `x ${PAT}${mixed(22)}`, 'github-token'),
    miss('right after a letter', `a${PAT}${mixed(22)}`),
    miss('right after a digit', `9${PAT}${mixed(22)}`),
  ])
})

describe('item 2: shape 3, sk-', () => {
  checkRows([
    hit('sk- and 20 with a letter and a digit', SK + mixed(20), 'sk-key'),
    miss('sk- and 19', SK + mixed(19)),
    hit('sk- with _ and - in the body', skKey(), 'sk-key'),
    miss('sk- and 20 letters, no digit', SK + 'abcdefghijklmnopqrst'),
    miss('sk- and 20 digits, no letter', SK + '01234567890123456789'),
    miss('sk- and 20 of only _ and - and letters', SK + 'abc_def-ghi_jkl-mnop'),
    hit('after a space', `key ${SK}${mixed(24)}`, 'sk-key'),
    hit('after a quote', `'${SK}${mixed(24)}'`, 'sk-key'),
    miss('task-... is not sk-', `task-${mixed(24)}`),
    miss('disk-... is not sk-', `disk-${mixed(24)}`),
    miss('right after a digit', `1${SK}${mixed(24)}`),
    hit(
      'a run with no digit is skipped and the scan goes on',
      `${SK}abcdefghijklmnopqrstuv ${SK}${mixed(20)}`,
      'sk-key',
    ),
  ])
})

describe('item 2: shape 4, Slack tokens', () => {
  checkRows([
    hit('xoxa-', slack('a'), 'slack-token'),
    hit('xoxb-', slack('b'), 'slack-token'),
    hit('xoxp-', slack('p'), 'slack-token'),
    hit('xoxo-', slack('o'), 'slack-token'),
    hit('xoxs-', slack('s'), 'slack-token'),
    hit('xoxr-', slack('r'), 'slack-token'),
    miss('xoxz- is not a prefix', slackPrefix('z') + '1234567890-aBcDeFgH'),
    miss('xoxb- with no digit', slackPrefix('b') + 'abcdefghijkl-mnop'),
    hit('xoxb- and 10 with a digit', slackPrefix('b') + '12345abcde', 'slack-token'),
    miss('xoxb- and 9', slackPrefix('b') + '12345abcd'),
    hit('after a space', `slack ${slack()}`, 'slack-token'),
    miss('right after a letter', `a${slack()}`),
  ])
})

describe('item 2: shape 5, AKIA', () => {
  checkRows([
    hit('AKIA and 16 at the end of the text', aws(), 'aws-key'),
    miss('AKIA and 15', AKIA + UPPER.slice(0, 15)),
    miss('AKIA and 17', AKIA + UPPER.slice(0, 17)),
    hit('AKIA and 16, then a quote', `"${aws()}"`, 'aws-key'),
    hit('AKIA and 16, then _', `${aws()}_x`, 'aws-key'),
    hit('AKIA and 16, then a space', `${aws()} rest`, 'aws-key'),
    miss('AKIA and 16, then a lower-case letter', `${aws()}a`),
    miss('AKIA and 16 with a lower-case letter in it', AKIA + 'q3R7T2W9Z4K8M1P6'),
    hit('after =', `AWS_ACCESS_KEY_ID=${aws()}`, 'aws-key'),
    miss('right after a letter', `x${aws()}`),
    miss('right after a digit', `0${aws()}`),
  ])
})

describe('item 2: shape 6, hex after a key or token name', () => {
  checkRows([
    hit('API_KEY= and 32 hex', 'API_KEY=' + HEX32, 'named-hex'),
    miss('API_KEY= and 31 hex', 'API_KEY=' + HEX31),
    hit('API_KEY= and 40 hex', 'API_KEY=' + HEX32 + 'abcdef01', 'named-hex'),
    hit('upper-case hex', 'API_KEY=' + HEX32.toUpperCase(), 'named-hex'),
    miss('a letter right after the run', 'API_KEY=' + HEX32 + 'g'),
    miss('an upper-case letter right after the run', 'API_KEY=' + HEX32 + 'Z'),
    miss('a letter right before the run', 'API_KEY=g' + HEX32),
    hit('a dash right after the run', 'API_KEY=' + HEX32 + '-x', 'named-hex'),
    hit('a name with token', 'auth_token=' + HEX32, 'named-hex'),
    hit('a name with Key in mixed case', 'apiKey=' + HEX32, 'named-hex'),
    hit('a name with . and -', 'my.access-token=' + HEX32, 'named-hex'),
    hit('a name with key inside a word', 'monkey=' + HEX32, 'named-hex'),
    miss('a name with no key or token: SECRET', 'SECRET=' + HEX32),
    miss('a name with no key or token: password', 'password: ' + HEX32),
    miss('a name with no key or token: sha', 'sha=' + HEX32),
    miss('no name at all', '= ' + HEX32),
    miss('a name and no separator', 'API_KEY ' + HEX32),
    miss('a name and a separator not in the list', 'API_KEY -> ' + HEX32),
    hit('separator =', 'key=' + HEX32, 'named-hex'),
    hit('separator :', 'key:' + HEX32, 'named-hex'),
    hit('separator =>', 'key=>' + HEX32, 'named-hex'),
    hit('spaces around =', 'API_KEY  =  ' + HEX32, 'named-hex'),
    hit('spaces around =>', 'token => ' + HEX32, 'named-hex'),
    hit('JSON quotes', `"apiKey": "${HEX32}"`, 'named-hex'),
    hit('single quotes', `'access_token' = '${HEX32}'`, 'named-hex'),
    hit('a quote after = and no spaces', `KEY="${HEX32}"`, 'named-hex'),
    hit('the name after a space', `export API_KEY=${HEX32}`, 'named-hex'),
    hit('the name after $', `$API_KEY=${HEX32}`, 'named-hex'),
    hit(
      'the name starts at the start of a 64-character window',
      'KEY' + 'q'.repeat(60) + '=' + HEX32,
      'named-hex',
    ),
    miss(
      'key is 65 characters before the run, so outside the window',
      'KEY' + 'q'.repeat(61) + '=' + HEX32,
    ),
    miss(
      'the name starts more than 64 characters before the run',
      'TOKEN_' + 'q'.repeat(70) + '=' + HEX32,
    ),
    hit(
      'a long name whose key is inside the window',
      'q'.repeat(70) + '_TOKEN=' + HEX32,
      'named-hex',
    ),
  ])
})

describe('item 2: kind, path and line', () => {
  it('each shape gives its kind with the path and line of the input', () => {
    const texts: [string, SecretKind][] = [
      [ghp(), 'github-token'],
      [PAT + mixed(22), 'github-token'],
      [skKey(), 'sk-key'],
      [slack(), 'slack-token'],
      [aws(), 'aws-key'],
      [namedHex(), 'named-hex'],
    ]
    const found = scanSecrets([
      {
        path: 'config/app.env',
        lines: texts.map(([text], index) => ({ line: 10 + index * 3, text })),
      },
    ])

    expect(found).toEqual(
      texts.map(([, kind], index) => ({ path: 'config/app.env', line: 10 + index * 3, kind })),
    )
  })

  it('a line with no shape gives nothing, and an empty text is fine', () => {
    expect(
      scanSecrets([
        {
          path: 'a.md',
          lines: [
            { line: 1, text: '' },
            { line: 2, text: 'plain words, sk-1, xxx, AKIA' },
          ],
        },
      ]),
    ).toEqual([])
  })
})

// ---------------------------------------------------------------- item 3

describe('item 3: placeholders', () => {
  checkRows([
    miss('ghp_ and 36 x', GHP + 'x'.repeat(36)),
    miss('ghp_ and 4 different characters', GHP + 'abcd'.repeat(9)),
    miss('ghp_ and 4 different characters in mixed case', GHP + 'aAbBcCdD'.repeat(4) + 'aAbB'),
    hit('ghp_ and 5 different characters', GHP + 'abcde'.repeat(8).slice(0, 36), 'github-token'),
    miss('AKIA and 16 X', AKIA + 'X'.repeat(16)),
    miss('AKIA and 4 different characters', AKIA + 'AB12'.repeat(4)),
    hit('AKIA and 5 different characters', AKIA + 'AB123'.repeat(4).slice(0, 16), 'aws-key'),
    miss('the AWS docs key, with EXAMPLE', AKIA + 'IOSFODNN7' + 'EXAMPLE'),
    miss('API_KEY= and 32 zeros', 'API_KEY=' + '0'.repeat(32)),
    miss('API_KEY= and abab...', 'API_KEY=' + 'ab'.repeat(16)),
    hit('API_KEY= and 5 different hex digits', 'API_KEY=' + '01234'.repeat(7), 'named-hex'),
    miss('sk- with your', SK + 'your-token-here-0123456789'),
    miss('sk- and 2 different characters', SK + 'a1'.repeat(10)),
    miss('slack with 3 different characters', slackPrefix('b') + '1a-1a-1a-1a'),
    miss('xxx alone', 'xxx'),
    miss('TOKEN=your-token-here', 'TOKEN=your-token-here'),
    hit('xxx in a body is not xxxx', GHP + 'xxx' + mixed(36), 'github-token'),
  ])

  const WORDS = ['xxxx', 'your', 'example', 'placeholder', 'changeme', 'redacted']
  const cases = (word: string): string[] => [
    word,
    word.toUpperCase(),
    word.charAt(0).toUpperCase() + word.slice(1),
  ]
  for (const word of WORDS) {
    for (const form of cases(word)) {
      it(`a body with ${form} passes`, () => {
        expectKind(GHP + mixed(20) + form + mixed(20), undefined)
        expectKind(PAT + form + '_' + mixed(22), undefined)
        expectKind(SK + mixed(20) + '-' + form, undefined)
      })
    }
  }
})

// ---------------------------------------------------------------- item 4

describe('item 4: one finding per line, in table order', () => {
  checkRows([
    hit('AKIA first, then ghp_: the ghp_ shape wins', `${aws()} ${ghp()}`, 'github-token'),
    hit('a hex key first, then sk-: sk- wins', `${namedHex()} ${skKey()}`, 'sk-key'),
    hit('AKIA first, then Slack: Slack wins', `${aws()} ${slack()}`, 'slack-token'),
    hit('sk- first, then github_pat_', `${skKey()} ${PAT}${mixed(22)}`, 'github-token'),
    hit('two ghp_ tokens give one finding', `${ghp()} ${ghp(40)}`, 'github-token'),
    hit(
      'a placeholder ghp_ does not hide a real sk- on the same line',
      `${GHP}${'x'.repeat(36)} ${skKey()}`,
      'sk-key',
    ),
    hit(
      'a placeholder ghp_ does not hide a real ghp_ later on the line',
      `${GHP}${'x'.repeat(36)} ${ghp()}`,
      'github-token',
    ),
  ])

  it('findings come file by file, line by line, in input order', () => {
    const found = scanSecrets([
      {
        path: 'b.txt',
        lines: [
          { line: 9, text: aws() },
          { line: 2, text: 'clean' },
          { line: 3, text: ghp() },
        ],
      },
      { path: 'empty.txt', lines: [] },
      { path: 'a.txt', lines: [{ line: 1, text: slack() }] },
      { path: 'b.txt', lines: [{ line: 1, text: namedHex() }] },
    ])

    expect(found).toEqual([
      { path: 'b.txt', line: 9, kind: 'aws-key' },
      { path: 'b.txt', line: 3, kind: 'github-token' },
      { path: 'a.txt', line: 1, kind: 'slack-token' },
      { path: 'b.txt', line: 1, kind: 'named-hex' },
    ])
  })

  it('the result and each finding are frozen', () => {
    const found = scanSecrets([
      {
        path: 'a.txt',
        lines: [
          { line: 1, text: ghp() },
          { line: 2, text: skKey() },
        ],
      },
    ])

    expect(Array.isArray(found)).toBe(true)
    expect(found).toHaveLength(2)
    expect(Object.isFrozen(found)).toBe(true)
    for (const finding of found) {
      expect(Object.isFrozen(finding)).toBe(true)
    }
    expect(() => {
      ;(found as SecretFinding[]).push({ path: 'x', line: 1, kind: 'aws-key' })
    }).toThrow(TypeError)
    expect(() => {
      ;(found[0] as { line: number }).line = 5
    }).toThrow(TypeError)
  })

  it('an empty scan gives a frozen empty list', () => {
    const found = scanSecrets([])

    expect(found).toEqual([])
    expect(Object.isFrozen(found)).toBe(true)
  })

  it('no finding holds the token text', () => {
    const tokens = [ghp(), PAT + mixed(22), skKey(), slack(), aws(), HEX32]
    const found = scanSecrets([
      {
        path: 'a.txt',
        lines: tokens.map((token, index) => ({
          line: index + 1,
          text: token === HEX32 ? `API_KEY=${token}` : token,
        })),
      },
    ])

    expect(found).toHaveLength(6)
    const text = JSON.stringify(found)
    for (const token of tokens) {
      expect(text).not.toContain(token)
      expect(text).not.toContain(token.slice(-16))
    }
    for (const finding of found) {
      expect(Object.keys(finding).sort()).toEqual(['kind', 'line', 'path'])
    }
  })
})

// ---------------------------------------------------------------- item 5

describe('item 5: addedLines', () => {
  it('reads the added lines of each new path', () => {
    const diff = [
      'diff --git a/src/a.ts b/src/a.ts',
      'index 1111111..2222222 100644',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1,3 +1,4 @@ export function a() {',
      ' context one',
      '-gone',
      '+added two',
      '+++ b/not-a-header',
      '\\ No newline at end of file',
      ' context five',
      '@@ -20 +21 @@',
      '-old twenty',
      '+new twenty-one',
      'diff --git a/b.txt b/b.txt',
      'new file mode 100644',
      'index 0000000..3333333',
      '--- /dev/null',
      '+++ b/b.txt',
      '@@ -0,0 +1,2 @@',
      '+first',
      '+second\r',
      'diff --git a/gone.txt b/gone.txt',
      'deleted file mode 100644',
      'index 4444444..0000000',
      '--- a/gone.txt',
      '+++ /dev/null',
      '@@ -1,2 +0,0 @@',
      '-x',
      '-y',
      'diff --git a/c.txt b/c.txt',
      'index 5555555..6666666 100644',
      '--- a/c.txt',
      '+++ b/c.txt',
      '@@ -3 +2,0 @@',
      '-removed only',
      'diff --git a/img.png b/img.png',
      'new file mode 100644',
      'index 0000000..7777777',
      'Binary files /dev/null and b/img.png differ',
      'diff --git "a/sp\\303\\251cial.txt" "b/sp\\303\\251cial.txt"',
      'new file mode 100644',
      'index 0000000..8888888',
      '--- /dev/null',
      '+++ "b/sp\\303\\251cial.txt"',
      '@@ -0,0 +1 @@',
      '+quoted',
      'diff --git a/with space.txt b/with space.txt',
      'new file mode 100644',
      'index 0000000..9999999',
      '--- /dev/null',
      '+++ b/with space.txt\t',
      '@@ -0,0 +5,2 @@',
      '+tab one',
      '+tab two',
      '',
    ].join('\n')

    expect(addedLines(diff)).toEqual([
      {
        path: 'src/a.ts',
        lines: [
          { line: 2, text: 'added two' },
          { line: 3, text: '++ b/not-a-header' },
          { line: 21, text: 'new twenty-one' },
        ],
      },
      {
        path: 'b.txt',
        lines: [
          { line: 1, text: 'first' },
          { line: 2, text: 'second' },
        ],
      },
      { path: '"sp\\303\\251cial.txt"', lines: [{ line: 1, text: 'quoted' }] },
      {
        path: 'with space.txt',
        lines: [
          { line: 5, text: 'tab one' },
          { line: 6, text: 'tab two' },
        ],
      },
    ])
  })

  it('a hunk header with counts left out holds one old and one new line', () => {
    const diff = ['+++ b/a.txt', '@@ -4 +4 @@', '-old', '+new', '+outside the hunk', ''].join('\n')

    expect(addedLines(diff)).toEqual([{ path: 'a.txt', lines: [{ line: 4, text: 'new' }] }])
  })

  it('a +++ line after the hunk ends sets a new path', () => {
    const diff = [
      '+++ b/one.txt',
      '@@ -0,0 +1 @@',
      '+in one',
      '--- a/two.txt',
      '+++ b/two.txt',
      '@@ -0,0 +1 @@',
      '+in two',
    ].join('\n')

    expect(addedLines(diff)).toEqual([
      { path: 'one.txt', lines: [{ line: 1, text: 'in one' }] },
      { path: 'two.txt', lines: [{ line: 1, text: 'in two' }] },
    ])
  })

  it('any other line ends a hunk early', () => {
    const diff = [
      '+++ b/a.txt',
      '@@ -0,0 +1,3 @@',
      '+kept',
      'diff --git a/b.txt b/b.txt',
      '+not in a hunk',
      '+++ b/b.txt',
      '@@ -0,0 +1 @@',
      '+in b',
    ].join('\n')

    expect(addedLines(diff)).toEqual([
      { path: 'a.txt', lines: [{ line: 1, text: 'kept' }] },
      { path: 'b.txt', lines: [{ line: 1, text: 'in b' }] },
    ])
  })

  it('added lines under a /dev/null path are dropped', () => {
    const diff = ['--- a/x.txt', '+++ /dev/null', '@@ -0,0 +1 @@', '+orphan', ''].join('\n')

    expect(addedLines(diff)).toEqual([])
  })

  it('a +++ name with no b/ is kept as is; a path seen twice is two entries', () => {
    const diff = [
      '+++ c/odd.txt',
      '@@ -0,0 +1 @@',
      '+one',
      '+++ b/twice.txt',
      '@@ -0,0 +1 @@',
      '+first time',
      '+++ b/twice.txt',
      '@@ -0,0 +9 @@',
      '+second time',
    ].join('\n')

    expect(addedLines(diff)).toEqual([
      { path: 'c/odd.txt', lines: [{ line: 1, text: 'one' }] },
      { path: 'twice.txt', lines: [{ line: 1, text: 'first time' }] },
      { path: 'twice.txt', lines: [{ line: 9, text: 'second time' }] },
    ])
  })

  it('a trailing CR on a header is dropped too, and an empty added line is kept', () => {
    const diff = ['+++ b/crlf.txt\r', '@@ -0,0 +1,2 @@\r', '+\r', '+two\r', ''].join('\n')

    expect(addedLines(diff)).toEqual([
      {
        path: 'crlf.txt',
        lines: [
          { line: 1, text: '' },
          { line: 2, text: 'two' },
        ],
      },
    ])
  })

  it('an empty diff gives no file', () => {
    expect(addedLines('')).toEqual([])
  })

  it('feeds scanSecrets: a token on an added line is found, on a removed line it is not', () => {
    const added = ['+++ b/.env', '@@ -1 +1,2 @@', `-OLD=${ghp()}`, '+A=1', `+GH=${ghp()}`]
    const removed = ['+++ b/.env', '@@ -1 +0,0 @@', `-OLD=${ghp()}`]

    expect(scanSecrets(addedLines(added.join('\n')))).toEqual([
      { path: '.env', line: 2, kind: 'github-token' },
    ])
    expect(scanSecrets(addedLines(removed.join('\n')))).toEqual([])
  })
})

// ---------------------------------------------------------------- item 6

describe('item 6: the scan is linear', () => {
  const LONG = 200_000
  const fill = (unit: string): string => unit.repeat(Math.ceil(LONG / unit.length)).slice(0, LONG)
  const nearMisses: [string, string][] = [
    ['github_pat_ and a space', fill(PAT + ' ')],
    ['sk-a1 and a space', fill(SK + 'a1 ')],
    ['31 hex digits and a space', fill(HEX31 + ' ')],
    ['key=', fill('key=')],
    ['ghp_, 35 letters and a space', fill(GHP + 'abcdefghijklmnopqrstuvwxyzABCDEFGHI ')],
    ['key=, 31 hex digits and a space', fill('key=' + HEX31 + ' ')],
    ['sk- and 200,000 letters with no digit', SK + fill('abcdefghij')],
  ]

  for (const [name, text] of nearMisses) {
    it(`a 200,000-character line of ${name} scans in under 1 second and gives no finding`, () => {
      expect(text.length).toBeGreaterThanOrEqual(LONG)
      const start = performance.now()
      const found = scanLine(text)
      const took = performance.now() - start

      expect(found).toEqual([])
      expect(took).toBeLessThan(1000)
    })
  }

  it('a diff of 100,000 added lines reads in under 2 seconds', () => {
    const count = 100_000
    const lines = ['diff --git a/big.txt b/big.txt', '--- /dev/null', '+++ b/big.txt']
    lines.push(`@@ -0,0 +1,${count} @@`)
    for (let n = 1; n <= count; n += 1) {
      lines.push(`+line ${n}`)
    }
    const diff = lines.join('\n') + '\n'

    const start = performance.now()
    const files = addedLines(diff)
    const took = performance.now() - start

    expect(took).toBeLessThan(2000)
    expect(files).toHaveLength(1)
    expect(files[0]?.lines).toHaveLength(count)
    expect(files[0]?.lines[count - 1]).toEqual({ line: count, text: `line ${count}` })
  })
})

// ---------------------------------------------------------------- item 7

describe('item 7: wrong calls to scanSecrets', () => {
  const good = (): { path: string; lines: { line: number; text: string }[] } => ({
    path: 'a.txt',
    lines: [{ line: 1, text: 'x' }],
  })
  const withLine = (line: unknown): unknown => [{ path: 'a.txt', lines: [line] }]
  const lineNumber = (line: unknown): unknown => withLine({ line, text: 'x' })
  /** A list with a hole at index 1. */
  const holed = (): unknown => {
    const list: unknown[] = [good()]
    list[2] = good()
    return list
  }

  const cases: [string, () => unknown][] = [
    ['files is undefined', () => undefined],
    ['files is null', () => null],
    ['files is a string', () => 'a.txt'],
    ['files is a number', () => 1],
    ['files is an object', () => ({ path: 'a.txt', lines: [] })],
    ['an item is null', () => [null]],
    ['an item is a number', () => [1]],
    ['an item is a string', () => ['a.txt']],
    ['an item is missing (a hole)', holed],
    ['path is missing', () => [{ lines: [] }]],
    ['path is a number', () => [{ path: 1, lines: [] }]],
    ['path is null', () => [{ path: null, lines: [] }]],
    ['lines is missing', () => [{ path: 'a.txt' }]],
    ['lines is a string', () => [{ path: 'a.txt', lines: 'x' }]],
    ['lines is an object', () => [{ path: 'a.txt', lines: { 0: { line: 1, text: 'x' } } }]],
    ['a line is null', () => withLine(null)],
    ['a line is a string', () => withLine('x')],
    ['a line is a number', () => withLine(1)],
    ['line is 0', () => lineNumber(0)],
    ['line is -1', () => lineNumber(-1)],
    ['line is 1.5', () => lineNumber(1.5)],
    ['line is NaN', () => lineNumber(NaN)],
    ['line is Infinity', () => lineNumber(Infinity)],
    ['line is a string', () => lineNumber('1')],
    ['line is missing', () => withLine({ text: 'x' })],
    ['text is missing', () => withLine({ line: 1 })],
    ['text is a number', () => withLine({ line: 1, text: 1 })],
    ['text is null', () => withLine({ line: 1, text: null })],
  ]

  for (const [name, value] of cases) {
    it(`${name}: the fixed TypeError`, () => {
      expectTypeError(() => scanAny(value()), SCAN_MESSAGE)
    })
  }

  it('a bad item after a good one still throws', () => {
    expectTypeError(
      () => scanAny([good(), { path: 'b.txt', lines: [{ line: 0, text: 'x' }] }]),
      SCAN_MESSAGE,
    )
  })

  it('a getter that throws on an item, path, lines, line or text', () => {
    const secret = ghp()
    const boom = (): never => {
      throw new Error(`boom ${secret}`)
    }
    const items: unknown[] = [undefined]
    Object.defineProperty(items, 0, { get: boom })
    const lines: unknown[] = [undefined]
    Object.defineProperty(lines, 0, { get: boom })

    const values: unknown[] = [
      items,
      [Object.defineProperty({ lines: [] }, 'path', { get: boom })],
      [Object.defineProperty({ path: 'a.txt' }, 'lines', { get: boom })],
      [{ path: 'a.txt', lines }],
      withLine(Object.defineProperty({ text: 'x' }, 'line', { get: boom })),
      withLine(Object.defineProperty({ line: 1 }, 'text', { get: boom })),
    ]
    for (const value of values) {
      const error = thrown(() => scanAny(value))
      expect(error).toBeInstanceOf(TypeError)
      expect((error as TypeError).message).toBe(SCAN_MESSAGE)
    }
  })

  it('a getter that throws a value that is not an Error', () => {
    const item = Object.defineProperty({ lines: [] }, 'path', {
      get: () => {
        throw 'raw value' // eslint-disable-line @typescript-eslint/only-throw-error -- a caller may throw anything
      },
    })

    expectTypeError(() => scanAny([item]), SCAN_MESSAGE)
  })

  it('a Proxy whose traps throw, as the list, an item, the lines or a line', () => {
    const values: unknown[] = [
      new Proxy([], THROWING_HANDLER),
      [new Proxy(good(), THROWING_HANDLER)],
      [{ path: 'a.txt', lines: new Proxy([{ line: 1, text: 'x' }], THROWING_HANDLER) }],
      withLine(new Proxy({ line: 1, text: 'x' }, THROWING_HANDLER)),
    ]
    for (const value of values) {
      expectTypeError(() => scanAny(value), SCAN_MESSAGE)
    }
  })

  it('a Proxy whose get trap alone throws', () => {
    const handler: ProxyHandler<object> = {
      get: () => {
        throw new Error('get trap')
      },
    }

    expectTypeError(() => scanAny(new Proxy([good()], handler)), SCAN_MESSAGE)
    expectTypeError(() => scanAny([new Proxy(good(), handler)]), SCAN_MESSAGE)
  })

  it('a revoked Proxy, as the list, an item, the lines or a line', () => {
    const values: unknown[] = [
      revoked([good()]),
      [revoked(good())],
      [{ path: 'a.txt', lines: revoked([{ line: 1, text: 'x' }]) }],
      withLine(revoked({ line: 1, text: 'x' })),
    ]
    for (const value of values) {
      expectTypeError(() => scanAny(value), SCAN_MESSAGE)
    }
  })

  it('the message holds no value from the call', () => {
    const secret = ghp()
    const error = thrown(() => scanAny([{ path: secret, lines: [{ line: 0, text: secret }] }]))

    expect(error).toBeInstanceOf(TypeError)
    expect((error as TypeError).message).toBe(SCAN_MESSAGE)
    expect((error as TypeError).message).not.toContain(secret)
  })
})

describe('item 7: wrong calls to addedLines', () => {
  const cases: [string, unknown][] = [
    ['undefined', undefined],
    ['null', null],
    ['a number', 1],
    ['an object', { diff: '' }],
    ['a list of lines', ['+++ b/a.txt']],
  ]

  for (const [name, value] of cases) {
    it(`${name}: the fixed TypeError`, () => {
      expectTypeError(() => readAny(value), DIFF_MESSAGE)
    })
  }
})

// ---------------------------------------------------------------- item 10

describe('item 10: core exports', () => {
  it('scanSecrets and addedLines from the core are the same functions', () => {
    expect(typeof core.scanSecrets).toBe('function')
    expect(core.scanSecrets).toBe(scanSecrets)
    expect(typeof core.addedLines).toBe('function')
    expect(core.addedLines).toBe(addedLines)
  })

  it('the core types fit a call and its result', () => {
    const line: CoreScanLine = { line: 4, text: aws() }
    const file: CoreScanFile = { path: 'x.txt', lines: [line] }
    const kinds: CoreSecretKind[] = [
      'github-token',
      'sk-key',
      'slack-token',
      'aws-key',
      'named-hex',
    ]
    const found: readonly CoreSecretFinding[] = core.scanSecrets([file])

    expect(found).toEqual([{ path: 'x.txt', line: 4, kind: 'aws-key' }])
    expect(kinds).toContain(found[0]?.kind)
  })
})
