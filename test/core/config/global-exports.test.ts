// Acceptance test for HL-205 item 12: src/core/index.ts exports the global
// config API, and keeps the shared YAML parser and the value kinds inside.
import { describe, expect, it } from 'vitest'
import * as core from '../../../src/core/index.js'
import type {
  GlobalConfig,
  GlobalConfigInput,
  LoadedGlobalConfig,
} from '../../../src/core/index.js'

describe('core exports for the global config', () => {
  it('exports the global API', () => {
    for (const name of [
      'globalConfigSchema',
      'GLOBAL_CONFIG_KEYS',
      'GLOBAL_BLOCK_KEYS',
      'loadGlobalConfig',
      'parseGlobalConfig',
      'hydraloopHome',
      'GLOBAL_CONFIG_FILE',
    ]) {
      expect(core).toHaveProperty(name)
    }
    expect(typeof core.loadGlobalConfig).toBe('function')
    expect(typeof core.parseGlobalConfig).toBe('function')
    expect(typeof core.hydraloopHome).toBe('function')
    expect(core.GLOBAL_CONFIG_FILE).toBe('config.yaml')
  })

  it('does not export the shared YAML parser or the value kinds', () => {
    for (const name of [
      'parseConfigText',
      'line',
      'command',
      'duration',
      'model',
      'positiveInt',
      'lines',
      'commands',
      'login',
      'timeZone',
    ]) {
      expect(core).not.toHaveProperty(name)
    }
  })

  it('still exports the repo API', () => {
    for (const name of [
      'ConfigError',
      'issueLines',
      'loadRepoConfig',
      'parseRepoConfig',
      'REPO_CONFIG_FILE',
    ]) {
      expect(core).toHaveProperty(name)
    }
  })

  it('exports the types', () => {
    const input: GlobalConfigInput = { version: 1, person: { name: 'Son' } }
    const config: GlobalConfig = core.globalConfigSchema.parse(input)
    const loaded: LoadedGlobalConfig = {
      config,
      warnings: [],
      path: '/x/config.yaml',
      home: '/x',
      style: null,
      stylePath: null,
    }
    expect(loaded.config).toEqual({ version: 1, person: { name: 'Son' } })
  })
})
