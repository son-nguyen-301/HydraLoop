// Acceptance tests for HL-2001 item 1: the version command prints the version
// runCli gets, the same as --version. One value, one source.
import { describe, expect, it } from 'vitest'
import { defaultRegistry } from '../../src/cli/commands.js'
import { Registry } from '../../src/cli/registry.js'
import type { Command } from '../../src/cli/registry.js'
import { runCli } from '../../src/cli/run.js'
import type { CliIo, RunOptions } from '../../src/cli/run.js'
import { versionCommand } from '../../src/cli/version.js'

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
  version: RunOptions['version'],
  registry: Registry = defaultRegistry(),
): Promise<Ran> {
  const io = fakeIo()
  const code = await runCli(argv, { registry, version, io })
  return { code, out: io.out, err: io.err }
}

// A version no package.json holds, so a pass cannot come from the file.
const VERSION = '1.2.3-x'

describe('item 1: the version command prints the version runCli gets', () => {
  for (const [label, version] of [
    ['a string', VERSION],
    ['a function', () => VERSION],
  ] as const) {
    describe(`given ${label}`, () => {
      it('version prints it and a new line', async () => {
        const ran = await run(['version'], version)

        expect(ran.code).toBe(0)
        expect(ran.err).toBe('')
        expect(ran.out).toBe(`${VERSION}\n`)
      })

      it('version prints the same as --version', async () => {
        const byCommand = await run(['version'], version)
        const byFlag = await run(['--version'], version)

        expect(byFlag.code).toBe(0)
        expect(byFlag.out).toBe(`${VERSION}\n`)
        expect(byCommand.out).toBe(byFlag.out)
      })

      for (const argv of [
        ['version', '--json'],
        ['--json', 'version'],
      ]) {
        it(`${argv.join(' ')} gives it as data.version`, async () => {
          const ran = await run(argv, version)

          expect(ran.code).toBe(0)
          expect(ran.err).toBe('')
          const body = JSON.parse(ran.out) as { ok: boolean; text: string; data: unknown }
          expect(body.ok).toBe(true)
          expect(body.text).toBe(VERSION)
          expect(body.data).toEqual({ version: VERSION })
        })
      }
    })
  }

  it('the version command alone in a registry prints it too', async () => {
    const ran = await run(['version'], VERSION, new Registry().register(versionCommand))

    expect(ran.code).toBe(0)
    expect(ran.out).toBe(`${VERSION}\n`)
  })

  it('two runs with two versions print each its own', async () => {
    const registry = defaultRegistry()
    const first = await run(['version'], '1.0.0-a', registry)
    const second = await run(['version'], '2.0.0-b', registry)

    expect(first.out).toBe('1.0.0-a\n')
    expect(second.out).toBe('2.0.0-b\n')
  })

  it('any handler gets the version runCli resolved', async () => {
    const seen: unknown[] = []
    const probe: Command = {
      name: 'probe',
      summary: 'record the context',
      handler(ctx) {
        // Read through a record so this file typechecks before the field exists.
        seen.push((ctx as unknown as Record<string, unknown>).version)
        return { ok: true, text: 'probe ran' }
      },
    }
    const ran = await run(['probe'], () => VERSION, new Registry().register(probe))

    expect(ran.code).toBe(0)
    expect(seen).toEqual([VERSION])
  })
})
