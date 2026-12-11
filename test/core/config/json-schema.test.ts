// Acceptance tests for HL-204 items 2 to 5: the JSON Schema for hydraloop.yaml.
// The cases come from the table in .hydraloop/specs/HL-204/spec.md.
// ajv compiles the committed file, so the tests check the file that ships.
import { readFileSync } from 'node:fs'
import { Ajv, type ValidateFunction } from 'ajv'
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import {
  repoConfigJsonSchema,
  repoConfigJsonSchemaText,
} from '../../../src/core/config/json-schema.js'
import * as core from '../../../src/core/index.js'
import { repoConfigSchema } from '../../../src/core/index.js'

type Data = Record<string, unknown>

const SCHEMA_FILE = new URL('../../../schema/hydraloop.schema.json', import.meta.url)

function readText(url: URL): string {
  return readFileSync(url, 'utf8')
}

function readYaml(path: string): Data {
  return parseYaml(readText(new URL(path, import.meta.url))) as Data
}

// Compiled once, on first use, so a missing file fails each test with a clear error.
let compiled: ValidateFunction | undefined

function validator(): ValidateFunction {
  if (compiled === undefined) {
    const ajv = new Ajv({ strict: true, allErrors: true })
    compiled = ajv.compile(JSON.parse(readText(SCHEMA_FILE)) as object)
  }
  return compiled
}

// The verdict of ajv and of zod on one sample. Both must give the expected verdict.
function expectVerdict(sample: unknown, expected: boolean): void {
  const validate = validator()
  const ajvVerdict = validate(sample)
  const zodVerdict = repoConfigSchema.safeParse(sample).success
  // The ajv errors go in the message, so a wrong verdict shows why.
  const errors = JSON.stringify(validate.errors ?? [])
  expect({ ajv: ajvVerdict, zod: zodVerdict }, errors).toEqual({ ajv: expected, zod: expected })
}

// The three required keys. Every other case adds to these.
const BASE: Data = { repo: 'son-nguyen-301/HydraLoop', owner: 'son-nguyen-301', id: 'HL' }

function withBase(extra: Data): Data {
  return { ...BASE, ...extra }
}

function without(key: string): Data {
  const copy = { ...BASE }
  delete copy[key]
  return copy
}

describe('item 2: the Homereel example passes the JSON Schema', () => {
  it('ajv in strict mode compiles the committed file', () => {
    expect(() => validator()).not.toThrow()
  })

  it('test/fixtures/config/homereel.yaml passes, and zod agrees', () => {
    expectVerdict(readYaml('../../fixtures/config/homereel.yaml'), true)
  })
})

describe('item 3: required keys and unknown keys', () => {
  it("this repo's hydraloop.yaml passes, and zod agrees", () => {
    expectVerdict(readYaml('../../../hydraloop.yaml'), true)
  })

  it('a file with only repo, owner and id passes', () => {
    expectVerdict({ ...BASE }, true)
  })

  it.each(['repo', 'owner', 'id'])('a file with no %s fails', (key) => {
    expectVerdict(without(key), false)
  })

  it('an unknown top-level key passes', () => {
    expectVerdict(withBase({ future_key: { any: ['thing'] } }), true)
  })

  it.each<[string, Data]>([
    ['limits', { limits: { daily: 5, future_key: true } }],
    ['merge', { merge: { method: 'squash', future_key: 'x' } }],
    ['shape', { shape: { future_key: [1, 2] } }],
    ['run', { run: { start: 'npm run dev', future_key: 1 } }],
    ['notify', { notify: { channel: 'ntfy', future_key: 'x' } }],
    ['models.escalate', { models: { escalate: { to: 'claude-code/opus', future_key: 1 } } }],
  ])('an unknown key inside %s passes', (_block, extra) => {
    expectVerdict(withBase(extra), true)
  })
})

describe('item 4: bad values fail, and ajv agrees with zod', () => {
  it.each<[string, Data]>([
    ['repo: ../x', { repo: '../x' }],
    ['id: hr', { id: 'hr' }],
    ['limits.daily: 0', { limits: { daily: 0 } }],
    ['a checks item with a space at the end', { checks: ['npm test '] }],
    ['a checks item with a space at the start', { checks: [' npm test'] }],
    ['a checks item on two lines', { checks: ['npm\ntest'] }],
    ['notify: smoke', { notify: 'smoke' }],
    ['runner empty', { runner: '' }],
    ['runner only spaces', { runner: '   ' }],
    ['runner on two lines', { runner: 'HydraLoop\ntask runner' }],
    ['runner with a CR in it', { runner: 'a\rb' }],
  ])('%s fails', (_name, extra) => {
    expectVerdict(withBase(extra), false)
  })

  it.each<[string, Data]>([
    ['repo: son-nguyen-301/homereel', { repo: 'son-nguyen-301/homereel' }],
    ['id: HR', { id: 'HR' }],
    ['limits.daily: 1', { limits: { daily: 1 } }],
    ['a checks item with no edge space', { checks: ['npm test'] }],
    ['notify: ntfy', { notify: 'ntfy' }],
    ['runner one line', { runner: 'HydraLoop task runner' }],
    // runner is a line kind. A line may have spaces at the ends; a command may not.
    ['runner with spaces at the ends', { runner: '  HydraLoop task runner  ' }],
  ])('%s passes', (_name, extra) => {
    expectVerdict(withBase(extra), true)
  })
})

describe('item 5: the committed file is the generated schema', () => {
  it('the file text equals repoConfigJsonSchemaText()', () => {
    expect(readText(SCHEMA_FILE)).toBe(repoConfigJsonSchemaText())
  })

  it('the text is the schema as JSON with two-space indent and one LF at the end', () => {
    expect(repoConfigJsonSchemaText()).toBe(JSON.stringify(repoConfigJsonSchema(), null, 2) + '\n')
  })

  it('the file parses to repoConfigJsonSchema()', () => {
    expect(JSON.parse(readText(SCHEMA_FILE))).toEqual(repoConfigJsonSchema())
  })

  it('the schema is draft-07, titled hydraloop.yaml, and requires repo, owner and id', () => {
    const schema = JSON.parse(readText(SCHEMA_FILE)) as Data
    expect(schema.$schema).toBe('http://json-schema.org/draft-07/schema#')
    expect(schema.title).toBe('hydraloop.yaml')
    expect([...(schema.required as string[])].sort()).toEqual(['id', 'owner', 'repo'])
  })

  it('the $comment names npm run build and src/core/config/schema.ts', () => {
    const schema = JSON.parse(readText(SCHEMA_FILE)) as Data
    expect(schema.$comment).toEqual(expect.stringContaining('npm run build'))
    expect(schema.$comment).toEqual(expect.stringContaining('src/core/config/schema.ts'))
  })

  it('the core exports both functions', () => {
    expect(core).toHaveProperty('repoConfigJsonSchema', repoConfigJsonSchema)
    expect(core).toHaveProperty('repoConfigJsonSchemaText', repoConfigJsonSchemaText)
  })
})
