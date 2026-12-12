// Builder tests for HL-315, beside the approved acceptance tests: a call that throws at once
// instead of rejecting, and a throw outside any call. No test calls GitHub or the network.
import { describe, expect, it } from 'vitest'
import { main, runSmoke } from '../../scripts/smoke-github.js'
import { FakeGitHub } from '../support/fake-github.js'

describe('HL-315 smoke script: throws', () => {
  it('a call that throws at once prints a fail line and the run goes on', async () => {
    const fake = new FakeGitHub({ login: 'smoke-bot' })
    fake.whoAmI = () => {
      throw new Error('boom\nnow')
    }
    const lines: string[] = []
    const counts = await runSmoke(fake, (line) => lines.push(line))
    expect(lines[0]).toBe('fail whoAmI: boom now')
    expect(lines[1]).toBe('ok   listRepoLabels: 0 labels')
    expect(lines.at(-1)).toBe('5 ok, 1 failed, 6 skipped')
    expect(counts).toEqual({ ok: 5, failed: 1, skipped: 6 })
  })

  it('a throw outside a call prints one stderr line and exits 1', async () => {
    const err: string[] = []
    const code = await main(['--repo', 'test-owner/test-repo'], {
      io: {
        out: () => {
          throw new Error('stdout\nclosed')
        },
        err: (line) => err.push(line),
      },
      env: {},
      makeClient: () => new FakeGitHub(),
    })
    expect(code).toBe(1)
    expect(err).toEqual(['smoke-github: stdout closed'])
  })

  it('exits 1 and does not throw when stderr throws too', async () => {
    const code = await main(['--repo', 'test-owner/test-repo'], {
      io: {
        out: () => {
          throw new Error('closed')
        },
        err: () => {
          throw new Error('closed')
        },
      },
      env: {},
      makeClient: () => new FakeGitHub(),
    })
    expect(code).toBe(1)
  })
})
