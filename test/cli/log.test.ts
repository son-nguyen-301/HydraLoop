// Acceptance tests for HL-107 item 6: handlers get the logger as ctx.log, run
// through runCli with a fake CliIo. The cases come from
// .hydraloop/specs/HL-107/spec.md and design.md ("What changes for other modules").
import { describe, expect, it } from 'vitest'
import { Registry } from '../../src/cli/registry.js'
import type { Command, CommandContext } from '../../src/cli/registry.js'
import { runCli } from '../../src/cli/run.js'
import type { CliIo } from '../../src/cli/run.js'

interface FakeIo extends CliIo {
  out: string
  err: string
}

/** A fake io. When breakLogLines is true, stderr throws for a log line and keeps any other text. */
function fakeIo(breakLogLines = false): FakeIo {
  const io: FakeIo = {
    out: '',
    err: '',
    stdout(text: string) {
      io.out += text
    },
    stderr(text: string) {
      if (breakLogLines && /^hydraloop: (debug|info|warn|error):/.test(text)) {
        throw new Error('stderr is broken')
      }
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

/** What the handler saw, kept for the checks. */
let seen: CommandContext | undefined

const talk: Command = {
  name: 'talk',
  summary: 'Log at two levels',
  handler(ctx) {
    seen = ctx
    ctx.log.debug('debug line')
    ctx.log.info('info line')
    return { ok: true, text: 'talked', data: { said: 2 } }
  },
}

const loud: Command = {
  name: 'loud',
  summary: 'Log at every level, by destructured functions',
  handler(ctx) {
    const { debug, info, warn, error } = ctx.log
    debug('d')
    info('i')
    warn('w\nw')
    error('e')
    return { ok: true, text: 'loud done' }
  },
}

const group: Command = {
  name: 'say hello',
  summary: 'A two-word command that logs',
  handler(ctx) {
    ctx.log.info('hello from a group')
    return { ok: true, text: 'said' }
  },
}

let afterLog = false

const breaks: Command = {
  name: 'breaks',
  summary: 'Log a line on a broken stderr',
  handler(ctx) {
    ctx.log.info('this write throws')
    afterLog = true
    return { ok: true, text: 'not reached' }
  },
}

const registry = (): Registry =>
  new Registry().register(talk).register(loud).register(group).register(breaks)

async function run(argv: string[], io: FakeIo = fakeIo()): Promise<Ran> {
  seen = undefined
  const code = await runCli(argv, { registry: registry(), version: '1.2.3', io })
  return { code, out: io.out, err: io.err }
}

describe('item 6: ctx.log', () => {
  it('a handler gets ctx.log with the four levels and the global options', async () => {
    await run(['talk'])
    expect(seen).toBeDefined()
    const ctx = seen as CommandContext
    for (const level of ['debug', 'info', 'warn', 'error'] as const) {
      expect(typeof ctx.log[level]).toBe('function')
    }
    expect(ctx.log.verbose).toBe(false)
    expect(ctx.global.verbose).toBe(false)
    expect(ctx.global.json).toBe(false)
  })

  it('with no --verbose, info shows on stderr and debug does not', async () => {
    const ran = await run(['talk'])
    expect(ran.code).toBe(0)
    expect(ran.err).toBe('hydraloop: info: info line\n')
    expect(ran.out).toBe('talked\n')
  })

  it.each([[['talk', '--verbose']], [['--verbose', 'talk']]])(
    'with %j, debug shows on stderr before info',
    async (argv) => {
      const ran = await run(argv)
      expect(ran.code).toBe(0)
      expect(ran.err).toBe('hydraloop: debug: debug line\nhydraloop: info: info line\n')
      expect(ran.out).toBe('talked\n')
      expect(seen?.log.verbose).toBe(true)
      expect(seen?.global.verbose).toBe(true)
    },
  )

  it.each([
    [['talk', '--json']],
    [['--json', 'talk']],
    [['talk', '--json', '--verbose']],
    [['--verbose', '--json', 'talk']],
  ])('with %j, stdout holds only the one JSON result line', async (argv) => {
    const ran = await run(argv)
    expect(ran.code).toBe(0)
    expect(ran.out.endsWith('\n')).toBe(true)
    const body = ran.out.slice(0, -1)
    expect(body).not.toContain('\n')
    expect(JSON.parse(body)).toEqual({ ok: true, text: 'talked', data: { said: 2 } })
    expect(ran.out).not.toContain('hydraloop:')
    const verbose = argv.includes('--verbose')
    expect(ran.err).toBe(
      verbose
        ? 'hydraloop: debug: debug line\nhydraloop: info: info line\n'
        : 'hydraloop: info: info line\n',
    )
  })

  it('warn and error show on stderr, one line per call, and the run still works', async () => {
    const ran = await run(['loud'])
    expect(ran.code).toBe(0)
    expect(ran.err).toBe('hydraloop: info: i\nhydraloop: warn: w w\nhydraloop: error: e\n')
    expect(ran.out).toBe('loud done\n')
  })

  it('a two-word command gets ctx.log too', async () => {
    const ran = await run(['say', 'hello', '--verbose'])
    expect(ran.code).toBe(0)
    expect(ran.err).toBe('hydraloop: info: hello from a group\n')
    expect(ran.out).toBe('said\n')
  })

  it('a handler that does not log writes nothing on stderr', async () => {
    const quiet: Command = {
      name: 'quiet',
      summary: 'Log nothing',
      handler: () => ({ ok: true, text: 'quiet done' }),
    }
    const io = fakeIo()
    const code = await runCli(['quiet', '--verbose'], {
      registry: new Registry().register(quiet),
      version: '1.2.3',
      io,
    })
    expect(code).toBe(0)
    expect(io.err).toBe('')
    expect(io.out).toBe('quiet done\n')
  })
})

describe('item 6: a ctx.log write that throws', () => {
  it('ends in one error line and exit 22', async () => {
    afterLog = false
    const ran = await run(['breaks'], fakeIo(true))
    expect(ran.code).toBe(22)
    expect(ran.out).toBe('')
    expect(ran.err).toBe('hydraloop: INTERNAL: stderr is broken\n')
    expect(afterLog).toBe(false)
  })

  it('with --json, ends in one JSON error line on stderr and exit 22', async () => {
    const ran = await run(['breaks', '--json'], fakeIo(true))
    expect(ran.code).toBe(22)
    expect(ran.out).toBe('')
    expect(ran.err.endsWith('\n')).toBe(true)
    const body = ran.err.slice(0, -1)
    expect(body).not.toContain('\n')
    expect(JSON.parse(body)).toEqual({
      ok: false,
      text: 'stderr is broken',
      data: { code: 'INTERNAL', exitCode: 22 },
    })
  })

  it('a debug line with no --verbose never writes, so the run works', async () => {
    const quietDebug: Command = {
      name: 'hush',
      summary: 'Log only debug',
      handler(ctx) {
        ctx.log.debug('not written')
        return { ok: true, text: 'hush done' }
      },
    }
    const io = fakeIo(true)
    const code = await runCli(['hush'], {
      registry: new Registry().register(quietDebug),
      version: '1.2.3',
      io,
    })
    expect(code).toBe(0)
    expect(io.err).toBe('')
    expect(io.out).toBe('hush done\n')
  })
})
