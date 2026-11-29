// Acceptance tests for HL-106 items 3, 4, 5 and 6: how runCli turns errors into
// one stderr line and an exit code from the table, and the help text case.
// Run through runCli with a fake CliIo. Nothing here starts a process.
import { describe, expect, it } from 'vitest'
import { defaultRegistry } from '../../src/cli/commands.js'
import { Registry } from '../../src/cli/registry.js'
import type { Command, CommandResult } from '../../src/cli/registry.js'
import { runCli } from '../../src/cli/run.js'
import type { CliIo } from '../../src/cli/run.js'
import { readVersion } from '../../src/cli/version.js'
import { HydraError } from '../../src/core/errors.js'
import type { ErrorCode } from '../../src/core/errors.js'

interface FakeIo extends CliIo {
  out: string
  err: string
}

function fakeIo(): FakeIo {
  const io: FakeIo = {
    out: '',
    err: '',
    stdout(text: string) {
      io.out += text
    },
    stderr(text: string) {
      io.err += text
    },
  }
  return io
}

interface Ran {
  code: number
  out: string
  err: string
}

async function run(
  argv: string[],
  registry: Registry,
  version: string | (() => string) = '1.2.3',
): Promise<Ran> {
  const io = fakeIo()
  const code = await runCli(argv, { registry, version, io })
  return { code, out: io.out, err: io.err }
}

function runReal(argv: string[]): Promise<Ran> {
  return run(argv, defaultRegistry(), readVersion())
}

// A registry with one command, "fail", whose handler does what it is told.
function registryWith(handler: Command['handler'], name = 'fail'): Registry {
  return new Registry().register({ name, summary: 'run the test handler', handler })
}

// stderr is exactly one line: it ends with a new line and has no other.
function expectOneLine(text: string): void {
  expect(text.endsWith('\n'), `not one line: ${JSON.stringify(text)}`).toBe(true)
  expect(text.slice(0, -1), `not one line: ${JSON.stringify(text)}`).not.toContain('\n')
}

// No stack trace: no "    at " frame line and no file path from a frame.
function expectNoStack(text: string): void {
  expect(text).not.toMatch(/^\s+at\s/m)
  expect(text).not.toMatch(/\.(ts|js):\d+/)
}

interface ErrorLine {
  ok: unknown
  text: unknown
  data: { code: unknown; exitCode: unknown }
}

function parseErrorLine(text: string): ErrorLine {
  expectOneLine(text)
  return JSON.parse(text) as ErrorLine
}

// The table in spec.md, written out here and not read from the code under test.
const TABLE: ReadonlyArray<{ code: ErrorCode; exit: number }> = [
  { code: 'LOCK_HELD', exit: 10 },
  { code: 'NOTHING_READY', exit: 11 },
  { code: 'LIMIT_HIT', exit: 12 },
  { code: 'PAUSED', exit: 13 },
  { code: 'CONFIG_INVALID', exit: 20 },
  { code: 'GITHUB_ERROR', exit: 21 },
  { code: 'INTERNAL', exit: 22 },
  { code: 'USAGE', exit: 23 },
]

describe('item 3: a handler that throws a HydraError', () => {
  for (const { code, exit } of TABLE) {
    const message = `stopped with ${code}`
    const throwing = (): Registry =>
      registryWith(() => {
        throw new HydraError(code, message)
      })

    it(`${code}: text exits ${exit} with one stderr line and an empty stdout`, async () => {
      const ran = await run(['fail'], throwing())

      expect(ran.code).toBe(exit)
      expect(ran.out).toBe('')
      expectOneLine(ran.err)
      expect(ran.err).toBe(`hydraloop: ${code}: ${message}\n`)
    })

    for (const argv of [
      ['fail', '--json'],
      ['--json', 'fail'],
    ]) {
      it(`${code}: ${argv.join(' ')} exits ${exit} with one JSON line on stderr and an empty stdout`, async () => {
        const ran = await run(argv, throwing())

        expect(ran.code).toBe(exit)
        expect(ran.out).toBe('')
        expectOneLine(ran.err)
        expect(ran.err).toBe(
          `${JSON.stringify({ ok: false, text: message, data: { code, exitCode: exit } })}\n`,
        )
      })
    }

    it(`${code}: an async handler that rejects exits ${exit} too`, async () => {
      const ran = await run(
        ['fail'],
        registryWith(async () => {
          await Promise.resolve()
          throw new HydraError(code, message)
        }),
      )

      expect(ran.code).toBe(exit)
      expect(ran.out).toBe('')
      expect(ran.err).toBe(`hydraloop: ${code}: ${message}\n`)
    })
  }

  it('a message with new lines is still one stderr line, with spaces for the new lines', async () => {
    const ran = await run(
      ['fail'],
      registryWith(() => {
        throw new HydraError('GITHUB_ERROR', 'GitHub said 502\nretry later')
      }),
    )

    expect(ran.code).toBe(21)
    expect(ran.err).toBe('hydraloop: GITHUB_ERROR: GitHub said 502 retry later\n')
  })

  it('a message with new lines is still one JSON line with --json', async () => {
    const ran = await run(
      ['fail', '--json'],
      registryWith(() => {
        throw new HydraError('GITHUB_ERROR', 'GitHub said 502\nretry later')
      }),
    )

    expect(ran.code).toBe(21)
    expect(ran.out).toBe('')
    const line = parseErrorLine(ran.err)
    expect(line.ok).toBe(false)
    expect(line.data).toEqual({ code: 'GITHUB_ERROR', exitCode: 21 })
  })
})

describe('item 4: other failures', () => {
  const throwsCases: ReadonlyArray<{ label: string; value: unknown; message: string }> = [
    { label: 'a plain Error', value: new Error('boom went wrong'), message: 'boom went wrong' },
    {
      label: 'a TypeError',
      value: new TypeError('x is not a function'),
      message: 'x is not a function',
    },
    { label: 'a string', value: 'just a string', message: 'just a string' },
    { label: 'a number', value: 42, message: '42' },
  ]
  for (const { label, value, message } of throwsCases) {
    it(`${label} thrown by a handler exits 22 with one stderr line`, async () => {
      const ran = await run(
        ['fail'],
        registryWith(() => {
          throw value
        }),
      )

      expect(ran.code).toBe(22)
      expect(ran.out).toBe('')
      expect(ran.err).toBe(`hydraloop: INTERNAL: ${message}\n`)
      expectNoStack(ran.err)
    })

    it(`${label} thrown by a handler with --json gives one INTERNAL JSON line`, async () => {
      const ran = await run(
        ['fail', '--json'],
        registryWith(() => {
          throw value
        }),
      )

      expect(ran.code).toBe(22)
      expect(ran.out).toBe('')
      expect(ran.err).toBe(
        `${JSON.stringify({ ok: false, text: message, data: { code: 'INTERNAL', exitCode: 22 } })}\n`,
      )
    })
  }

  it('a result with ok false exits 22 and prints its text on stderr', async () => {
    const ran = await run(
      ['fail'],
      registryWith(() => ({ ok: false, text: 'nope did not work' })),
    )

    expect(ran.code).toBe(22)
    expect(ran.out).toBe('')
    expect(ran.err).toBe('nope did not work\n')
  })

  it('a result with ok false and --json exits 22 and prints its JSON line on stderr', async () => {
    const result: CommandResult = { ok: false, text: 'nope did not work', data: { tried: 2 } }
    const ran = await run(
      ['fail', '--json'],
      registryWith(() => result),
    )

    expect(ran.code).toBe(22)
    expect(ran.out).toBe('')
    expect(ran.err).toBe('{"ok":false,"text":"nope did not work","data":{"tried":2}}\n')
  })

  const usageCases: ReadonlyArray<{ label: string; argv: string[]; line: string }> = [
    {
      label: 'an unknown command',
      argv: ['nosuch'],
      line: "hydraloop: USAGE: unknown command 'nosuch'\n",
    },
    {
      label: 'an unknown option',
      argv: ['version', '--no-such-option'],
      line: "hydraloop: USAGE: unknown option '--no-such-option'\n",
    },
    {
      label: 'too many arguments',
      argv: ['version', 'extra'],
      line: "hydraloop: USAGE: too many arguments for 'version'. Expected 0 arguments but got 1.\n",
    },
    {
      // Commander puts its suggestion on a second line. It must become one line.
      label: 'a misspelt command',
      argv: ['verison'],
      line: "hydraloop: USAGE: unknown command 'verison' (Did you mean version?)\n",
    },
    {
      label: 'an option with its value missing',
      argv: ['version', '--repo'],
      line: "hydraloop: USAGE: option '--repo <owner/name>' argument missing\n",
    },
  ]
  for (const { label, argv, line } of usageCases) {
    it(`${label} (${argv.join(' ')}) exits 23 with one stderr line`, async () => {
      const ran = await runReal(argv)

      expect(ran.code).toBe(23)
      expect(ran.out).toBe('')
      expectOneLine(ran.err)
      expect(ran.err).toBe(line)
    })
  }

  for (const argv of [
    ['nosuch', '--json'],
    ['--json', 'nosuch'],
    ['--json', 'version', '--no-such-option'],
  ]) {
    it(`a usage error with --json (${argv.join(' ')}) gives one USAGE JSON line`, async () => {
      const ran = await runReal(argv)

      expect(ran.code).toBe(23)
      expect(ran.out).toBe('')
      const line = parseErrorLine(ran.err)
      expect(line.ok).toBe(false)
      expect(line.data).toEqual({ code: 'USAGE', exitCode: 23 })
      expect(typeof line.text).toBe('string')
      expect(line.text as string).toMatch(/nosuch|--no-such-option/)
    })
  }

  for (const argv of [[], ['--json']]) {
    it(`no command (${argv.length === 0 ? 'no arguments' : argv.join(' ')}) exits 23 with the help on stderr`, async () => {
      const ran = await runReal(argv)

      expect(ran.code).toBe(23)
      expect(ran.out).toBe('')
      expect(ran.err).toContain('Usage: hydraloop')
      expect(ran.err).toMatch(/^\s+version\b/m)
    })
  }

  for (const argv of [['--help'], ['-h'], ['help'], ['help', 'version'], ['version', '--help']]) {
    it(`${argv.join(' ')} still exits 0 with the help on stdout`, async () => {
      const ran = await runReal(argv)

      expect(ran.code).toBe(0)
      expect(ran.err).toBe('')
      expect(ran.out).toContain('Usage: hydraloop')
    })
  }

  for (const argv of [['--version'], ['-V']]) {
    it(`${argv.join(' ')} still exits 0 with the version on stdout`, async () => {
      const ran = await run(argv, defaultRegistry(), '4.5.6-test')

      expect(ran.code).toBe(0)
      expect(ran.err).toBe('')
      expect(ran.out).toBe('4.5.6-test\n')
    })
  }

  it('a handler that succeeds still exits 0 with its text on stdout', async () => {
    const ran = await run(
      ['fail'],
      registryWith(() => ({ ok: true, text: 'all good' })),
    )

    expect(ran.code).toBe(0)
    expect(ran.err).toBe('')
    expect(ran.out).toBe('all good\n')
  })
})

describe('item 5: a version function that throws', () => {
  const broken = (): string => {
    throw new Error('package.json has no version')
  }

  it('--version exits 22 with one stderr line, the message and no stack trace', async () => {
    const ran = await run(['--version'], defaultRegistry(), broken)

    expect(ran.code).toBe(22)
    expect(ran.out).toBe('')
    expectOneLine(ran.err)
    expect(ran.err).toBe('hydraloop: INTERNAL: package.json has no version\n')
    expectNoStack(ran.err)
  })

  it('--json --version gives one INTERNAL JSON line with the message', async () => {
    const ran = await run(['--json', '--version'], defaultRegistry(), broken)

    expect(ran.code).toBe(22)
    expect(ran.out).toBe('')
    expect(ran.err).toBe(
      `${JSON.stringify({ ok: false, text: 'package.json has no version', data: { code: 'INTERNAL', exitCode: 22 } })}\n`,
    )
  })

  it('a version function that throws a SyntaxError with new lines still gives one line', async () => {
    const ran = await run(['--version'], defaultRegistry(), () => {
      throw new SyntaxError('Unexpected token \'n\', "not json\nat all" is not valid JSON')
    })

    expect(ran.code).toBe(22)
    expect(ran.out).toBe('')
    expectOneLine(ran.err)
    expect(ran.err.startsWith('hydraloop: INTERNAL: Unexpected token')).toBe(true)
    expectNoStack(ran.err)
  })

  it('a version function that works is called for --version', async () => {
    let calls = 0
    const ran = await run(['--version'], defaultRegistry(), () => {
      calls += 1
      return '7.8.9-fn'
    })

    expect(ran.code).toBe(0)
    expect(ran.out).toBe('7.8.9-fn\n')
    expect(calls).toBeGreaterThan(0)
  })
})

// Help entries: a line in an Options, Commands or Global Options block, with the
// term at two spaces in and the description after two or more spaces.
interface HelpEntry {
  section: string
  term: string
  description: string
}

function helpEntries(help: string): HelpEntry[] {
  const entries: HelpEntry[] = []
  let section = ''
  for (const line of help.split('\n')) {
    const heading = /^(\S[^:]*):\s*$/.exec(line)
    if (heading) {
      section = heading[1]!
      continue
    }
    if (!['Options', 'Commands', 'Global Options', 'Arguments'].includes(section)) {
      continue
    }
    const entry = /^ {2}(\S.*?) {2,}(\S.*)$/.exec(line)
    if (entry) {
      entries.push({ section, term: entry[1], description: entry[2] })
    }
  }
  return entries
}

function expectLowerCase(entries: HelpEntry[]): void {
  for (const { section, term, description } of entries) {
    expect(description, `${section} "${term}" starts with a capital: ${description}`).toMatch(
      /^[a-z]/,
    )
  }
}

describe('item 6: help text is lower case', () => {
  it('every command summary and option description in --help starts lower case', async () => {
    const ran = await runReal(['--help'])
    expect(ran.code).toBe(0)
    const entries = helpEntries(ran.out)
    const terms = entries.map((entry) => entry.term)

    // The parser must find every line it is meant to check, or the test proves nothing.
    // A two-word name ("config check") is listed under its group's first word.
    for (const command of defaultRegistry().list()) {
      const top = command.name.split(' ')[0] ?? command.name
      expect(terms.some((term) => term === top || term.startsWith(`${top} `))).toBe(true)
    }
    for (const want of [
      'help [command]',
      '-V, --version',
      '-h, --help',
      '--json',
      '--repo <owner/name>',
      '--verbose',
    ]) {
      expect(terms).toContain(want)
    }
    expectLowerCase(entries)
  })

  it("every command's own --help has lower case option descriptions and summary", async () => {
    for (const command of defaultRegistry().list()) {
      const ran = await runReal([...command.name.split(' '), '--help'])
      expect(ran.code).toBe(0)
      const entries = helpEntries(ran.out)

      expect(entries.map((entry) => entry.term)).toContain('-h, --help')
      expectLowerCase(entries)
      // The summary is the paragraph after the usage line.
      const paragraph = ran.out.split('\n\n')[1] ?? ''
      expect(paragraph.trim()).toBe(command.summary)
    }
  })

  it('every command in the default registry has a lower case summary and option descriptions', () => {
    const commands = defaultRegistry().list()
    expect(commands.length).toBeGreaterThan(0)
    for (const command of commands) {
      expect(command.summary, `${command.name} summary`).toMatch(/^[a-z]/)
      for (const option of command.options ?? []) {
        expect(option.description, `${command.name} ${option.flags}`).toMatch(/^[a-z]/)
      }
    }
  })
})
