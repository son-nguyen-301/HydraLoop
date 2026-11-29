// Acceptance test for HL-210 item 11: src/core/index.ts re-exports the markers
// module, from .hydraloop/specs/HL-210/spec.md and design.md ("The parts").
import { describe, expect, it } from 'vitest'
import * as core from '../../../src/core/index.js'
import * as markers from '../../../src/core/markers/index.js'

describe('item 11: core exports', () => {
  it('src/core/index.ts gives the same functions as markers/index.ts', () => {
    expect(core.writeMarker).toBe(markers.writeMarker)
    expect(core.parseMarkers).toBe(markers.parseMarkers)
    expect(core.encodeMarkerValue).toBe(markers.encodeMarkerValue)
    expect(core.splitMarkerFields).toBe(markers.splitMarkerFields)
  })

  it('each one is a function', () => {
    for (const fn of [
      core.writeMarker,
      core.parseMarkers,
      core.encodeMarkerValue,
      core.splitMarkerFields,
    ]) {
      expect(typeof fn).toBe('function')
    }
  })

  it('the core exports work as the module ones do', () => {
    const text = core.writeMarker('claim', { run: 'x', at: '2026-11-30T04:12:00Z' })
    expect(text).toBe('<!-- hydraloop:claim run=x at=2026-11-30T04:12:00Z -->')
    expect(core.parseMarkers(text)).toEqual([
      { kind: 'claim', run: 'x', at: '2026-11-30T04:12:00Z' },
    ])
    expect(core.encodeMarkerValue('a b')).toBe('"a b"')
    expect(core.splitMarkerFields('v=1')?.get('v')).toBe('1')
  })

  it('the kinds exports are still there', () => {
    expect(core.MARKER_KINDS).toHaveLength(14)
    expect(typeof core.isMarkerKind).toBe('function')
  })
})
