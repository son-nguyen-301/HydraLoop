// The config helpers stay inside the core; only the named API is exported.
import { describe, expect, it } from 'vitest'
import * as core from '../../../src/core/index.js'

describe('core exports for the config loader', () => {
  it('exports the loader API and not the line helpers', () => {
    for (const name of [
      'ConfigError',
      'issueLines',
      'loadRepoConfig',
      'parseRepoConfig',
      'REPO_CONFIG_FILE',
    ]) {
      expect(core).toHaveProperty(name)
    }
    expect(core).not.toHaveProperty('formatPath')
    expect(core).not.toHaveProperty('kindOf')
  })
})
