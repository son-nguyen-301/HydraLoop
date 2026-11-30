// Review round 1 of HL-212 (PR #427): logins fold only A-Z, and the lists are read by index.
// The approved test file is query.test.ts; this file adds to it and changes nothing there.
import { describe, expect, it } from 'vitest'
import { writeMarker } from '../../../src/core/markers/index.js'
import { lastApprovedStage, latestMarker } from '../../../src/core/markers/query.js'

const AT = '2026-11-30T09:00:00Z'
const claim = writeMarker('claim', { run: '20261130-0900-aaaa', at: AT })
const stage = writeMarker('spec-approved', { run: '20261130-0900-aaaa', at: AT })

describe('logins fold only A-Z', () => {
  it('an author with the Kelvin sign does not match a login with k', () => {
    const comments = [{ author: 'Kate', created_at: AT, body: `${claim}\n${stage}` }]
    expect(latestMarker(comments, 'claim', { trustedAuthors: ['kate'] })).toBeNull()
    expect(lastApprovedStage(comments, { trustedAuthors: ['kate'] })).toBe('none')
  })

  it('a login with the Kelvin sign does not trust the author kate', () => {
    const comments = [{ author: 'kate', created_at: AT, body: claim }]
    expect(latestMarker(comments, 'claim', { trustedAuthors: ['Kate'] })).toBeNull()
  })

  it('a dotted capital I does not match i', () => {
    const comments = [{ author: 'İan', created_at: AT, body: claim }]
    expect(latestMarker(comments, 'claim', { trustedAuthors: ['ian'] })).toBeNull()
  })

  it('ASCII case still does not matter', () => {
    const comments = [{ author: 'KATE', created_at: AT, body: claim }]
    expect(latestMarker(comments, 'claim', { trustedAuthors: ['Kate'] })?.marker.kind).toBe('claim')
    expect(lastApprovedStage([{ ...comments[0], body: stage }], { trustedAuthors: ['kAtE'] })).toBe(
      'spec-approved',
    )
  })
})

describe('the lists are read by index, not by their iterator', () => {
  it('an own iterator on trustedAuthors adds no login', () => {
    const trusted = ['son']
    Object.defineProperty(trusted, Symbol.iterator, {
      value: function* () {
        yield 'stranger'
      },
    })
    const comments = [{ author: 'stranger', created_at: AT, body: claim }]
    expect(latestMarker(comments, 'claim', { trustedAuthors: trusted })).toBeNull()
    expect(
      latestMarker([{ ...comments[0], author: 'son' }], 'claim', { trustedAuthors: trusted }),
    ).not.toBeNull()
  })

  it('an own iterator on comments changes nothing', () => {
    const good = { author: 'son', created_at: AT, body: claim }
    const comments = [good]
    Object.defineProperty(comments, Symbol.iterator, {
      value: function* () {
        yield { author: 'son', created_at: '2026-11-30T10:00:00Z', body: stage }
      },
    })
    expect(latestMarker(comments, 'claim', { trustedAuthors: ['son'] })?.comment).toBe(good)
    expect(lastApprovedStage(comments, { trustedAuthors: ['son'] })).toBe('none')
  })
})
