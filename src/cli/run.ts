// Builds the commander program from a registry and runs it on an argument list.
// Kept apart from main.ts so tests can call it with a fake stdout and stderr.
import { Command as Program, CommanderError } from 'commander'
import { EXIT_CODES, EXIT_OK, HydraError, toHydraError } from '../core/errors.js'
import { createLogger } from '../core/log.js'
import { printError, printResult } from './output.js'
import type { CliIo } from './output.js'
import { commandWords } from './registry.js'
import type { CommandResult, GlobalOptions, Registry } from './registry.js'

export type { CliIo } from './output.js'

export interface RunOptions {
  registry: Registry
  /** The version, or a function that reads it. A function that throws fails the run cleanly. */
  version: string | (() => string)
  io: CliIo
}

function toGlobal(values: Record<string, unknown>): GlobalOptions {
  const global: GlobalOptions = {
    json: values.json === true,
    verbose: values.verbose === true,
  }
  if (typeof values.repo === 'string') {
    global.repo = values.repo
  }
  return global
}

/** Whether --json is in argv, before any "--". Used when parsing failed. */
function argvHasJson(argv: string[]): boolean {
  const end = argv.indexOf('--')
  return (end === -1 ? argv : argv.slice(0, end)).includes('--json')
}

/**
 * Runs the CLI on argv (the user arguments only, without node and the script)
 * and returns the exit code from the table in src/core/errors.ts.
 */
export async function runCli(argv: string[], options: RunOptions): Promise<number> {
  const { registry, io } = options
  let result: CommandResult | undefined
  let json: boolean | undefined

  try {
    const version = typeof options.version === 'function' ? options.version() : options.version
    const program = new Program('hydraloop')
    program
      .exitOverride()
      // Commander's own error lines are dropped; the catch below prints one line.
      .configureOutput({
        writeOut: (text) => io.stdout(text),
        writeErr: (text) => io.stderr(text),
        outputError: () => {},
      })
      .configureHelp({ showGlobalOptions: true })
      .version(version)
      .option('--json', 'print the result as one JSON line')
      .option('--repo <owner/name>', 'the GitHub repo to act on')
      .option('--verbose', 'print more detail')

    // A two-word name, "config check", puts the command in the group "config".
    const groups = new Map<string, Program>()
    for (const command of registry.list()) {
      const [first = command.name, second] = commandWords(command.name)
      let parent = program
      let leaf = first
      if (second !== undefined) {
        let group = groups.get(first)
        if (group === undefined) {
          group = program.command(first).description(registry.groupSummary(first) ?? '')
          groups.set(first, group)
        }
        parent = group
        leaf = second
      }
      const sub = parent.command(leaf).description(command.summary)
      for (const option of command.options ?? []) {
        sub.option(option.flags, option.description, option.default)
      }
      sub.action(async (opts: Record<string, unknown>, cmd: Program) => {
        const global = toGlobal(cmd.optsWithGlobals())
        json = global.json
        // An arrow keeps io bound; a throw from a log line goes up to the catch below.
        const log = createLogger({ verbose: global.verbose, write: (text) => io.stderr(text) })
        result = await command.handler({ options: opts, global, log, version })
      })
    }

    await program.parseAsync(argv, { from: 'user' })
    if (result === undefined) {
      throw new HydraError('INTERNAL', 'no command ran')
    }
    // Printing stays inside the try: a result that cannot be printed (data that
    // JSON cannot hold) fails with one line too.
    printResult(result, { json: json ?? false, io })
    return result.ok ? EXIT_OK : EXIT_CODES.INTERNAL
  } catch (err) {
    const asJson = json ?? argvHasJson(argv)
    if (err instanceof CommanderError) {
      if (err.exitCode === 0) {
        // Help or the version. Commander has written it.
        return EXIT_OK
      }
      if (err.code === 'commander.help') {
        // No command given. Commander has written the help on stderr.
        return EXIT_CODES.USAGE
      }
      const usage = new HydraError('USAGE', err.message.replace(/^error:\s*/, ''))
      printError(usage, { json: asJson, io })
      return usage.exitCode
    }
    const error = toHydraError(err)
    printError(error, { json: asJson, io })
    return error.exitCode
  }
}
