// Acceptance tests for HL-214 item 15: the core exports checkCommand and its types, and not
// splitCommands. The cases come from .hydraloop/specs/HL-214/spec.md.
//
// The type imports below fail typecheck if the core does not export CheckContext and CheckResult.
import { describe, expect, it } from 'vitest'
import * as core from '../../../src/core/index.js'
import type { CheckContext, CheckResult } from '../../../src/core/index.js'
import { checkCommand } from '../../../src/core/never/check.js'

describe('item 15: core exports', () => {
  it('checkCommand from the core is the same function as from never/check.ts', () => {
    expect(typeof core.checkCommand).toBe('function')
    expect(core.checkCommand).toBe(checkCommand)
  })

  it('splitCommands is not exported from the core', () => {
    expect(Object.keys(core)).not.toContain('splitCommands')
    expect('splitCommands' in core).toBe(false)
  })

  it('the core types fit a call and its results', () => {
    const ctx: CheckContext = {
      repo: 'son-nguyen-301/HydraLoop',
      defaultBranch: 'main',
      currentBranch: 'hl/214-command-checker',
      ownIssues: [5],
    }
    const refused: CheckResult = core.checkCommand('git push origin main', ctx)
    expect(refused.ok).toBe(false)
    if (!refused.ok) {
      expect(refused.rule).toBe('default-branch')
    }
    const allowed: CheckResult = core.checkCommand('git push origin hl/214-command-checker', ctx)
    expect(allowed).toEqual({ ok: true })
  })
})
