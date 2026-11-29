// Acceptance tests for HL-203 item 7: two-word command names make a command
// group. Run through runCli with a fake CliIo, on the default registry and on
// small registries of fake commands.
// The cases come from .hydraloop/specs/HL-203/spec.md.
//
// No test reads process.env or the real home folder: the default registry gets
// its own cwd and env.
import { readFileSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { configCommands, registerConfigCommands } from '../../src/cli/commands/config.js'
import { defaultRegistry } from '../../src/cli/commands.js'
import { Registry } from '../../src/cli/registry.js'
import type { Command, CommandContext } from '../../src/cli/registry.js'
import { runCli } from '../../src/cli/run.js'
import type { CliIo } from '../../src/cli/run.js'
import type { Env } from '../../src/core/env.js'

const pkg: unknown = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
)
const PKG_VERSION = (pkg as { version: string }).version

const HOMEREEL = new URL('../fixtures/config/homereel.yaml', import.meta.url)

const GROUP_SUMMARY = 'check and print the config'
const CHECK_SUMMARY = 'check hydraloop.yaml and the global config'
const SHOW_SUMMARY = 'print the merged config'

const folders: string[] = []

afterEach(async () => {
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

interface Place {
  repo: string
  home: string
  user: string
}

/** A temp folder with the Homereel file as hydraloop.yaml, an empty home and a user home. */
async function homereelPlace(): Promise<Place> {
  const root = await mkdtemp(join(tmpdir(), 'hl-203-groups-'))
  folders.push(root)
  const place = { repo: join(root, 'repo'), home: join(root, 'home'), user: join(root, 'user') }
  await Promise.all([mkdir(place.repo), mkdir(place.home), mkdir(place.user)])
  await copyFile(HOMEREEL, join(place.repo, 'hydraloop.yaml'))
  return place
}

const localEnv = (place: Place): Env => ({ HYDRALOOP_LOCAL: 'true', HYDRALOOP_HOME: place.home })

/** The deps for a registry that must never touch a real folder. */
const NOWHERE = {
  cwd: () => join(tmpdir(), 'hl-203-no-such-folder'),
  env: { HYDRALOOP_LOCAL: 'true', HYDRALOOP_HOME: join(tmpdir(), 'hl-203-no-such-home') },
  userHome: join(tmpdir(), 'hl-203-no-such-user'),
}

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

async function run(argv: string[], registry: Registry): Promise<Ran> {
  const io = fakeIo()
  const code = await runCli(argv, { registry, version: '9.9.9', io })
  return { code, out: io.out, err: io.err }
}

function runDefault(argv: string[]): Promise<Ran> {
  return run(argv, defaultRegistry(NOWHERE))
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// True when one line of text holds the name, then later the summary.
function hasLine(text: string, name: string, summary: string): boolean {
  return new RegExp(`^\\s*${escape(name)}\\b.*${escape(summary)}`, 'm').test(text)
}

// True when a line starts with the name as a word (after spaces).
function listsName(text: string, name: string): boolean {
  return new RegExp(`^\\s*${escape(name)}\\b`, 'm').test(text)
}

// A command that records each context it is called with.
function recorder(
  name: string,
  extra: Partial<Command> = {},
): { command: Command; calls: CommandContext[] } {
  const calls: CommandContext[] = []
  const command: Command = {
    name,
    summary: `record the ${name} call`,
    handler(ctx) {
      calls.push(ctx)
      return { ok: true, text: `${name} ran` }
    },
    ...extra,
  }
  return { command, calls }
}

describe('item 7: the config group in the default registry', () => {
  it('config alone exits 23 with empty stdout and a help on stderr that lists check and show', async () => {
    const ran = await runDefault(['config'])

    expect(ran.code).toBe(23)
    expect(ran.out).toBe('')
    expect(listsName(ran.err, 'check')).toBe(true)
    expect(listsName(ran.err, 'show')).toBe(true)
  })

  it('config junk exits 23 with one hydraloop: USAGE: line', async () => {
    const ran = await runDefault(['config', 'junk'])

    expect(ran.code).toBe(23)
    expect(ran.out).toBe('')
    expect(ran.err).toMatch(/^hydraloop: USAGE: [^\n]+\n$/)
  })

  it('config --help exits 0 and lists check and show with their summaries', async () => {
    const ran = await runDefault(['config', '--help'])

    expect(ran.code).toBe(0)
    expect(ran.err).toBe('')
    expect(hasLine(ran.out, 'check', CHECK_SUMMARY)).toBe(true)
    expect(hasLine(ran.out, 'show', SHOW_SUMMARY)).toBe(true)
  })

  it('--help lists config with its summary, and version too', async () => {
    const ran = await runDefault(['--help'])

    expect(ran.code).toBe(0)
    expect(hasLine(ran.out, 'config', GROUP_SUMMARY)).toBe(true)
    expect(listsName(ran.out, 'version')).toBe(true)
  })

  it('version still works', async () => {
    const ran = await runDefault(['version'])

    expect(ran).toEqual({ code: 0, out: `${PKG_VERSION}\n`, err: '' })
  })

  it('config check runs from the default registry', async () => {
    const place = await homereelPlace()
    const registry = defaultRegistry({
      cwd: () => place.repo,
      env: localEnv(place),
      userHome: place.user,
    })

    const ran = await run(['config', 'check'], registry)

    expect(ran).toEqual({ code: 0, out: 'ok\n', err: '' })
  })
})

describe('item 7: configCommands and registerConfigCommands', () => {
  it('configCommands gives config check and config show', () => {
    const names = configCommands(NOWHERE).map((command) => command.name)

    expect(names).toEqual(['config check', 'config show'])
  })

  it('registerConfigCommands adds the group with its summary and both commands', async () => {
    const place = await homereelPlace()
    const registry = new Registry()
    registerConfigCommands(registry, {
      cwd: () => place.repo,
      env: localEnv(place),
      userHome: place.user,
    })

    const help = await run(['--help'], registry)
    const groupHelp = await run(['config', '--help'], registry)
    const check = await run(['config', 'check'], registry)

    expect(help.code).toBe(0)
    expect(hasLine(help.out, 'config', GROUP_SUMMARY)).toBe(true)
    expect(groupHelp.code).toBe(0)
    expect(hasLine(groupHelp.out, 'check', CHECK_SUMMARY)).toBe(true)
    expect(hasLine(groupHelp.out, 'show', SHOW_SUMMARY)).toBe(true)
    expect(check).toEqual({ code: 0, out: 'ok\n', err: '' })
  })
})

describe('item 7: two-word names in any registry', () => {
  it('runs only the named command of a group, with its options and the global ones', async () => {
    const list = recorder('team list', {
      options: [{ flags: '--limit <n>', description: 'how many' }],
    })
    const add = recorder('team add')
    const registry = new Registry().register(list.command).register(add.command)

    const ran = await run(['--repo', 'a/b', 'team', 'list', '--limit', '3', '--json'], registry)

    expect(ran.code).toBe(0)
    expect(ran.err).toBe('')
    expect(JSON.parse(ran.out) as unknown).toEqual({ ok: true, text: 'team list ran' })
    expect(add.calls).toHaveLength(0)
    expect(list.calls).toHaveLength(1)
    expect(list.calls[0].options.limit).toBe('3')
    expect(list.calls[0].global).toMatchObject({ json: true, repo: 'a/b' })
  })

  it('runs the other command of the same group on its own name', async () => {
    const list = recorder('team list')
    const add = recorder('team add')
    const registry = new Registry().register(list.command).register(add.command)

    const ran = await run(['team', 'add'], registry)

    expect(ran).toEqual({ code: 0, out: 'team add ran\n', err: '' })
    expect(list.calls).toHaveLength(0)
    expect(add.calls).toHaveLength(1)
  })

  it('an unknown command in a group runs no handler and exits 23', async () => {
    const list = recorder('team list')
    const registry = new Registry().register(list.command)

    const ran = await run(['team', 'junk'], registry)

    expect(ran.code).toBe(23)
    expect(ran.out).toBe('')
    expect(ran.err).toMatch(/^hydraloop: USAGE: [^\n]+\n$/)
    expect(list.calls).toHaveLength(0)
  })

  it('a group alone runs no handler, exits 23 and prints its help on stderr', async () => {
    const list = recorder('team list')
    const registry = new Registry().register(list.command)

    const ran = await run(['team'], registry)

    expect(ran.code).toBe(23)
    expect(ran.out).toBe('')
    expect(hasLine(ran.err, 'list', 'record the team list call')).toBe(true)
    expect(list.calls).toHaveLength(0)
  })

  it('a group set with Registry.group shows its summary in the help', async () => {
    const registry = new Registry()
    registry.group('team', 'work with the team')
    registry.register(recorder('team list').command)

    const ran = await run(['--help'], registry)

    expect(ran.code).toBe(0)
    expect(hasLine(ran.out, 'team', 'work with the team')).toBe(true)
  })

  it('a one-word command and a group live side by side', async () => {
    const solo = recorder('solo')
    const list = recorder('team list')
    const registry = new Registry().register(solo.command).register(list.command)

    const first = await run(['solo'], registry)
    const second = await run(['team', 'list'], registry)

    expect(first).toEqual({ code: 0, out: 'solo ran\n', err: '' })
    expect(second).toEqual({ code: 0, out: 'team list ran\n', err: '' })
    expect(solo.calls).toHaveLength(1)
    expect(list.calls).toHaveLength(1)
  })
})

describe('item 7: Registry.register refuses bad names', () => {
  for (const name of [' config', 'config ', 'config  check']) {
    it(`throws on a name with an empty word: ${JSON.stringify(name)}`, () => {
      const registry = new Registry()

      expect(() => registry.register(recorder(name).command)).toThrow()
      expect(registry.list()).toHaveLength(0)
    })
  }

  it('throws on a group name after a one-word command of that name', () => {
    const registry = new Registry().register(recorder('config').command)

    expect(() => registry.register(recorder('config check').command)).toThrow()
    expect(registry.list().map((command) => command.name)).toEqual(['config'])
  })

  it('throws on a one-word command after a group of that name', () => {
    const registry = new Registry().register(recorder('config check').command)

    expect(() => registry.register(recorder('config').command)).toThrow()
    expect(registry.list().map((command) => command.name)).toEqual(['config check'])
  })

  it('still throws on the same two-word name twice', () => {
    const registry = new Registry().register(recorder('config check').command)

    expect(() => registry.register(recorder('config check').command)).toThrow()
  })
})
