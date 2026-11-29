// Added in review round 1 of HL-210: a browser also ends an HTML comment at --!>, so a frame
// that holds one is not a marker, and the next good marker after it is still found.
import { describe, expect, it } from 'vitest'
import { parseMarkers } from '../../../src/core/markers/index.js'

describe('parseMarkers and --!>', () => {
  it('gives no marker when the fields part holds --!>', () => {
    expect(parseMarkers('<!-- hydraloop:landed run=a x="--!> shown" -->')).toEqual([])
    expect(parseMarkers('<!-- hydraloop:claim run=a --!> shown -->')).toEqual([])
  })

  it('still finds the next good marker', () => {
    const text = '<!-- hydraloop:claim run=a --!> shown <!-- hydraloop:built run=b -->'
    expect(parseMarkers(text)).toEqual([{ kind: 'built', run: 'b' }])
  })

  it('keeps a lone -- or ! in a quoted value', () => {
    expect(parseMarkers('<!-- hydraloop:claim run=a note="x -- y ! z" -->')).toEqual([
      { kind: 'claim', run: 'a' },
    ])
  })
})
