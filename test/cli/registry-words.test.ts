// HL-203: a command name is one word or two (draft decision 1). The approved
// groups tests cover empty words and clashes; this file covers the word count.
import { describe, expect, it } from 'vitest'
import { commandWords, Registry } from '../../src/cli/registry.js'
import type { Command } from '../../src/cli/registry.js'

function command(name: string): Command {
  return { name, summary: 'do it', handler: () => ({ ok: true, text: 'done' }) }
}

describe('command name words', () => {
  it('splits a one-word and a two-word name', () => {
    expect(commandWords('version')).toEqual(['version'])
    expect(commandWords('config check')).toEqual(['config', 'check'])
  })

  it('throws on a name of three words', () => {
    expect(() => commandWords('config check all')).toThrow('bad command name: "config check all"')
    expect(() => new Registry().register(command('config check all'))).toThrow(
      'bad command name: "config check all"',
    )
  })

  it('throws on a group name of two words', () => {
    expect(() => new Registry().group('config check', 'x')).toThrow(
      'bad command name: "config check"',
    )
  })

  it('throws when a one-word command takes a name set with group', () => {
    const registry = new Registry().group('config', 'check and print the config')
    expect(() => registry.register(command('config'))).toThrow(
      'command name clashes with a group: config',
    )
  })
})
