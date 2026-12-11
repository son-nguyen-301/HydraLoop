// Test for a review round 1 fix in HL-301: at the timeout, gh gets SIGKILL, so a gh that
// ignores SIGTERM cannot hold the lookup past 5 seconds. node:child_process is mocked, so no
// real gh runs.
import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { GH_TOKEN_TIMEOUT_MS, readGhToken } from '../../../src/core/github/token.js'

const { execFileMock } = vi.hoisted(() => ({ execFileMock: vi.fn() }))

vi.mock('node:child_process', () => ({
  execFile: execFileMock,
  default: { execFile: execFileMock },
}))

describe('readGhToken kills gh at the timeout', () => {
  it('passes the timeout with SIGKILL as the kill signal', async () => {
    execFileMock.mockImplementation((...args: unknown[]) => {
      const callback = args.at(-1)
      if (typeof callback === 'function') {
        setImmediate(() => {
          ;(callback as (error: Error | null, stdout: string) => void)(null, 'test-token-kill-1\n')
        })
      }
      return new EventEmitter()
    })
    await expect(readGhToken()).resolves.toBe('test-token-kill-1\n')
    expect(execFileMock).toHaveBeenCalledTimes(1)
    expect(execFileMock.mock.calls[0]?.[2]).toMatchObject({
      timeout: GH_TOKEN_TIMEOUT_MS,
      killSignal: 'SIGKILL',
    })
  })
})
