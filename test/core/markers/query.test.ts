// Acceptance tests for HL-212 items 1 to 6: latestMarker and lastApprovedStage find the newest
// marker of a kind in a comment list, counting only trusted authors. The cases come from
// .hydraloop/specs/HL-212/spec.md and design.md. Items 7 and 8 are command proofs.
//
// Every comment is built here, with marker text from writeMarker and literal old hk-loop: and
// runner: text. No GitHub call.
import { describe, expect, it } from 'vitest'
import * as core from '../../../src/core/index.js'
import { isMarkerKind } from '../../../src/core/markers/kinds.js'
import { isMarkerTime, parseMarkers, writeMarker } from '../../../src/core/markers/index.js'
import * as query from '../../../src/core/markers/query.js'
import {
  APPROVED_STAGES,
  lastApprovedStage,
  latestMarker,
  type MarkerComment,
} from '../../../src/core/markers/query.js'

const BOT = 'hydraloop[bot]'
const OWNER = 'son-nguyen-301'
const STRANGER = 'mallory'
const TRUST = { trustedAuthors: [BOT, OWNER] }

const RUN_A = '20261130-0412-a3f9'
const RUN_B = '20261130-0905-3af3'
const RUN_C = '20261130-1200-c0de'

const T0 = '2026-11-30T08:00:00Z'
const T1 = '2026-11-30T09:05:00Z'
const T1_ZERO = '2026-11-30T09:05:00.000Z'
const T1_MS = '2026-11-30T09:05:00.500Z'
const T2 = '2026-11-30T10:00:00Z'
const T3 = '2026-12-01T00:00:00Z'
/** A time after every other one here: a bad comment with it would win if it counted. */
const LATER = '2027-06-01T00:00:00Z'

/** One comment as the queries read it. */
function comment(createdAt: string, body: string, author: string = OWNER): MarkerComment {
  return { author, created_at: createdAt, body }
}

/** A claim marker: with at from writeMarker, or with no at as literal text. */
function claim(run: string, at?: string): string {
  return at === undefined
    ? `<!-- hydraloop:claim run=${run} -->`
    : writeMarker('claim', { run, at })
}

/** An approval marker of a kind with no own fields, with at. */
function stage(kind: (typeof APPROVED_STAGES)[number], run: string = RUN_A): string {
  return writeMarker(kind, { run, at: T0 })
}

/** latestMarker and lastApprovedStage with loose types, so a test can pass any input. */
const latestLoose = latestMarker as unknown as (
  comments: unknown,
  kind: unknown,
  options: unknown,
) => unknown
const stageLoose = lastApprovedStage as unknown as (comments: unknown, options: unknown) => unknown
const isTimeLoose = isMarkerTime as unknown as (value: unknown) => boolean

/** Every order of a list. */
function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) {
    return [[...items]]
  }
  return items.flatMap((item, index) =>
    permutations([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [
      item,
      ...rest,
    ]),
  )
}

/** An object whose named key has a getter that throws. */
function throwingGetter(key: string, base: Record<string, unknown>): unknown {
  const value = { ...base }
  Object.defineProperty(value, key, {
    enumerable: true,
    get(): never {
      throw new Error('boom')
    },
  })
  return value
}

/** A copy of logins with one more entry, at the given index, whose getter throws. */
function throwingEntryList(logins: readonly string[], index: number): unknown[] {
  const list: unknown[] = [...logins.slice(0, index), 'placeholder', ...logins.slice(index)]
  Object.defineProperty(list, index, {
    enumerable: true,
    get(): never {
      throw new Error('boom')
    },
  })
  return list
}

/** True for an array index key, such as '0'. */
function isIndex(key: string | symbol): boolean {
  return typeof key === 'string' && /^(0|[1-9][0-9]*)$/.test(key)
}

/** An array proxy of logins that throws when a read hits a key that `throwsOn` picks. */
function throwingListProxy(
  logins: readonly string[],
  throwsOn: (key: string | symbol) => boolean,
): unknown[] {
  return new Proxy([...logins], {
    get(target, key, receiver): unknown {
      if (throwsOn(key)) {
        throw new Error('boom')
      }
      return Reflect.get(target, key, receiver)
    },
    getOwnPropertyDescriptor(target, key): PropertyDescriptor | undefined {
      if (throwsOn(key)) {
        throw new Error('boom')
      }
      return Reflect.getOwnPropertyDescriptor(target, key)
    },
  })
}

/** A proxy that throws on every trap. */
function throwingProxy<T extends object>(target: T): T {
  const boom = (): never => {
    throw new Error('boom')
  }
  return new Proxy(target, {
    get: boom,
    has: boom,
    ownKeys: boom,
    getOwnPropertyDescriptor: boom,
    getPrototypeOf: boom,
  })
}

describe('item 1: latest wins', () => {
  it('the newest comment by created_at wins, in any list order', () => {
    const a = comment(T0, claim(RUN_A, T0))
    const b = comment(T2, claim(RUN_B, T2))
    const c = comment(T3, claim(RUN_C, T3))
    const orders = permutations([a, b, c])
    expect(orders).toHaveLength(6)
    for (const order of orders) {
      const found = latestMarker(order, 'claim', TRUST)
      expect(found?.marker.run).toBe(RUN_C)
      expect(found?.comment).toBe(c)
    }
  })

  it('a time with milliseconds is newer than the same second without them, in both list orders', () => {
    // As text, 09:05:00Z sorts after 09:05:00.500Z. As a time it is 500 ms older.
    const plain = comment(T1, claim(RUN_A))
    const withMs = comment(T1_MS, claim(RUN_B))
    expect(latestMarker([plain, withMs], 'claim', TRUST)?.comment).toBe(withMs)
    expect(latestMarker([withMs, plain], 'claim', TRUST)?.comment).toBe(withMs)
  })

  it('a time one millisecond older loses, with and without milliseconds', () => {
    const older = comment('2026-11-30T09:04:59.999Z', claim(RUN_A))
    const newer = comment(T1, claim(RUN_B))
    expect(latestMarker([newer, older], 'claim', TRUST)?.comment).toBe(newer)
    expect(latestMarker([older, newer], 'claim', TRUST)?.comment).toBe(newer)
  })

  it('a tie goes to the later comment in the list', () => {
    const first = comment(T1, claim(RUN_A))
    const second = comment(T1, claim(RUN_B))
    expect(latestMarker([first, second], 'claim', TRUST)?.comment).toBe(second)
    expect(latestMarker([second, first], 'claim', TRUST)?.comment).toBe(first)
  })

  it('09:05:00Z and 09:05:00.000Z are the same time: the later in the list wins', () => {
    const plain = comment(T1, claim(RUN_A))
    const zero = comment(T1_ZERO, claim(RUN_B))
    expect(latestMarker([plain, zero], 'claim', TRUST)?.comment).toBe(zero)
    expect(latestMarker([zero, plain], 'claim', TRUST)?.comment).toBe(plain)
  })

  it('a tie of three goes to the last of them in the list, even with an older one after it', () => {
    const one = comment(T2, claim(RUN_A))
    const two = comment(T2, claim(RUN_B))
    const three = comment(T2, claim(RUN_C))
    const old = comment(T0, claim(RUN_A))
    expect(latestMarker([one, two, three, old], 'claim', TRUST)?.comment).toBe(three)
  })

  it('in one comment, the last marker of the kind in text order wins', () => {
    const body = [
      'Claimed.',
      claim(RUN_A, T2),
      writeMarker('built', { run: RUN_A, at: T2 }),
      claim(RUN_B, T0),
      writeMarker('proved', { run: RUN_A, at: T2 }),
      'Done.',
    ].join('\n')
    const found = latestMarker([comment(T1, body)], 'claim', TRUST)
    expect(found?.marker.run).toBe(RUN_B)
    expect(found?.marker.at).toBe(T0)
  })

  it("the marker's own at does not order: the comment time does", () => {
    const newComment = comment(T3, claim(RUN_A, '2026-11-01T00:00:00Z'))
    const oldComment = comment(T1, claim(RUN_B, '2026-12-31T00:00:00Z'))
    expect(latestMarker([newComment, oldComment], 'claim', TRUST)?.comment).toBe(newComment)
    expect(latestMarker([oldComment, newComment], 'claim', TRUST)?.comment).toBe(newComment)
  })

  it('only the asked kind counts: newer markers of other kinds are passed over', () => {
    const claimed = comment(T0, claim(RUN_A, T0))
    const built = comment(T2, writeMarker('built', { run: RUN_B, at: T2 }))
    const review = comment(T3, writeMarker('review', { run: RUN_B, at: T3, round: 1 }))
    const found = latestMarker([claimed, built, review], 'claim', TRUST)
    expect(found?.comment).toBe(claimed)
    expect(found?.marker.kind).toBe('claim')
    expect(latestMarker([claimed, built, review], 'review', TRUST)?.comment).toBe(review)
    expect(latestMarker([claimed, built, review], 'landed', TRUST)).toBeNull()
  })

  it('comments with no marker, or an empty list, give null', () => {
    expect(latestMarker([], 'claim', TRUST)).toBeNull()
    expect(latestMarker([comment(T1, 'No marker here.')], 'claim', TRUST)).toBeNull()
    expect(latestMarker([comment(T1, '<!-- hydraloop:claim -->')], 'claim', TRUST)).toBeNull()
  })

  it('the result holds the marker and the same comment object, and is frozen', () => {
    const given = comment(T1, claim(RUN_A, T0))
    const found = latestMarker([given], 'claim', TRUST)
    expect(found).toEqual({
      marker: { kind: 'claim', run: RUN_A, at: T0 },
      comment: given,
      atFromComment: false,
    })
    expect(found?.comment).toBe(given)
    expect(Object.isFrozen(found)).toBe(true)
    expect(Object.isFrozen(found?.marker)).toBe(true)
  })

  it('a result with at filled from the comment is frozen too', () => {
    const given = comment(T1, claim(RUN_A))
    const found = latestMarker([given], 'claim', TRUST)
    expect(found?.comment).toBe(given)
    expect(found?.atFromComment).toBe(true)
    expect(Object.isFrozen(found)).toBe(true)
    expect(Object.isFrozen(found?.marker)).toBe(true)
  })

  it('the comment keeps its other keys and comes back with its own type', () => {
    const given = { ...comment(T1, claim(RUN_A, T1)), id: 7, user: { login: OWNER } }
    const found = latestMarker([given], 'claim', TRUST)
    expect(found?.comment).toBe(given)
    expect(found?.comment.id).toBe(7)
    expect(found?.comment.user.login).toBe(OWNER)
  })

  it('does not change, copy or freeze the given comments and list', () => {
    const given = comment(T1, claim(RUN_A))
    const list = [given]
    const before = { ...given }
    latestMarker(list, 'claim', TRUST)
    lastApprovedStage(list, TRUST)
    expect(given).toEqual(before)
    expect(Object.isFrozen(given)).toBe(false)
    expect(Object.isFrozen(list)).toBe(false)
    expect(list).toHaveLength(1)
  })

  it('reads a frozen list of frozen comments', () => {
    const given = Object.freeze(comment(T1, claim(RUN_A, T1)))
    const list = Object.freeze([Object.freeze(comment(T0, claim(RUN_B, T0))), given])
    const options = Object.freeze({ trustedAuthors: Object.freeze([BOT, OWNER]) })
    expect(latestMarker(list, 'claim', options)?.comment).toBe(given)
  })
})

describe('item 2: only trusted authors count', () => {
  it("an untrusted author's marker is ignored, even when it is the newest", () => {
    const trusted = comment(T0, claim(RUN_A, T0))
    const stranger = comment(LATER, claim(RUN_B, LATER), STRANGER)
    expect(latestMarker([trusted, stranger], 'claim', TRUST)?.comment).toBe(trusted)
    expect(latestMarker([stranger, trusted], 'claim', TRUST)?.comment).toBe(trusted)
  })

  it('an untrusted author loses a tie too, even later in the list', () => {
    const trusted = comment(T1, claim(RUN_A))
    const stranger = comment(T1, claim(RUN_B), STRANGER)
    expect(latestMarker([trusted, stranger], 'claim', TRUST)?.comment).toBe(trusted)
  })

  it('only untrusted authors give null', () => {
    const list = [comment(T1, claim(RUN_A), STRANGER), comment(T2, claim(RUN_B), 'someone-else')]
    expect(latestMarker(list, 'claim', TRUST)).toBeNull()
  })

  it('the bot and the owner both count; the newer of them wins', () => {
    const byBot = comment(T2, claim(RUN_A), BOT)
    const byOwner = comment(T1, claim(RUN_B), OWNER)
    expect(latestMarker([byBot, byOwner], 'claim', TRUST)?.comment).toBe(byBot)
    expect(latestMarker([byBot], 'claim', { trustedAuthors: [OWNER] })).toBeNull()
    expect(latestMarker([byOwner], 'claim', { trustedAuthors: [BOT] })).toBeNull()
  })

  it.each([
    ['Son-Nguyen-301', [OWNER]],
    ['SON-NGUYEN-301', [OWNER]],
    [OWNER, ['Son-Nguyen-301']],
    ['HydraLoop[Bot]', [BOT]],
    [BOT, ['HYDRALOOP[BOT]']],
  ])('login case does not matter: author %s, trusted %j', (author, trustedAuthors) => {
    const given = comment(T1, claim(RUN_A), author)
    expect(latestMarker([given], 'claim', { trustedAuthors })?.comment).toBe(given)
  })

  it('a login with [bot] works, and is not the same login as the one without it', () => {
    const byBot = comment(T1, claim(RUN_A), 'hydraloop[bot]')
    const byPlain = comment(T1, claim(RUN_B), 'hydraloop')
    expect(latestMarker([byBot], 'claim', { trustedAuthors: ['hydraloop[bot]'] })?.comment).toBe(
      byBot,
    )
    expect(latestMarker([byPlain], 'claim', { trustedAuthors: ['hydraloop[bot]'] })).toBeNull()
    expect(latestMarker([byBot], 'claim', { trustedAuthors: ['hydraloop'] })).toBeNull()
  })

  it('a login must match whole: no prefix or part match', () => {
    const list = [
      comment(T1, claim(RUN_A), 'son'),
      comment(T2, claim(RUN_B), `${OWNER}-x`),
      comment(T3, claim(RUN_C), `x${OWNER}`),
    ]
    expect(latestMarker(list, 'claim', { trustedAuthors: [OWNER] })).toBeNull()
  })

  it('an empty trustedAuthors trusts nobody', () => {
    const list = [comment(T1, claim(RUN_A), OWNER), comment(T2, claim(RUN_B), BOT)]
    expect(latestMarker(list, 'claim', { trustedAuthors: [] })).toBeNull()
    expect(lastApprovedStage([comment(T1, stage('plan-approved'))], { trustedAuthors: [] })).toBe(
      'none',
    )
  })

  it.each([
    ['blank strings', ['', ' ', '\t\n']],
    ['numbers and null', [42, 0, Number.NaN, null, undefined]],
    ['objects that look like the login', [{ toString: () => OWNER }, [OWNER], new String(OWNER)]],
    ['other values', [true, Symbol('x'), 10n, () => OWNER]],
  ])('trustedAuthors with only bad entries (%s) trusts nobody', (_name, entries) => {
    const list = [comment(T1, claim(RUN_A), OWNER), comment(T2, claim(RUN_B), '')]
    const options = { trustedAuthors: entries }
    expect(latestLoose(list, 'claim', options)).toBeNull()
    expect(stageLoose([comment(T1, stage('investigated'), OWNER)], options)).toBe('none')
  })

  it('bad entries next to a good login are ignored, and the good login still counts', () => {
    const given = comment(T1, claim(RUN_A), OWNER)
    const blank = comment(T2, claim(RUN_B), ' ')
    const options = { trustedAuthors: [42, '', ' ', null, { toString: () => OWNER }, OWNER] }
    expect((latestLoose([given, blank], 'claim', options) as { comment: unknown }).comment).toBe(
      given,
    )
  })

  it.each([
    ['missing', {}],
    ['undefined', { trustedAuthors: undefined }],
    ['null', { trustedAuthors: null }],
    ['a string', { trustedAuthors: OWNER }],
    ['a Set', { trustedAuthors: new Set([OWNER]) }],
    ['an array-like object', { trustedAuthors: { 0: OWNER, length: 1 } }],
    ['a number', { trustedAuthors: 42 }],
  ])('trustedAuthors that is not an array (%s) trusts nobody', (_name, options) => {
    const list = [comment(T1, claim(RUN_A), OWNER)]
    expect(latestLoose(list, 'claim', options)).toBeNull()
    expect(stageLoose([comment(T1, stage('spec-approved'), OWNER)], options)).toBe('none')
  })

  it.each([
    '__proto__',
    'toString',
    'constructor',
    'hasOwnProperty',
    'valueOf',
    '__defineGetter__',
  ])('an author named %s is not trusted by accident', (author) => {
    const trusted = comment(T0, claim(RUN_A), OWNER)
    const named = comment(LATER, claim(RUN_B), author)
    expect(latestMarker([trusted, named], 'claim', TRUST)?.comment).toBe(trusted)
    expect(latestMarker([named], 'claim', TRUST)).toBeNull()
    expect(lastApprovedStage([comment(T0, stage('tests-approved'), author)], TRUST)).toBe('none')
  })

  it('trusted entries __proto__, toString and constructor trust no other login', () => {
    const options = { trustedAuthors: ['__proto__', 'toString', 'constructor'] }
    const list = [
      comment(T1, claim(RUN_A), OWNER),
      comment(T2, claim(RUN_B), BOT),
      comment(T3, claim(RUN_C), 'hasOwnProperty'),
    ]
    expect(latestMarker(list, 'claim', options)).toBeNull()
    expect(lastApprovedStage([comment(T1, stage('design-approved'), OWNER)], options)).toBe('none')
  })

  it('a trusted entry named toString matches only that login, without case', () => {
    const options = { trustedAuthors: ['toString'] }
    const named = comment(T1, claim(RUN_A), 'TOSTRING')
    const other = comment(T2, claim(RUN_B), 'constructor')
    expect(latestMarker([named, other], 'claim', options)?.comment).toBe(named)
  })

  it.each([` ${OWNER} `, ` ${OWNER}`, `${OWNER} `, `${OWNER}\n`, `\t${OWNER}`])(
    'logins are not trimmed: author %j is not the trusted login',
    (author) => {
      const given = comment(T1, `${claim(RUN_A)}\n${stage('spec-approved')}`, author)
      expect(latestMarker([given], 'claim', TRUST)).toBeNull()
      expect(lastApprovedStage([given], TRUST)).toBe('none')
    },
  )

  it.each([` ${OWNER} `, ` ${OWNER}`, `${OWNER} `, `${OWNER}\n`, `\t${OWNER}`])(
    'logins are not trimmed: trusted entry %j does not trust the login',
    (entry) => {
      const given = comment(T1, `${claim(RUN_A)}\n${stage('spec-approved')}`, OWNER)
      const options = { trustedAuthors: [entry] }
      expect(latestMarker([given], 'claim', options)).toBeNull()
      expect(lastApprovedStage([given], options)).toBe('none')
    },
  )

  it('a login with spaces matches only itself, without case', () => {
    const spaced = comment(T1, claim(RUN_A), ` ${OWNER.toUpperCase()} `)
    const plain = comment(T2, claim(RUN_B), OWNER)
    const options = { trustedAuthors: [` ${OWNER} `] }
    expect(latestMarker([spaced, plain], 'claim', options)?.comment).toBe(spaced)
  })

  it.each([
    ['a throwing entry after the trusted login', throwingEntryList([OWNER, BOT], 2)],
    ['a throwing entry before the trusted login', throwingEntryList([BOT, OWNER], 0)],
    ['a throwing entry between trusted logins', throwingEntryList([OWNER, BOT], 1)],
    [
      'an array proxy that throws on length',
      throwingListProxy([OWNER, BOT], (key) => key === 'length'),
    ],
    ['an array proxy that throws on every index', throwingListProxy([OWNER, BOT], isIndex)],
    [
      'an array proxy that throws on the index after the trusted login',
      throwingListProxy([OWNER, BOT], (key) => key === '1'),
    ],
  ])('a trust list that throws when read (%s) trusts nobody', (_name, trustedAuthors) => {
    const list = [comment(T1, `${claim(RUN_A, T1)}\n${stage('plan-approved')}`, OWNER)]
    const options = { trustedAuthors }
    let found: unknown = 'not run'
    let answer: unknown = 'not run'
    expect(() => {
      found = latestLoose(list, 'claim', options)
      answer = stageLoose(list, options)
    }).not.toThrow()
    expect(found).toBeNull()
    expect(answer).toBe('none')
  })

  it('the trust list is not changed', () => {
    const trustedAuthors = [OWNER, 'HydraLoop[Bot]']
    latestMarker([comment(T1, claim(RUN_A))], 'claim', { trustedAuthors })
    expect(trustedAuthors).toEqual([OWNER, 'HydraLoop[Bot]'])
  })
})

describe('item 3: at is filled from created_at, and old markers count', () => {
  it('an old hk-loop:claim gets the comment time, keys in parseMarkers order, legacy: true', () => {
    const given = comment(T1, 'Claimed by a task runner run at 09:05 UTC.\n<!-- hk-loop:claim -->')
    const found = latestMarker([given], 'claim', TRUST)
    expect(found?.marker).toEqual({ kind: 'claim', run: 'legacy', at: T1, legacy: true })
    expect(Object.keys(found?.marker ?? {})).toEqual(['kind', 'run', 'at', 'legacy'])
    expect(found?.atFromComment).toBe(true)
    expect(found?.comment).toBe(given)
    expect(Object.isFrozen(found?.marker)).toBe(true)
  })

  it('an old runner:claim is filled the same way', () => {
    const found = latestMarker([comment(T2, '<!-- runner:claim -->')], 'claim', TRUST)
    expect(found?.marker).toEqual({ kind: 'claim', run: 'legacy', at: T2, legacy: true })
    expect(Object.keys(found?.marker ?? {})).toEqual(['kind', 'run', 'at', 'legacy'])
    expect(found?.atFromComment).toBe(true)
  })

  it('a hydraloop: marker with no at gets the comment time, with no legacy key', () => {
    const found = latestMarker([comment(T1, claim(RUN_A))], 'claim', TRUST)
    expect(found?.marker).toEqual({ kind: 'claim', run: RUN_A, at: T1 })
    expect(Object.keys(found?.marker ?? {})).toEqual(['kind', 'run', 'at'])
    expect(found?.marker).not.toHaveProperty('legacy')
    expect(found?.atFromComment).toBe(true)
  })

  it('the filled at is the created_at text as given, milliseconds too', () => {
    const found = latestMarker([comment(T1_MS, claim(RUN_A))], 'claim', TRUST)
    expect(found?.marker.at).toBe(T1_MS)
    const zero = latestMarker([comment(T1_ZERO, claim(RUN_A))], 'claim', TRUST)
    expect(zero?.marker.at).toBe(T1_ZERO)
  })

  it('a filled marker keeps its own fields after at, in MARKER_TABLE order', () => {
    const review = latestMarker(
      [comment(T1, `<!-- hydraloop:review stage=spec round=2 run=${RUN_A} -->`)],
      'review',
      TRUST,
    )
    expect(review?.marker).toEqual({ kind: 'review', run: RUN_A, at: T1, round: 2, stage: 'spec' })
    expect(Object.keys(review?.marker ?? {})).toEqual(['kind', 'run', 'at', 'round', 'stage'])

    const landed = latestMarker(
      [comment(T1, `<!-- hydraloop:landed decisions=D-001,D-002 pr=12 run=${RUN_A} -->`)],
      'landed',
      TRUST,
    )
    expect(Object.keys(landed?.marker ?? {})).toEqual(['kind', 'run', 'at', 'pr', 'decisions'])
    expect(landed?.marker.decisions).toEqual(['D-001', 'D-002'])
    expect(Object.isFrozen(landed?.marker.decisions)).toBe(true)
  })

  it('an old review with own fields: kind, run, at, own fields, then legacy', () => {
    const found = latestMarker(
      [comment(T1, `<!-- hk-loop:review round=2 run=${RUN_A} -->`)],
      'review',
      TRUST,
    )
    expect(found?.marker).toEqual({ kind: 'review', run: RUN_A, at: T1, round: 2, legacy: true })
    expect(Object.keys(found?.marker ?? {})).toEqual(['kind', 'run', 'at', 'round', 'legacy'])
    expect(found?.atFromComment).toBe(true)
  })

  it("a marker's own at is kept, with atFromComment: false, as parseMarkers gives it", () => {
    const body = writeMarker('review', { run: RUN_A, at: T0, round: 3, stage: 'plan' })
    const found = latestMarker([comment(T3, body)], 'review', TRUST)
    expect(found?.marker.at).toBe(T0)
    expect(found?.atFromComment).toBe(false)
    expect(found?.marker).toEqual(parseMarkers(body)[0])
    expect(Object.keys(found?.marker ?? {})).toEqual(Object.keys(parseMarkers(body)[0] ?? {}))
    expect(Object.isFrozen(found?.marker)).toBe(true)
  })

  it('an old marker with its own at keeps it, with legacy: true', () => {
    const found = latestMarker([comment(T3, `<!-- hk-loop:claim at=${T0} -->`)], 'claim', TRUST)
    expect(found?.marker).toEqual({ kind: 'claim', run: 'legacy', at: T0, legacy: true })
    expect(Object.keys(found?.marker ?? {})).toEqual(['kind', 'run', 'at', 'legacy'])
    expect(found?.atFromComment).toBe(false)
  })

  it('an at that breaks the time rule is dropped by parseMarkers, so the comment time fills it', () => {
    const found = latestMarker(
      [comment(T1, `<!-- hydraloop:claim run=${RUN_A} at=2026-02-30T00:00:00Z -->`)],
      'claim',
      TRUST,
    )
    expect(found?.marker).toEqual({ kind: 'claim', run: RUN_A, at: T1 })
    expect(found?.atFromComment).toBe(true)
  })

  it('an old claim newer than a new claim is the latest, with legacy: true', () => {
    const fresh = comment(T1, claim(RUN_A, T1), BOT)
    const old = comment(T2, '<!-- hk-loop:claim -->', OWNER)
    const found = latestMarker([fresh, old], 'claim', TRUST)
    expect(found?.comment).toBe(old)
    expect(found?.marker.legacy).toBe(true)
    expect(found?.marker.run).toBe('legacy')
  })

  it('a new claim newer than an old claim is the latest, with no legacy key', () => {
    const old = comment(T1, '<!-- hk-loop:claim -->')
    const fresh = comment(T2, claim(RUN_A, T2))
    const found = latestMarker([old, fresh], 'claim', TRUST)
    expect(found?.comment).toBe(fresh)
    expect(found?.marker).not.toHaveProperty('legacy')
  })

  it('old review and fixed markers count, from both old prefixes', () => {
    const list = [
      comment(T0, '<!-- hk-loop:fixed round=1 -->'),
      comment(T1, '<!-- runner:review round=2 -->'),
      comment(T2, '<!-- runner:fixed round=2 -->'),
    ]
    const review = latestMarker(list, 'review', TRUST)
    expect(review?.marker).toEqual({
      kind: 'review',
      run: 'legacy',
      at: T1,
      round: 2,
      legacy: true,
    })
    const fixed = latestMarker(list, 'fixed', TRUST)
    expect(fixed?.marker).toEqual({ kind: 'fixed', run: 'legacy', at: T2, round: 2, legacy: true })
  })

  it('an old marker from an untrusted author is ignored too', () => {
    const list = [comment(T1, claim(RUN_A, T1)), comment(T2, '<!-- hk-loop:claim -->', STRANGER)]
    expect(latestMarker(list, 'claim', TRUST)?.marker.run).toBe(RUN_A)
  })
})

describe('item 4: lastApprovedStage', () => {
  it.each(APPROVED_STAGES)('gives %s when it is the only approval', (kind) => {
    expect(lastApprovedStage([comment(T1, stage(kind))], TRUST)).toBe(kind)
  })

  it('gives the newest of the five, not the furthest', () => {
    const tests = comment(T1, stage('tests-approved'))
    const design = comment(T2, stage('design-approved'))
    expect(lastApprovedStage([tests, design], TRUST)).toBe('design-approved')
    expect(lastApprovedStage([design, tests], TRUST)).toBe('design-approved')
  })

  it('orders by the comment time in milliseconds, not as text', () => {
    const plan = comment(T1, stage('plan-approved'))
    const investigated = comment(T1_MS, stage('investigated'))
    expect(lastApprovedStage([investigated, plan], TRUST)).toBe('investigated')
  })

  it('a tie goes to the later comment in the list', () => {
    const spec = comment(T1, stage('spec-approved'))
    const plan = comment(T1, stage('plan-approved'))
    expect(lastApprovedStage([spec, plan], TRUST)).toBe('plan-approved')
    expect(lastApprovedStage([plan, spec], TRUST)).toBe('spec-approved')
  })

  it('in one comment, the last approval in text order wins', () => {
    const body = `${stage('tests-approved')}\n${stage('design-approved')}`
    expect(lastApprovedStage([comment(T1, body)], TRUST)).toBe('design-approved')
    const reversed = `${stage('design-approved')}\n${stage('tests-approved')}`
    expect(lastApprovedStage([comment(T1, reversed)], TRUST)).toBe('tests-approved')
  })

  it('an approval with no at counts, by its comment time', () => {
    const list = [
      comment(T1, stage('design-approved')),
      comment(T2, `<!-- hydraloop:spec-approved run=${RUN_A} -->`),
    ]
    expect(lastApprovedStage(list, TRUST)).toBe('spec-approved')
  })

  it('ignores newer markers of other kinds', () => {
    const list = [
      comment(T0, stage('spec-approved')),
      comment(T1, claim(RUN_A, T1)),
      comment(T2, writeMarker('built', { run: RUN_A, at: T2 })),
      comment(T2, writeMarker('proved', { run: RUN_A, at: T2 })),
      comment(T2, writeMarker('review', { run: RUN_A, at: T2, round: 1, stage: 'tests' })),
      comment(T2, writeMarker('fixed', { run: RUN_A, at: T2, round: 1 })),
      comment(T3, writeMarker('needs-ask', { run: RUN_A, at: T3, who: 'owner' })),
      comment(T3, writeMarker('parked', { run: RUN_A, at: T3, approver: OWNER })),
      comment(T3, writeMarker('landed', { run: RUN_A, at: T3, pr: 12 })),
      comment(T3, writeMarker('verify-failed', { run: RUN_A, at: T3 })),
    ]
    expect(lastApprovedStage(list, TRUST)).toBe('spec-approved')
  })

  it('ignores an untrusted author, even the newest', () => {
    const trusted = comment(T0, stage('investigated'))
    const stranger = comment(LATER, stage('tests-approved'), STRANGER)
    expect(lastApprovedStage([trusted, stranger], TRUST)).toBe('investigated')
    expect(lastApprovedStage([stranger], TRUST)).toBe('none')
  })

  it('old hk-loop: and runner: approval text is not a marker, so it gives none', () => {
    const list = [
      comment(T1, '<!-- hk-loop:investigated -->'),
      comment(T2, '<!-- runner:tests-approved -->'),
    ]
    expect(lastApprovedStage(list, TRUST)).toBe('none')
  })

  it('gives none when there is no approval', () => {
    expect(lastApprovedStage([], TRUST)).toBe('none')
    expect(lastApprovedStage([comment(T1, 'Plain text.')], TRUST)).toBe('none')
    expect(lastApprovedStage([comment(T1, claim(RUN_A, T1))], TRUST)).toBe('none')
    expect(
      lastApprovedStage(
        [comment(T1, writeMarker('review', { run: RUN_A, at: T1, round: 1, stage: 'design' }))],
        TRUST,
      ),
    ).toBe('none')
  })

  it('the answer is always one of APPROVED_STAGES or none', () => {
    const list = APPROVED_STAGES.map((kind, index) =>
      comment(`2026-11-30T0${index}:00:00Z`, stage(kind)),
    )
    for (const order of permutations(list.slice(0, 4))) {
      const answer = lastApprovedStage(order, TRUST)
      expect([...APPROVED_STAGES, 'none']).toContain(answer)
      expect(answer).toBe('plan-approved')
    }
  })
})

describe('item 5: bad input never throws', () => {
  const good = comment(T0, `${claim(RUN_A, T0)}\n${stage('design-approved')}`)
  /** A comment that would win if it counted: newer, trusted author, a newer claim and stage. */
  const winner = {
    author: OWNER,
    created_at: LATER,
    body: `${claim(RUN_B, LATER)}\n${stage('tests-approved', RUN_B)}`,
  }

  /** Checks a bad comment after a good one: it is skipped and the good one counts. */
  function expectSkipped(bad: unknown, options: unknown = TRUST): void {
    let found: unknown
    let answer: unknown
    expect(() => {
      found = latestLoose([good, bad], 'claim', options)
      answer = stageLoose([good, bad], options)
    }).not.toThrow()
    expect((found as { comment: unknown } | null)?.comment).toBe(good)
    expect(answer).toBe('design-approved')
    expect(() => {
      found = latestLoose([bad, good], 'claim', options)
    }).not.toThrow()
    expect((found as { comment: unknown } | null)?.comment).toBe(good)
  }

  it('the winner counts when it is good, so each skip below is real', () => {
    expect(latestMarker([good, winner], 'claim', TRUST)?.comment).toBe(winner)
    expect(lastApprovedStage([good, winner], TRUST)).toBe('tests-approved')
  })

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a number', 42],
    ['a string with a marker', `${OWNER} ${LATER} ${claim(RUN_B, LATER)}`],
    ['a boolean', true],
    ['a symbol', Symbol('comment')],
    ['a BigInt', 10n],
  ])('a comment that is not an object (%s) is skipped', (_name, bad) => {
    expectSkipped(bad)
  })

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['blank', '   '],
    ['tab and line feed', '\t\n'],
    ['a number', 42],
    ['null', null],
    ['a String object', new String(OWNER)],
    ['an object whose toString is the owner', { toString: () => OWNER }],
    ['an array of the owner', [OWNER]],
  ])('a comment whose author is %s is skipped', (_name, author) => {
    const bad: Record<string, unknown> = { created_at: winner.created_at, body: winner.body }
    if (author !== undefined) {
      bad.author = author
    }
    // Blank entries in the trust list are ignored, so they cannot let a blank author in.
    expectSkipped(bad, { trustedAuthors: [BOT, OWNER, '', '   ', '\t\n'] })
  })

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['not a real day', '2027-02-30T00:00:00Z'],
    ['hour 24', '2027-11-30T24:00:00Z'],
    ['second 60', '2027-11-30T04:12:60Z'],
    ['a space for T', '2027-11-30 04:12:00Z'],
    ['an offset', '2027-11-30T04:12:00+00:00'],
    ['no zone', '2027-11-30T04:12:00'],
    ['one digit of milliseconds', '2027-11-30T04:12:00.5Z'],
    ['no seconds', '2027-11-30T04:12Z'],
    ['lower case t and z', '2027-11-30t04:12:00z'],
    ['a leading space', ` ${LATER}`],
    ['a line feed after', `${LATER}\n`],
    ['a number', Date.parse(LATER)],
    ['a Date', new Date(LATER)],
    ['a String object', new String(LATER)],
    ['null', null],
  ])('a comment whose created_at is %s is skipped', (_name, createdAt) => {
    const bad: Record<string, unknown> = { author: OWNER, body: winner.body }
    if (createdAt !== undefined) {
      bad.created_at = createdAt
    }
    expectSkipped(bad)
  })

  it.each([
    ['missing', undefined],
    ['null', null],
    ['a number', 42],
    ['an array of the text', [winner.body]],
    ['a String object', new String(winner.body)],
    ['an object whose toString is the text', { toString: () => winner.body }],
  ])('a comment whose body is %s is skipped', (_name, body) => {
    const bad: Record<string, unknown> = { author: OWNER, created_at: LATER }
    if (body !== undefined) {
      bad.body = body
    }
    expectSkipped(bad)
  })

  it.each(['author', 'created_at', 'body'])(
    'a comment whose %s getter throws is skipped',
    (key) => {
      expectSkipped(throwingGetter(key, winner))
    },
  )

  it('a comment that is a proxy throwing on every read is skipped', () => {
    expectSkipped(throwingProxy({ ...winner }))
  })

  it('many bad comments around good ones: the newest good one still counts', () => {
    const newest = comment(T2, `${claim(RUN_C, T2)}\n${stage('plan-approved', RUN_C)}`, BOT)
    const list: unknown[] = [
      null,
      good,
      { ...winner, author: '' },
      throwingGetter('body', winner),
      newest,
      { ...winner, created_at: '2027-02-30T00:00:00Z' },
      42,
      { ...winner, body: null },
      comment(LATER, claim(RUN_B, LATER), STRANGER),
    ]
    expect((latestLoose(list, 'claim', TRUST) as { comment: unknown }).comment).toBe(newest)
    expect(stageLoose(list, TRUST)).toBe('plan-approved')
  })

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a number', 42],
    ['a string', claim(RUN_A, T1)],
    ['one comment, not in a list', comment(T1, claim(RUN_A, T1))],
    ['an array-like object', { 0: comment(T1, claim(RUN_A, T1)), length: 1 }],
    ['a Set of comments', new Set([comment(T1, claim(RUN_A, T1))])],
    ['a Map', new Map([[0, comment(T1, claim(RUN_A, T1))]])],
    ['an array proxy that throws', throwingProxy([comment(T1, claim(RUN_A, T1))])],
  ])('comments that is %s gives null and none', (_name, comments) => {
    expect(() => latestLoose(comments, 'claim', TRUST)).not.toThrow()
    expect(latestLoose(comments, 'claim', TRUST)).toBeNull()
    expect(() => stageLoose(comments, TRUST)).not.toThrow()
    expect(stageLoose(comments, TRUST)).toBe('none')
  })

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['empty', ''],
    ['upper case', 'Claim'],
    ['an unknown kind', 'stop'],
    ['an old prefix', 'hk-loop:claim'],
    ['__proto__', '__proto__'],
    ['toString', 'toString'],
    ['constructor', 'constructor'],
    ['a number', 42],
    ['an object', { toString: () => 'claim' }],
    ['an array', ['claim']],
    ['a String object', new String('claim')],
    ['a symbol', Symbol('claim')],
  ])('a kind that is %s gives null', (_name, kind) => {
    const list = [comment(T1, claim(RUN_A, T1))]
    expect(() => latestLoose(list, kind, TRUST)).not.toThrow()
    expect(latestLoose(list, kind, TRUST)).toBeNull()
  })

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a number', 42],
    ['a string', OWNER],
    ['an array of logins', [OWNER]],
    ['an empty object', {}],
    ['an object whose trustedAuthors getter throws', throwingGetter('trustedAuthors', {})],
    ['a proxy that throws', throwingProxy({ trustedAuthors: [OWNER] })],
  ])('options that is %s gives null and none', (_name, options) => {
    const list = [comment(T1, `${claim(RUN_A, T1)}\n${stage('plan-approved')}`)]
    expect(() => latestLoose(list, 'claim', options)).not.toThrow()
    expect(latestLoose(list, 'claim', options)).toBeNull()
    expect(() => stageLoose(list, options)).not.toThrow()
    expect(stageLoose(list, options)).toBe('none')
  })

  it('a trust list whose only entry has a getter that throws trusts nobody', () => {
    const trustedAuthors: unknown[] = []
    Object.defineProperty(trustedAuthors, 0, {
      enumerable: true,
      get(): never {
        throw new Error('boom')
      },
    })
    const list = [comment(T1, `${claim(RUN_A, T1)}\n${stage('plan-approved')}`)]
    expect(() => latestLoose(list, 'claim', { trustedAuthors })).not.toThrow()
    expect(latestLoose(list, 'claim', { trustedAuthors })).toBeNull()
    expect(stageLoose(list, { trustedAuthors })).toBe('none')
  })

  it('no argument at all gives null and none', () => {
    const latestNone = latestMarker as unknown as () => unknown
    const stageNone = lastApprovedStage as unknown as () => unknown
    expect(latestNone()).toBeNull()
    expect(stageNone()).toBe('none')
  })
})

describe('item 6: exports', () => {
  it('src/core/index.ts gives the same functions and list as the modules', () => {
    expect(core.latestMarker).toBe(query.latestMarker)
    expect(core.lastApprovedStage).toBe(query.lastApprovedStage)
    expect(core.APPROVED_STAGES).toBe(query.APPROVED_STAGES)
    expect(core.isMarkerTime).toBe(isMarkerTime)
    for (const fn of [core.latestMarker, core.lastApprovedStage, core.isMarkerTime]) {
      expect(typeof fn).toBe('function')
    }
  })

  it('APPROVED_STAGES holds the five resume kinds in stage order, frozen', () => {
    expect(APPROVED_STAGES).toEqual([
      'investigated',
      'design-approved',
      'spec-approved',
      'plan-approved',
      'tests-approved',
    ])
    expect(Object.isFrozen(APPROVED_STAGES)).toBe(true)
    for (const kind of APPROVED_STAGES) {
      expect(isMarkerKind(kind)).toBe(true)
    }
    const list = APPROVED_STAGES as unknown as string[]
    expect(() => list.push('built')).toThrow(TypeError)
    expect(() => {
      list[0] = 'built'
    }).toThrow(TypeError)
    expect(APPROVED_STAGES).toHaveLength(5)
  })

  it('the core exports work as the module ones do', () => {
    const list = [comment(T1, claim(RUN_A)), comment(T2, stage('spec-approved'))]
    expect(core.latestMarker(list, 'claim', TRUST)).toEqual(latestMarker(list, 'claim', TRUST))
    expect(core.lastApprovedStage(list, TRUST)).toBe('spec-approved')
  })

  const GOOD_TIMES = [
    '2026-11-30T04:12:00Z',
    '2026-11-30T04:12:00.500Z',
    '2026-11-30T04:12:00.000Z',
    '2024-02-29T00:00:00Z',
    '2026-12-31T23:59:59.999Z',
  ]
  const BAD_TIMES = [
    '2026-02-30T00:00:00Z',
    '2026-11-30T24:00:00Z',
    '2026-11-30 04:12:00Z',
    '2025-02-29T00:00:00Z',
    '2026-11-30T04:12:60Z',
    '2026-11-30T04:12:00.5Z',
    '2026-11-30T04:12:00+00:00',
    '2026-11-30T04:12:00',
    '2026-11-30t04:12:00z',
    '',
    ' 2026-11-30T04:12:00Z',
    '2026-11-30T04:12:00Z\n',
  ]

  it.each(GOOD_TIMES)('isMarkerTime accepts %s', (text) => {
    expect(isMarkerTime(text)).toBe(true)
  })

  it.each(BAD_TIMES)('isMarkerTime rejects %j', (text) => {
    expect(isMarkerTime(text)).toBe(false)
  })

  it.each([
    ['a number', Date.parse('2026-11-30T04:12:00Z')],
    ['null', null],
    ['undefined', undefined],
    ['a Date', new Date('2026-11-30T04:12:00Z')],
    ['an object whose toString is a time', { toString: () => '2026-11-30T04:12:00Z' }],
    ['a String object', new String('2026-11-30T04:12:00Z')],
  ])('isMarkerTime rejects a non-string: %s', (_name, value) => {
    expect(() => isTimeLoose(value)).not.toThrow()
    expect(isTimeLoose(value)).toBe(false)
  })

  it('isMarkerTime keeps the old rule: writeMarker takes an at exactly when it says yes', () => {
    for (const text of [...GOOD_TIMES, ...BAD_TIMES]) {
      const write = (): string => writeMarker('claim', { run: RUN_A, at: text })
      if (isMarkerTime(text)) {
        expect(write).not.toThrow()
      } else {
        expect(write).toThrow(TypeError)
      }
    }
  })
})
