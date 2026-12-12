// The built-in commands.
import { registerConfigCommands } from './commands/config.js'
import { pushCommand, type PushDeps } from './commands/push.js'
import { Registry } from './registry.js'
import { versionCommand } from './version.js'

/** What the built-in commands read. Each one defaults to the real process. */
export type CommandDeps = PushDeps

/** A new registry with every built-in command. */
export function defaultRegistry(deps: CommandDeps = {}): Registry {
  return registerConfigCommands(new Registry().register(versionCommand), deps).register(
    pushCommand(deps),
  )
}
