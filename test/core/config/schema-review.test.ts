// Cases added after review round 1 of HL-201. The approved acceptance tests
// are in schema.test.ts and stay unchanged.
import { describe, expect, it } from 'vitest'
import { BLOCK_KEYS, repoConfigSchema, type BlockName } from '../../../src/core/index.js'

const BASE = { repo: 'son-nguyen-301/HydraLoop', owner: 'son-nguyen-301', id: 'HL' }

const ok = (data: Record<string, unknown>): boolean => repoConfigSchema.safeParse(data).success

describe('repo has no part made only of dots', () => {
  for (const repo of ['../..', './x', 'x/..', 'x/.', '../x']) {
    it(`${repo} fails`, () => {
      expect(ok({ ...BASE, repo })).toBe(false)
    })
  }
  for (const repo of ['a/b', 'son-nguyen-301/HydraLoop', 'a.b/.github', '.x/y.z']) {
    it(`${repo} passes`, () => {
      expect(ok({ ...BASE, repo })).toBe(true)
    })
  }
})

describe('owner and runbook', () => {
  it('an owner with a space at the start or end fails', () => {
    expect(ok({ ...BASE, owner: '  son  ' })).toBe(false)
    expect(ok({ ...BASE, owner: 'son ' })).toBe(false)
  })

  it('an empty or blank runbook fails, a number or a version string passes', () => {
    expect(ok({ ...BASE, runbook: '' })).toBe(false)
    expect(ok({ ...BASE, runbook: '  ' })).toBe(false)
    expect(ok({ ...BASE, runbook: '1.0' })).toBe(true)
    expect(ok({ ...BASE, runbook: 0.1 })).toBe(true)
  })
})

describe('BLOCK_KEYS names its blocks in the type', () => {
  it('each block name reads as a list', () => {
    const names: BlockName[] = [
      'notify',
      'rules',
      'limits',
      'merge',
      'models',
      'memory',
      'shape',
      'run',
      'ops',
      'after_merge',
    ]
    expect(Object.keys(BLOCK_KEYS).sort()).toEqual([...names].sort())
    for (const name of names) expect(Array.isArray(BLOCK_KEYS[name])).toBe(true)
    // @ts-expect-error: not a block name
    expect(BLOCK_KEYS.limit).toBeUndefined()
  })
})
