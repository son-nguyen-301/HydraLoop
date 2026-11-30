// Acceptance test for HL-107 item 7: src/core/index.ts re-exports the logger,
// the run ID and isRunId, from .hydraloop/specs/HL-107/spec.md and design.md
// ("The parts").
import { describe, expect, it } from 'vitest'
import * as core from '../../src/core/index.js'
import * as log from '../../src/core/log.js'
import * as markers from '../../src/core/markers/index.js'
import * as runIds from '../../src/core/run-id.js'

describe('item 7: core exports', () => {
  it('gives the same logger exports as log.ts', () => {
    expect(core.createLogger).toBe(log.createLogger)
    expect(core.formatLogLine).toBe(log.formatLogLine)
    expect(core.LOG_LEVELS).toBe(log.LOG_LEVELS)
  })

  it('gives the same run ID exports as run-id.ts', () => {
    expect(core.newRunId).toBe(runIds.newRunId)
    expect(core.resolveRunId).toBe(runIds.resolveRunId)
    expect(core.runId).toBe(runIds.runId)
    expect(core.RUN_ID_ENV).toBe(runIds.RUN_ID_ENV)
    expect(core.RUN_ID_ENV).toBe('HYDRALOOP_RUN_ID')
  })

  it('gives the same isRunId as markers/index.ts', () => {
    expect(core.isRunId).toBe(markers.isRunId)
  })

  it('each function is a function', () => {
    for (const fn of [
      core.createLogger,
      core.formatLogLine,
      core.newRunId,
      core.resolveRunId,
      core.runId,
      core.isRunId,
    ]) {
      expect(typeof fn).toBe('function')
    }
  })

  it('the core exports work as the module ones do', () => {
    const lines: string[] = []
    const logger = core.createLogger({
      write: (text) => {
        lines.push(text)
      },
    })
    logger.info('hi')
    expect(lines).toEqual(['hydraloop: info: hi\n'])
    expect(core.formatLogLine('warn', 'x')).toBe('hydraloop: warn: x\n')
    expect(core.LOG_LEVELS).toEqual(['debug', 'info', 'warn', 'error'])
    const fixed = {
      now: () => new Date('2026-11-30T09:41:00Z'),
      randomBytes: () => Uint8Array.of(0x35, 0x9f),
    }
    expect(core.newRunId(fixed)).toBe('20261130-0941-359f')
    expect(core.resolveRunId({ HYDRALOOP_RUN_ID: '20261130-ab12' })).toBe('20261130-ab12')
    expect(core.isRunId('20261130-0941-359f')).toBe(true)
    expect(core.isRunId('')).toBe(false)
  })

  it('the older core exports are still there', () => {
    expect(typeof core.HydraError).toBe('function')
    expect(typeof core.writeMarker).toBe('function')
    expect(typeof core.parseMarkers).toBe('function')
    expect(typeof core.runPlace).toBe('function')
  })
})
