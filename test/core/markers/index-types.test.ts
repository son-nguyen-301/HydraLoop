// Acceptance tests for HL-210 item 10: the types of the markers module, from
// .hydraloop/specs/HL-210/spec.md and design.md ("The interface").
//
// Most checks here are at type level. `npm run typecheck` checks them
// (tsconfig.test.json covers test/, D-006), and a wrong type fails it. Each
// `@ts-expect-error` line must hold a type error, or the typecheck fails too.
// vitest runs the runtime part.
import { describe, expect, expectTypeOf, it } from 'vitest'
import {
  encodeMarkerValue,
  parseMarkers,
  splitMarkerFields,
  writeMarker,
} from '../../../src/core/markers/index.js'
import type { MarkerInput, ParseMarkersOptions } from '../../../src/core/markers/index.js'
import type { Marker, MarkerKind, ParsedMarker } from '../../../src/core/markers/kinds.js'

const RUN = '20261130-0412-a3f9'
const AT = '2026-11-30T04:12:00Z'

describe('item 10: the types', () => {
  it("writeMarker('review', ...) without round does not compile, and throws", () => {
    // @ts-expect-error round is required on review.
    expect(() => writeMarker('review', { run: RUN, at: AT })).toThrow(
      new TypeError('review marker needs round'),
    )
    // @ts-expect-error stage is optional, round is still required.
    expect(() => writeMarker('review', { run: RUN, at: AT, stage: 'spec' })).toThrow(TypeError)
    expect(writeMarker('review', { run: RUN, at: AT, round: 1 })).toBe(
      `<!-- hydraloop:review run=${RUN} at=${AT} round=1 -->`,
    )
  })

  it("writeMarker checks each kind's fields at compile time", () => {
    // @ts-expect-error at is required on every kind.
    expect(() => writeMarker('claim', { run: RUN })).toThrow(TypeError)
    // @ts-expect-error claim has no round.
    expect(() => writeMarker('claim', { run: RUN, at: AT, round: 1 })).toThrow(TypeError)
    // @ts-expect-error round is a number, not text.
    expect(() => writeMarker('review', { run: RUN, at: AT, round: '1' })).toThrow(TypeError)
    // @ts-expect-error stage is one of design, spec, plan, tests.
    expect(() => writeMarker('review', { run: RUN, at: AT, round: 1, stage: 'code' })).toThrow(
      TypeError,
    )
    // @ts-expect-error who is owner or approver.
    expect(() => writeMarker('needs-ask', { run: RUN, at: AT, who: 'Owner' })).toThrow(TypeError)
    // @ts-expect-error parked needs approver.
    expect(() => writeMarker('parked', { run: RUN, at: AT })).toThrow(TypeError)
    // @ts-expect-error stop is not a marker kind.
    expect(() => writeMarker('stop', { run: RUN, at: AT })).toThrow(TypeError)
    // @ts-expect-error legacy is not a field writeMarker takes.
    expect(() => writeMarker('claim', { run: RUN, at: AT, legacy: true })).toThrow(TypeError)
    expect(writeMarker('landed', { run: RUN, at: AT, pr: 2, decisions: ['D-001'] })).toBe(
      `<!-- hydraloop:landed run=${RUN} at=${AT} pr=2 decisions=D-001 -->`,
    )
  })

  it('MarkerInput<K> is Marker<K> without kind', () => {
    expectTypeOf<MarkerInput<'claim'>>().toEqualTypeOf<{
      readonly run: string
      readonly at: string
    }>()
    expectTypeOf<keyof MarkerInput<'claim'>>().toEqualTypeOf<'run' | 'at'>()
    expectTypeOf<'round' extends keyof MarkerInput<'claim'> ? true : false>().toEqualTypeOf<false>()
    expectTypeOf<'kind' extends keyof MarkerInput<'review'> ? true : false>().toEqualTypeOf<false>()
    expectTypeOf<MarkerInput<'review'>>().toEqualTypeOf<{
      readonly run: string
      readonly at: string
      readonly round: number
      readonly stage?: 'design' | 'spec' | 'plan' | 'tests'
    }>()
    expectTypeOf<MarkerInput<'landed'>>().toEqualTypeOf<{
      readonly run: string
      readonly at: string
      readonly pr: number
      readonly decisions?: readonly string[]
    }>()
    expectTypeOf<MarkerInput<'needs-ask'>>().toEqualTypeOf<{
      readonly run: string
      readonly at: string
      readonly who: 'owner' | 'approver'
      readonly for?: 'question' | 'merge'
    }>()
    expectTypeOf<MarkerInput<'parked'>>().toEqualTypeOf<{
      readonly run: string
      readonly at: string
      readonly approver: string
    }>()
    expectTypeOf<MarkerInput<'fixed'>>().toEqualTypeOf<{
      readonly run: string
      readonly at: string
      readonly round: number
    }>()
    expectTypeOf<MarkerInput>().toEqualTypeOf<MarkerInput<MarkerKind>>()
    expectTypeOf<MarkerInput<'review' | 'claim'>>().toEqualTypeOf<
      MarkerInput<'review'> | MarkerInput<'claim'>
    >()
    expect(true).toBe(true)
  })

  it('a Marker<K> is taken by writeMarker(m.kind, m)', () => {
    const marker: Marker<'review'> = { kind: 'review', run: RUN, at: AT, round: 2, stage: 'plan' }
    expect(writeMarker(marker.kind, marker)).toBe(
      `<!-- hydraloop:review run=${RUN} at=${AT} round=2 stage=plan -->`,
    )
  })

  it('parseMarkers returns ParsedMarker[]', () => {
    expectTypeOf(parseMarkers).returns.toEqualTypeOf<ParsedMarker[]>()
    expectTypeOf(parseMarkers).parameter(0).toEqualTypeOf<string>()
    expectTypeOf(parseMarkers).parameter(1).toEqualTypeOf<ParseMarkersOptions | undefined>()
    const markers = parseMarkers(`<!-- hydraloop:review run=${RUN} round=3 -->`)
    expectTypeOf(markers).toEqualTypeOf<ParsedMarker[]>()
    const [marker] = markers
    if (marker?.kind === 'review') {
      expectTypeOf(marker.round).toEqualTypeOf<number | undefined>()
      expectTypeOf(marker.at).toEqualTypeOf<string | undefined>()
      expectTypeOf(marker.run).toEqualTypeOf<string>()
    }
    expect(marker?.kind).toBe('review')
  })

  it('ParseMarkersOptions has an optional debug hook', () => {
    expectTypeOf<ParseMarkersOptions>().toEqualTypeOf<{ debug?: (line: string) => void }>()
    const options: ParseMarkersOptions = {}
    expect(parseMarkers('', options)).toEqual([])
  })

  it("encodeMarkerValue, splitMarkerFields and writeMarker have the design's types", () => {
    expectTypeOf(encodeMarkerValue).toEqualTypeOf<(value: string) => string>()
    expectTypeOf(splitMarkerFields).toEqualTypeOf<
      (text: string) => ReadonlyMap<string, string> | null
    >()
    expectTypeOf(writeMarker<'claim'>)
      .parameter(1)
      .toEqualTypeOf<MarkerInput<'claim'>>()
    expectTypeOf(writeMarker<'claim'>).returns.toEqualTypeOf<string>()
    // @ts-expect-error encodeMarkerValue takes text only.
    expect(() => encodeMarkerValue(1)).toThrow(new TypeError('marker value must be text'))
  })
})
