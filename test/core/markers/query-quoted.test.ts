// Acceptance tests for HL-2011 item 5: a trusted comment that quotes a stranger's marker, in a
// quote line, a fence or a quoted fence, does not count in lastApprovedStage or latestMarker.
// The cases come from .hydraloop/specs/HL-2011/spec.md and issue #428.
//
// Every comment is built here, with marker text from writeMarker. No GitHub call.
import { describe, expect, it } from 'vitest'
import { writeMarker } from '../../../src/core/markers/index.js'
import {
  lastApprovedStage,
  latestMarker,
  type MarkerComment,
} from '../../../src/core/markers/query.js'

const BOT = 'hydraloop[bot]'
const OWNER = 'son'
const STRANGER = 'mallory'
const TRUST = { trustedAuthors: [BOT, OWNER] }

const RUN_STRANGER = '20261212-0900-bad0'
const RUN_OWN = '20261212-1000-a3f9'

const T0 = '2026-12-12T09:00:00Z'
const T1 = '2026-12-12T10:00:00Z'
const T2 = '2026-12-12T11:00:00Z'

/** The stranger's tests-approved marker. */
const FAKE = writeMarker('tests-approved', { run: RUN_STRANGER, at: T0 })

/** One comment as the queries read it. */
function comment(createdAt: string, body: string, author: string = OWNER): MarkerComment {
  return { author, created_at: createdAt, body }
}

/** Each way a trusted comment can quote the stranger's marker. */
const QUOTED: readonly (readonly [string, string])[] = [
  ['a quote line', `> ${FAKE}`],
  ['a quote line after a reply', `Not approved.\n\n> mallory wrote:\n> ${FAKE}`],
  ['a ``` fence', `\`\`\`\n${FAKE}\n\`\`\``],
  ['a ~~~ fence', `~~~ html\n${FAKE}\n~~~`],
  ['an unclosed fence', `\`\`\`\n${FAKE}`],
  ['a quoted fence', `> \`\`\`\n> ${FAKE}\n> \`\`\``],
  ['a quoted fence with \\r\\n line ends', `> \`\`\`\r\n> ${FAKE}\r\n> \`\`\``],
]

describe('item 5: a quoted marker does not count', () => {
  it('the issue example gives none', () => {
    const body = '> ```\n> <!-- hydraloop:tests-approved run=r1 at=2026-12-12T09:00:00Z -->\n> ```'
    expect(lastApprovedStage([comment(T1, body)], { trustedAuthors: ['son'] })).toBe('none')
    expect(latestMarker([comment(T1, body)], 'tests-approved', { trustedAuthors: ['son'] })).toBe(
      null,
    )
  })

  it.each(QUOTED)('in %s, by the owner: lastApprovedStage gives none', (_name, body) => {
    expect(lastApprovedStage([comment(T1, body)], TRUST)).toBe('none')
  })

  it.each(QUOTED)('in %s, by the owner: latestMarker gives null', (_name, body) => {
    expect(latestMarker([comment(T1, body)], 'tests-approved', TRUST)).toBeNull()
  })

  it.each(QUOTED)('in %s, echoed by the bot: none and null', (_name, body) => {
    const comments = [comment(T1, body, BOT)]
    expect(lastApprovedStage(comments, TRUST)).toBe('none')
    expect(latestMarker(comments, 'tests-approved', TRUST)).toBeNull()
  })

  it.each(QUOTED)("in %s, after the stranger's own comment: none and null", (_name, body) => {
    const comments = [comment(T0, FAKE, STRANGER), comment(T1, body)]
    expect(lastApprovedStage(comments, TRUST)).toBe('none')
    expect(latestMarker(comments, 'tests-approved', TRUST)).toBeNull()
  })

  it.each(QUOTED)('in %s, newer than a real approval: the real approval stays', (_name, body) => {
    const own = writeMarker('spec-approved', { run: RUN_OWN, at: T0 })
    const comments = [comment(T0, own, BOT), comment(T2, body)]
    expect(lastApprovedStage(comments, TRUST)).toBe('spec-approved')
    expect(latestMarker(comments, 'tests-approved', TRUST)).toBeNull()
  })
})

describe('item 5: a trusted comment with a quoted marker and its own marker gives its own', () => {
  it.each(QUOTED.filter(([name]) => name !== 'an unclosed fence'))(
    'in %s, then an own spec-approved on a plain line',
    (_name, quoted) => {
      const own = writeMarker('spec-approved', { run: RUN_OWN, at: T1 })
      const comments = [comment(T1, `${quoted}\n\nApproved.\n${own}`)]
      expect(lastApprovedStage(comments, TRUST)).toBe('spec-approved')
      expect(latestMarker(comments, 'spec-approved', TRUST)?.marker.run).toBe(RUN_OWN)
      expect(latestMarker(comments, 'tests-approved', TRUST)).toBeNull()
    },
  )

  it.each(QUOTED.filter(([name]) => name !== 'an unclosed fence'))(
    'in %s, after an own tests-approved: the own one wins though the quote is later in the text',
    (_name, quoted) => {
      const own = writeMarker('tests-approved', { run: RUN_OWN, at: T1 })
      const comments = [comment(T1, `${own}\n\n${quoted}`)]
      expect(lastApprovedStage(comments, TRUST)).toBe('tests-approved')
      const found = latestMarker(comments, 'tests-approved', TRUST)
      expect(found?.marker.run).toBe(RUN_OWN)
      expect(found?.marker.at).toBe(T1)
    },
  )
})
