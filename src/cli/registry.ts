// The command registry. Each command is a name, a summary, its options and a
// handler that returns one result object. The CLI builds its parser from it.
import type { Logger } from '../core/log.js'

/** Options every command takes. */
export interface GlobalOptions {
  json: boolean
  verbose: boolean
  repo?: string
}

/** One command option, in commander flag syntax: "--limit <n>" or "--dry-run". */
export interface OptionSpec {
  flags: string
  description: string
  default?: string | boolean
}

/** What a handler returns. src/cli/output.ts prints it. */
export interface CommandResult {
  ok: boolean
  text: string
  data?: unknown
}

/** What a handler gets. */
export interface CommandContext {
  /** The command's own options, as commander parsed them. */
  options: Record<string, unknown>
  global: GlobalOptions
  /** The logger: one line per call on stderr; debug only with --verbose. */
  log: Logger
  /** The version runCli was given. The version command prints it. */
  version: string
}

export interface Command {
  name: string
  summary: string
  options?: OptionSpec[]
  handler(ctx: CommandContext): CommandResult | Promise<CommandResult>
}

/** Command words commander owns: it adds a help command to the program and to each group. */
export const RESERVED_NAMES: readonly string[] = ['help']

/** Flags commander or the global options own. A long one's --no- form is reserved too. */
export const RESERVED_FLAGS: readonly string[] = [
  '--json',
  '--repo',
  '--verbose',
  '--version',
  '--help',
  '-V',
  '-h',
]

/** The flags in a commander flags string, "-j, --json <x>": the parts that start with "-". */
export function optionFlags(flags: string): string[] {
  return flags.split(/[ ,|]+/).filter((part) => part.startsWith('-'))
}

function isReservedFlag(flag: string): boolean {
  if (RESERVED_FLAGS.includes(flag)) {
    return true
  }
  return flag.startsWith('--no-') && RESERVED_FLAGS.includes(`--${flag.slice('--no-'.length)}`)
}

/** Throws when a word of the name is reserved. */
function checkReservedName(words: string[]): void {
  for (const word of words) {
    if (RESERVED_NAMES.includes(word)) {
      throw new Error(`command name is reserved: ${word}`)
    }
  }
}

/** Throws when an option of the command holds a reserved flag. */
function checkReservedOptions(command: Command): void {
  for (const option of command.options ?? []) {
    for (const flag of optionFlags(option.flags)) {
      if (isReservedFlag(flag)) {
        throw new Error(`option is reserved: ${flag} (command ${command.name})`)
      }
    }
  }
}

/** The words of a command name: one or two, split on one space. Throws on an empty word or more than two. */
export function commandWords(name: string): string[] {
  const words = name.split(' ')
  if (words.length > 2 || words.some((word) => word === '')) {
    throw new Error(`bad command name: ${JSON.stringify(name)}`)
  }
  return words
}

/**
 * Holds commands by name, in the order they were registered. A name of two
 * words, "config check", puts the command in the group "config".
 */
export class Registry {
  private readonly commands = new Map<string, Command>()
  private readonly groups = new Map<string, string>()

  register(command: Command): this {
    const words = commandWords(command.name)
    checkReservedName(words)
    checkReservedOptions(command)
    if (this.commands.has(command.name)) {
      throw new Error(`command already registered: ${command.name}`)
    }
    if (this.isGroup(command.name)) {
      throw new Error(`command name clashes with a group: ${command.name}`)
    }
    for (let i = 1; i < words.length; i += 1) {
      const group = words.slice(0, i).join(' ')
      if (this.commands.has(group)) {
        throw new Error(`command name clashes with a group: ${group}`)
      }
    }
    this.commands.set(command.name, command)
    return this
  }

  /** Sets the help summary of a group. A group name is one word. */
  group(name: string, summary: string): this {
    if (commandWords(name).length !== 1) {
      throw new Error(`bad command name: ${JSON.stringify(name)}`)
    }
    checkReservedName([name])
    if (this.commands.has(name)) {
      throw new Error(`command name clashes with a group: ${name}`)
    }
    this.groups.set(name, summary)
    return this
  }

  /** The help summary of a group, or undefined when none was set. */
  groupSummary(name: string): string | undefined {
    return this.groups.get(name)
  }

  get(name: string): Command | undefined {
    return this.commands.get(name)
  }

  list(): Command[] {
    return [...this.commands.values()]
  }

  /** True when a group summary is set for this name or a registered command sits under it. */
  private isGroup(name: string): boolean {
    if (this.groups.has(name)) {
      return true
    }
    const prefix = `${name} `
    for (const key of this.commands.keys()) {
      if (key.startsWith(prefix)) {
        return true
      }
    }
    return false
  }
}
