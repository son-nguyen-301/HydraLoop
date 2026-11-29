// Acceptance tests for HL-209 item 8: the marker types. The cases come from
// .hydraloop/specs/HL-209/spec.md and design.md ("The types").
//
// Most checks here are at type level. `npm run typecheck` checks them
// (tsconfig.test.json covers test/, D-006), and a wrong type fails it. Each
// `@ts-expect-error` line must hold a type error, or the typecheck fails too.
// vitest runs the runtime part: the test-side tables against MARKER_TABLE.
import { describe, expect, expectTypeOf, it } from 'vitest'
import {
  MARKER_KINDS,
  MARKER_TABLE,
  isMarkerKind,
  markerFields,
} from '../../../src/core/markers/kinds.js'
import type {
  Marker,
  MarkerField,
  MarkerFieldType,
  MarkerFieldValues,
  MarkerKind,
  MarkerKindInfo,
  ParsedMarker,
} from '../../../src/core/markers/kinds.js'
import type * as Core from '../../../src/core/index.js'

/** The 14 kinds of the issue, in the design's fixed order. Written out, not read from the code. */
const KINDS = [
  'claim',
  'investigated',
  'design-approved',
  'spec-approved',
  'plan-approved',
  'tests-approved',
  'built',
  'proved',
  'review',
  'fixed',
  'needs-ask',
  'parked',
  'landed',
  'verify-failed',
] as const

/** For each own field of T: "optional" when T may leave it out, else "required". */
type FieldRules<T> = {
  [F in keyof T]-?: Record<never, never> extends Pick<T, F> ? 'optional' : 'required'
}

/**
 * The own fields of each kind and their write rule, from the issue and design.md.
 * The compiler ties it to MarkerFieldValues: a missing or extra kind, a missing
 * field, an extra field or a wrong rule fails `npm run typecheck`.
 */
const EXPECTED: { [K in MarkerKind]: FieldRules<MarkerFieldValues[K]> } = {
  claim: {},
  investigated: {},
  'design-approved': {},
  'spec-approved': {},
  'plan-approved': {},
  'tests-approved': {},
  built: {},
  proved: {},
  review: { round: 'required', stage: 'optional' },
  fixed: { round: 'required' },
  'needs-ask': { who: 'required', for: 'optional' },
  parked: { approver: 'required' },
  landed: { pr: 'required', decisions: 'optional' },
  'verify-failed': {},
}

type Who = MarkerFieldValues['needs-ask']['who']
type For = NonNullable<MarkerFieldValues['needs-ask']['for']>
type Stage = NonNullable<MarkerFieldValues['review']['stage']>

/** The choice values, tied to the types both ways (each value fits, and every member is listed). */
const WHO = ['owner', 'approver'] as const satisfies readonly Who[]
const FOR = ['question', 'merge'] as const satisfies readonly For[]
const STAGE = ['design', 'spec', 'plan', 'tests'] as const satisfies readonly Stage[]

const RUN = '20261130-0412-a3f9'
const AT = '2026-11-30T04:12:00Z'

/** The values of the choice field `name` of `kind` in MARKER_TABLE. */
function valuesOf(kind: MarkerKind, name: string): readonly string[] | undefined {
  return MARKER_TABLE[kind].fields.find((field) => field.name === name)?.values
}

describe('item 8: the types', () => {
  it('MarkerKind is the 14 kinds, and keyof MarkerFieldValues is MarkerKind', () => {
    expectTypeOf<MarkerKind>().toEqualTypeOf<(typeof KINDS)[number]>()
    expectTypeOf<
      | 'claim'
      | 'investigated'
      | 'design-approved'
      | 'spec-approved'
      | 'plan-approved'
      | 'tests-approved'
      | 'built'
      | 'proved'
      | 'review'
      | 'fixed'
      | 'needs-ask'
      | 'parked'
      | 'landed'
      | 'verify-failed'
    >().toEqualTypeOf<MarkerKind>()
    expectTypeOf<keyof MarkerFieldValues>().toEqualTypeOf<MarkerKind>()
    expectTypeOf<(typeof MARKER_KINDS)[number]>().toEqualTypeOf<MarkerKind>()
    expect([...MARKER_KINDS]).toEqual([...KINDS])
  })

  it("the exports have the design's types", () => {
    expectTypeOf<MarkerFieldType>().toEqualTypeOf<
      'run' | 'time' | 'count' | 'choice' | 'login' | 'decisions'
    >()
    expectTypeOf(MARKER_TABLE).toEqualTypeOf<Readonly<Record<MarkerKind, MarkerKindInfo>>>()
    expectTypeOf(markerFields).parameter(0).toEqualTypeOf<MarkerKind>()
    expectTypeOf(markerFields).returns.toEqualTypeOf<readonly MarkerField[]>()
    expectTypeOf(isMarkerKind).parameter(0).toEqualTypeOf<unknown>()
    expectTypeOf(isMarkerKind).guards.toEqualTypeOf<MarkerKind>()
    expectTypeOf<MarkerKindInfo['kind']>().toEqualTypeOf<MarkerKind>()
    expectTypeOf<MarkerField['type']>().toEqualTypeOf<MarkerFieldType>()
    // @ts-expect-error stop is not a marker kind.
    const stopFields = (): unknown => markerFields('stop')
    expect(typeof stopFields).toBe('function')
    const value: unknown = 'review'
    if (isMarkerKind(value)) {
      expectTypeOf(value).toEqualTypeOf<MarkerKind>()
    }
    expect(isMarkerKind(value)).toBe(true)
  })

  it("the own field values have the design's types", () => {
    expectTypeOf<MarkerFieldValues['review']['round']>().toEqualTypeOf<number>()
    expectTypeOf<Stage>().toEqualTypeOf<'design' | 'spec' | 'plan' | 'tests'>()
    expectTypeOf<MarkerFieldValues['fixed']['round']>().toEqualTypeOf<number>()
    expectTypeOf<Who>().toEqualTypeOf<'owner' | 'approver'>()
    expectTypeOf<For>().toEqualTypeOf<'question' | 'merge'>()
    expectTypeOf<MarkerFieldValues['parked']['approver']>().toEqualTypeOf<string>()
    expectTypeOf<MarkerFieldValues['landed']['pr']>().toEqualTypeOf<number>()
    expectTypeOf<NonNullable<MarkerFieldValues['landed']['decisions']>>().toEqualTypeOf<
      readonly string[]
    >()
    expectTypeOf<keyof MarkerFieldValues['claim']>().toEqualTypeOf<never>()
    expectTypeOf<keyof MarkerFieldValues['verify-failed']>().toEqualTypeOf<never>()
  })

  it('the choice consts list every member of their type', () => {
    expectTypeOf<(typeof WHO)[number]>().toEqualTypeOf<Who>()
    expectTypeOf<(typeof FOR)[number]>().toEqualTypeOf<For>()
    expectTypeOf<(typeof STAGE)[number]>().toEqualTypeOf<Stage>()
  })

  it('the choice consts match the values in MARKER_TABLE', () => {
    expect(valuesOf('needs-ask', 'who')).toEqual([...WHO])
    expect(valuesOf('needs-ask', 'for')).toEqual([...FOR])
    expect(valuesOf('review', 'stage')).toEqual([...STAGE])
  })

  it('EXPECTED matches MARKER_TABLE: the same own fields and the same required split', () => {
    expect(Object.keys(EXPECTED)).toEqual([...KINDS])
    for (const kind of KINDS) {
      const rules: Record<string, string> = EXPECTED[kind]
      const fromTable = Object.fromEntries(
        MARKER_TABLE[kind].fields.map((field) => [
          field.name,
          field.required ? 'required' : 'optional',
        ]),
      )
      expect(fromTable, kind).toStrictEqual({ ...rules })
      expect(MARKER_TABLE[kind].fields.map((field) => field.name).sort(), kind).toEqual(
        Object.keys(rules).sort(),
      )
    }
  })

  it('Marker<K> needs every required field, and ParsedMarker<K> needs only kind and run', () => {
    const review: Marker<'review'> = { kind: 'review', run: RUN, at: AT, round: 1 }
    const shapeReview: Marker<'review'> = {
      kind: 'review',
      run: RUN,
      at: AT,
      round: 2,
      stage: 'spec',
    }
    const ask: Marker<'needs-ask'> = {
      kind: 'needs-ask',
      run: RUN,
      at: AT,
      who: 'owner',
      for: 'merge',
    }
    const parked: Marker<'parked'> = { kind: 'parked', run: RUN, at: AT, approver: 'son' }
    const landed: Marker<'landed'> = {
      kind: 'landed',
      run: RUN,
      at: AT,
      pr: 403,
      decisions: ['D-018'],
    }
    const claim: Marker<'claim'> = { kind: 'claim', run: RUN, at: AT }

    // @ts-expect-error round is required on write.
    const noRound: Marker<'review'> = { kind: 'review', run: RUN, at: AT }
    // @ts-expect-error at is required on write.
    const noAt: Marker<'claim'> = { kind: 'claim', run: RUN }
    // @ts-expect-error run is required on write.
    const noRun: Marker<'claim'> = { kind: 'claim', at: AT }
    // @ts-expect-error who is required on write.
    const noWho: Marker<'needs-ask'> = { kind: 'needs-ask', run: RUN, at: AT }
    // @ts-expect-error approver is required on write.
    const noApprover: Marker<'parked'> = { kind: 'parked', run: RUN, at: AT }
    // @ts-expect-error pr is required on write.
    const noPr: Marker<'landed'> = { kind: 'landed', run: RUN, at: AT }

    const readRound: ParsedMarker<'review'> = { kind: 'review', run: RUN, at: AT }
    const readAt: ParsedMarker<'claim'> = { kind: 'claim', run: RUN }
    const readWho: ParsedMarker<'needs-ask'> = { kind: 'needs-ask', run: RUN, at: AT }
    const readApprover: ParsedMarker<'parked'> = { kind: 'parked', run: RUN, at: AT }
    const readPr: ParsedMarker<'landed'> = { kind: 'landed', run: RUN }
    // @ts-expect-error run is required on read.
    const readNoRun: ParsedMarker<'claim'> = { kind: 'claim', at: AT }

    const all = [
      review,
      shapeReview,
      ask,
      parked,
      landed,
      claim,
      noRound,
      noAt,
      noRun,
      noWho,
      noApprover,
      noPr,
    ]
    const read = [readRound, readAt, readWho, readApprover, readPr, readNoRun]
    expect(all).toHaveLength(12)
    expect(read).toHaveLength(6)
  })

  it('a field value of the wrong type does not compile', () => {
    // @ts-expect-error round is a number.
    const badRound: Marker<'review'> = { kind: 'review', run: RUN, at: AT, round: '1' }
    // @ts-expect-error ui is not a stage.
    const badStage: Marker<'review'> = { kind: 'review', run: RUN, at: AT, round: 1, stage: 'ui' }
    // @ts-expect-error who is owner or approver.
    const badWho: Marker<'needs-ask'> = { kind: 'needs-ask', run: RUN, at: AT, who: 'son' }
    // @ts-expect-error for is question or merge.
    const badFor: ParsedMarker<'needs-ask'> = { kind: 'needs-ask', run: RUN, for: 'land' }
    expect([badRound, badStage, badWho, badFor]).toHaveLength(4)
  })

  it('Marker<"claim"> has no round, and a field of another kind does not compile', () => {
    expectTypeOf<Marker<'claim'>>().not.toHaveProperty('round')
    expectTypeOf<ParsedMarker<'claim'>>().not.toHaveProperty('round')
    expectTypeOf<Marker<'claim'>>().not.toHaveProperty('legacy')
    expectTypeOf<Marker<'review'>>().toHaveProperty('round')
    // @ts-expect-error a claim has no round.
    const claimRound: Marker<'claim'> = { kind: 'claim', run: RUN, at: AT, round: 1 }
    // @ts-expect-error a fixed marker has no stage.
    const fixedStage: Marker<'fixed'> = { kind: 'fixed', run: RUN, at: AT, round: 1, stage: 'spec' }
    // @ts-expect-error a parked marker has no who.
    const parkedWho: ParsedMarker<'parked'> = { kind: 'parked', run: RUN, who: 'owner' }
    // @ts-expect-error the kind must match K.
    const wrongKind: Marker<'claim'> = { kind: 'built', run: RUN, at: AT }
    expect([claimRound, fixedStage, parkedWho, wrongKind]).toHaveLength(4)
  })

  it('ParsedMarker accepts legacy: true, and Marker does not', () => {
    const old: ParsedMarker<'claim'> = { kind: 'claim', run: RUN, legacy: true }
    expectTypeOf<ParsedMarker<'claim'>['legacy']>().toEqualTypeOf<true | undefined>()
    // @ts-expect-error legacy is only ever true.
    const notOld: ParsedMarker<'claim'> = { kind: 'claim', run: RUN, legacy: false }
    // @ts-expect-error the core never writes legacy.
    const written: Marker<'claim'> = { kind: 'claim', run: RUN, at: AT, legacy: true }
    expect([old, notOld, written]).toHaveLength(3)
  })

  it('ParsedMarker makes every field but kind and run optional', () => {
    expectTypeOf<ParsedMarker<'landed'>['kind']>().toEqualTypeOf<'landed'>()
    expectTypeOf<ParsedMarker<'landed'>['run']>().toEqualTypeOf<string>()
    expectTypeOf<ParsedMarker<'landed'>['at']>().toEqualTypeOf<string | undefined>()
    expectTypeOf<ParsedMarker<'landed'>['pr']>().toEqualTypeOf<number | undefined>()
    expectTypeOf<ParsedMarker<'review'>['round']>().toEqualTypeOf<number | undefined>()
    expectTypeOf<Marker<'landed'>['pr']>().toEqualTypeOf<number>()
    expectTypeOf<Marker<'landed'>['at']>().toEqualTypeOf<string>()
  })

  it('Marker and ParsedMarker with no argument are unions keyed by kind', () => {
    expectTypeOf<Marker['kind']>().toEqualTypeOf<MarkerKind>()
    expectTypeOf<ParsedMarker['kind']>().toEqualTypeOf<MarkerKind>()
    expectTypeOf<Extract<Marker, { kind: 'review' }>>().toEqualTypeOf<Marker<'review'>>()
    expectTypeOf<Extract<ParsedMarker, { kind: 'landed' }>>().toEqualTypeOf<
      ParsedMarker<'landed'>
    >()

    const roundOf = (marker: Marker): number | undefined =>
      marker.kind === 'review' ? marker.round : undefined
    const prOf = (marker: ParsedMarker): number | undefined =>
      marker.kind === 'landed' ? marker.pr : undefined
    // @ts-expect-error a marker of any kind may have no round.
    const anyRound = (marker: Marker): number => marker.round // eslint-disable-line @typescript-eslint/no-unsafe-return -- does not compile on purpose.
    // @ts-expect-error a claim has no round.
    const claimRound = (marker: Marker<'claim'>): unknown => marker.round

    expect(roundOf({ kind: 'review', run: RUN, at: AT, round: 3 })).toBe(3)
    expect(roundOf({ kind: 'claim', run: RUN, at: AT })).toBeUndefined()
    expect(prOf({ kind: 'landed', run: RUN, pr: 7 })).toBe(7)
    expect(prOf({ kind: 'built', run: RUN })).toBeUndefined()
    expect([anyRound, claimRound]).toHaveLength(2)
  })

  it('a marker is read only', () => {
    const marker: Marker<'review'> = { kind: 'review', run: RUN, at: AT, round: 1 }
    const read: ParsedMarker<'review'> = { kind: 'review', run: RUN }
    const change = (): void => {
      // @ts-expect-error round is read only.
      marker.round = 2
      // @ts-expect-error run is read only.
      read.run = 'x'
    }
    expect(typeof change).toBe('function')
  })

  it('src/core/index.ts exports the types', () => {
    expectTypeOf<Core.MarkerKind>().toEqualTypeOf<MarkerKind>()
    expectTypeOf<Core.MarkerField>().toEqualTypeOf<MarkerField>()
    expectTypeOf<Core.MarkerFieldType>().toEqualTypeOf<MarkerFieldType>()
    expectTypeOf<Core.MarkerKindInfo>().toEqualTypeOf<MarkerKindInfo>()
    expectTypeOf<Core.MarkerFieldValues>().toEqualTypeOf<MarkerFieldValues>()
    expectTypeOf<Core.Marker<'landed'>>().toEqualTypeOf<Marker<'landed'>>()
    expectTypeOf<Core.ParsedMarker<'landed'>>().toEqualTypeOf<ParsedMarker<'landed'>>()
  })
})
