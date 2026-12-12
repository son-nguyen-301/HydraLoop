// The package version and the version command.
import { readFileSync } from 'node:fs'
import type { Command } from './registry.js'

/** Reads the version from package.json. Works from src/cli/ and dist/cli/. */
export function readVersion(): string {
  const url = new URL('../../package.json', import.meta.url)
  const pkg: unknown = JSON.parse(readFileSync(url, 'utf8'))
  const version = (pkg as { version?: unknown } | null)?.version
  if (typeof version !== 'string') {
    throw new Error('package.json has no version')
  }
  return version
}

export const versionCommand: Command = {
  name: 'version',
  summary: 'print the HydraLoop version',
  // The version runCli was given, so `version` and `--version` print one value.
  handler: (ctx) => {
    const { version } = ctx
    return { ok: true, text: version, data: { version } }
  },
}
