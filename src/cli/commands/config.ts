// The config commands: config check and config show. Both read hydraloop.yaml
// from the current folder, and the global file on a local run, through
// loadConfig. The handlers only format what the core gives (P-001).
import { stringify } from 'yaml'
import { loadConfig, type LoadConfigOptions, type LoadedConfig } from '../../core/config/index.js'
import type { ConfigSource } from '../../core/config/merge.js'
import type { RepoConfig } from '../../core/config/schema.js'
import type { Env, RunPlace } from '../../core/env.js'
import type { Command, Registry } from '../registry.js'

/** What the config commands read. Each one defaults to the real process. */
export interface ConfigDeps {
  /** The folder that holds hydraloop.yaml. Default: process.cwd(). */
  cwd?: () => string
  /** Default: process.env. */
  env?: Env
  /** The HydraLoop home folder, passed to loadConfig. */
  home?: string
  /** The user's home, passed to loadConfig. */
  userHome?: string
}

/** The data both commands give with --json. */
export interface ConfigData {
  config: RepoConfig
  sources: Record<string, ConfigSource>
  warnings: string[]
  /** The loader's log lines, such as the cloud run line. */
  notes: string[]
  run: RunPlace
  files: { repo: string; global: string | null }
}

export const CONFIG_GROUP = 'config'
export const CONFIG_GROUP_SUMMARY = 'check and print the config'

async function load(deps: ConfigDeps): Promise<ConfigData> {
  // The log lines come back in loaded.lines; nothing goes to stderr outside the CLI's io.
  const options: LoadConfigOptions = {
    env: deps.env ?? process.env,
    log: () => {},
  }
  if (deps.home !== undefined) {
    options.home = deps.home
  }
  if (deps.userHome !== undefined) {
    options.userHome = deps.userHome
  }
  const dir = deps.cwd ? deps.cwd() : process.cwd()
  const loaded: LoadedConfig = await loadConfig(dir, options)
  return {
    config: loaded.config,
    sources: loaded.sources,
    warnings: loaded.warnings,
    notes: loaded.lines,
    run: loaded.run,
    files: { repo: loaded.repo.path, global: loaded.global?.path ?? null },
  }
}

function lines(data: ConfigData, prefix: string): string[] {
  return [
    ...data.notes.map((line) => `${prefix}note: ${line}`),
    ...data.warnings.map((line) => `${prefix}warning: ${line}`),
  ]
}

/** The config check and config show commands. */
export function configCommands(deps: ConfigDeps = {}): Command[] {
  const check: Command = {
    name: `${CONFIG_GROUP} check`,
    summary: 'check hydraloop.yaml and the global config',
    handler: async () => {
      const data = await load(deps)
      return { ok: true, text: ['ok', ...lines(data, '')].join('\n'), data }
    },
  }
  const show: Command = {
    name: `${CONFIG_GROUP} show`,
    summary: 'print the merged config',
    handler: async () => {
      const data = await load(deps)
      const yaml = stringify(data.config).trimEnd()
      return { ok: true, text: [...lines(data, '# '), yaml].join('\n'), data }
    },
  }
  return [check, show]
}

/** Adds the config group and its commands to a registry. */
export function registerConfigCommands(registry: Registry, deps: ConfigDeps = {}): Registry {
  registry.group(CONFIG_GROUP, CONFIG_GROUP_SUMMARY)
  for (const command of configCommands(deps)) {
    registry.register(command)
  }
  return registry
}
