// Acceptance tests for HL-2001 items 2 and 3: a command cannot take a name or an
// option that commander or the global options own. The registry throws, the
// message names the clash, and the command is not added.
import { describe, expect, it } from 'vitest'
import { Registry } from '../../src/cli/registry.js'
import type { Command, OptionSpec } from '../../src/cli/registry.js'

function command(name: string, options?: OptionSpec[]): Command {
  const made: Command = {
    name,
    summary: `run ${name}`,
    handler: () => ({ ok: true, text: `${name} ran` }),
  }
  if (options !== undefined) {
    made.options = options
  }
  return made
}

function option(flags: string): OptionSpec {
  return { flags, description: 'an option' }
}

// The message of the error fn throws, or undefined when it does not throw.
function thrownMessage(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (err) {
    return err instanceof Error ? err.message : String(err)
  }
  return undefined
}

describe('item 2: the command name help is reserved', () => {
  for (const name of ['help', 'help me', 'config help']) {
    it(`register of "${name}" throws and names help`, () => {
      const registry = new Registry()

      expect(thrownMessage(() => registry.register(command(name)))).toBe(
        'command name is reserved: help',
      )
    })

    it(`"${name}" is not added after the throw`, () => {
      const registry = new Registry().register(command('alpha'))
      expect(() => registry.register(command(name))).toThrow()

      expect(registry.get(name)).toBeUndefined()
      expect(registry.list().map((c) => c.name)).toEqual(['alpha'])
    })
  }

  it('group("help", ...) throws and names help', () => {
    const registry = new Registry()

    expect(thrownMessage(() => registry.group('help', 'help things'))).toBe(
      'command name is reserved: help',
    )
    expect(registry.groupSummary('help')).toBeUndefined()
  })

  it('a reserved name gives the reserved message when a group of that name exists', () => {
    const registry = new Registry().register(command('config check'))

    expect(thrownMessage(() => registry.register(command('config help')))).toBe(
      'command name is reserved: help',
    )
    expect(registry.list().map((c) => c.name)).toEqual(['config check'])
  })

  for (const name of ['helper', 'helpme', 'config helper', 'helper me']) {
    it(`register of "${name}" is fine`, () => {
      const registry = new Registry()
      const made = command(name)

      expect(() => registry.register(made)).not.toThrow()
      expect(registry.get(name)).toBe(made)
    })
  }

  it('group("helper", ...) is fine', () => {
    const registry = new Registry()

    expect(() => registry.group('helper', 'helper things')).not.toThrow()
    expect(registry.groupSummary('helper')).toBe('helper things')
  })
})

describe('item 3: the global and commander flags are reserved as options', () => {
  // Flags as written in the option, and the flag the message names.
  const reserved: Array<[flags: string, flag: string]> = [
    ['--json', '--json'],
    ['--repo <x>', '--repo'],
    ['--verbose', '--verbose'],
    ['--version', '--version'],
    ['--help', '--help'],
    ['-V', '-V'],
    ['-h', '-h'],
    ['-j, --json', '--json'],
    ['-j|--json', '--json'],
    ['--no-json', '--no-json'],
    ['--no-verbose', '--no-verbose'],
  ]

  for (const [flags, flag] of reserved) {
    it(`an option "${flags}" throws and names ${flag}`, () => {
      const registry = new Registry()

      expect(thrownMessage(() => registry.register(command('greet', [option(flags)])))).toBe(
        `option is reserved: ${flag} (command greet)`,
      )
    })

    it(`a command with "${flags}" is not added after the throw`, () => {
      const registry = new Registry().register(command('alpha'))
      expect(() => registry.register(command('greet', [option(flags)]))).toThrow()

      expect(registry.get('greet')).toBeUndefined()
      expect(registry.list().map((c) => c.name)).toEqual(['alpha'])
    })
  }

  it('the message names the full command name of a two-word command', () => {
    const registry = new Registry()

    expect(
      thrownMessage(() => registry.register(command('config check', [option('--json')]))),
    ).toBe('option is reserved: --json (command config check)')
  })

  it('a reserved flag after a fine option still throws', () => {
    const registry = new Registry()
    const options = [option('--limit <n>'), option('--repo <owner/name>')]

    expect(thrownMessage(() => registry.register(command('greet', options)))).toBe(
      'option is reserved: --repo (command greet)',
    )
    expect(registry.get('greet')).toBeUndefined()
  })

  // Flags match exactly, with case: -V is reserved, -v and --JSON are not.
  for (const flags of ['--json-out', '--repository <x>', '-v', '--JSON', '--branch <name>']) {
    it(`an option "${flags}" is fine`, () => {
      const registry = new Registry()
      const made = command('greet', [option(flags)])

      expect(() => registry.register(made)).not.toThrow()
      expect(registry.get('greet')).toBe(made)
    })
  }

  it('a command named help with the option --json gives the name message', () => {
    const registry = new Registry()

    expect(thrownMessage(() => registry.register(command('help', [option('--json')])))).toBe(
      'command name is reserved: help',
    )
    expect(registry.get('help')).toBeUndefined()
  })

  it('an argument part like <json> or [help] is not a flag', () => {
    const registry = new Registry()
    const made = command('greet', [option('--format <json>'), option('--topic [help]')])

    expect(() => registry.register(made)).not.toThrow()
    expect(registry.get('greet')).toBe(made)
  })
})
