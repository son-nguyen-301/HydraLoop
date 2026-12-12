// Acceptance tests for HL-111 items 2, 3 and 4: the package.json fields, the LICENSE text and
// the tsconfig.json options. The test reads only repo files. It never runs npm. No network.
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('../', import.meta.url))

interface PackageJson {
  license?: unknown
  bin?: unknown
  files?: unknown
  scripts?: Record<string, unknown>
}

interface TsConfig {
  compilerOptions?: Record<string, unknown>
}

/** Reads a file at the repo root, or throws an error that names the missing file. */
function readRepoFile(name: string): string {
  const path = ROOT + name
  if (!existsSync(path)) {
    throw new Error(`${name} does not exist at the repo root (${path})`)
  }
  return readFileSync(path, 'utf8')
}

function readPackage(): PackageJson {
  return JSON.parse(readRepoFile('package.json')) as PackageJson
}

function readTsConfig(): TsConfig {
  return JSON.parse(readRepoFile('tsconfig.json')) as TsConfig
}

/** Joins every run of white space into one space, so a line break in the text does not matter. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ')
}

describe('item 2: package.json', () => {
  it('lists the published files exactly, in order', () => {
    expect(readPackage().files).toEqual(['dist/', 'runbook/', 'schema/', 'README.md', 'LICENSE'])
  })

  it('has a prepack script that cleans and then builds', () => {
    expect(readPackage().scripts?.prepack).toBe('npm run clean && npm run build')
  })

  it('has a pack:check script that runs scripts/pack-check.sh', () => {
    expect(readPackage().scripts?.['pack:check']).toBe('sh scripts/pack-check.sh')
  })

  it('has no private field', () => {
    expect(Object.keys(readPackage())).not.toContain('private')
  })

  it('keeps the MIT license field', () => {
    expect(readPackage().license).toBe('MIT')
  })

  it('keeps the hydraloop bin at dist/cli/main.js', () => {
    expect(readPackage().bin).toEqual({ hydraloop: 'dist/cli/main.js' })
  })
})

describe('item 3: LICENSE', () => {
  it('exists at the repo root', () => {
    expect(existsSync(ROOT + 'LICENSE'), 'LICENSE does not exist at the repo root').toBe(true)
  })

  it('starts with MIT License', () => {
    expect(readRepoFile('LICENSE').startsWith('MIT License')).toBe(true)
  })

  it('holds the copyright line', () => {
    const lines = readRepoFile('LICENSE').split(/\r?\n/)
    expect(lines).toContain('Copyright (c) 2026 Nguyen Hai Son')
  })

  it('holds the MIT grant', () => {
    expect(oneLine(readRepoFile('LICENSE'))).toContain(
      'Permission is hereby granted, free of charge',
    )
  })

  it('holds the warranty text', () => {
    expect(oneLine(readRepoFile('LICENSE'))).toContain('THE SOFTWARE IS PROVIDED "AS IS"')
  })
})

describe('item 4: tsconfig.json', () => {
  it('sets inlineSources to true', () => {
    expect(readTsConfig().compilerOptions?.inlineSources).toBe(true)
  })

  it('still sets sourceMap to true', () => {
    expect(readTsConfig().compilerOptions?.sourceMap).toBe(true)
  })

  it('still sets declaration to true', () => {
    expect(readTsConfig().compilerOptions?.declaration).toBe(true)
  })
})
