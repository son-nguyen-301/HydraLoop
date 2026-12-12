// Acceptance tests for HL-317: the scene builder for tests. The cases come from
// .hydraloop/specs/HL-317/spec.md, one describe per acceptance item with proof "test" (1 to 5).
// Items 6 and 7 are command proofs, not tests.
//
// Each test checks the built fake through its public calls and parseMarkers, never through the
// builder's insides. No test calls GitHub or the network. Every login, repo and run is made up.
import { describe, expect, it } from 'vitest'
import { parseMarkers, writeMarker } from '../../src/core/markers/index.js'
import { scene } from './scene.js'

/** The fake's default clock start. */
const START = '2026-12-11T10:00:00Z'
/** The default repo owner, the author of every seeded item and comment. */
const OWNER = 'test-owner'
const FIRST_COMMENT = 2_000_001

function claimBody(run: string, at: string): string {
  return `Claimed by a HydraLoop task runner run at ${at}. ${writeMarker('claim', { run, at })}`
}

function parkedBody(run: string, at: string, approver: string): string {
  return `Ask ${approver}: approve this design? ${writeMarker('parked', { run, at, approver })}`
}

describe('1. a scene with 3 issues, a PR and a claim', () => {
  function build() {
    return scene()
      .issue('HR-031 - Add links', { labels: ['task', 'P1'] })
      .issue('HR-032 - Add docs', { labels: ['task'], body: 'The docs.', author: 'writer-1' })
      .issue('Plain bug report', { state: 'closed' })
      .pr('HR-031 - Add links', 'hl/31-add-links', { labels: ['P1'] })
      .claim('HR-031', { run: 'run-1' })
      .build()
  }

  it('gives the issues numbers 1 to 3 with their titles, labels, bodies, authors and states', async () => {
    const { gh } = build()
    const one = await gh.getIssue(1)
    expect(one.title).toBe('HR-031 - Add links')
    expect(one.labels).toEqual(['task', 'P1'])
    expect(one.state).toBe('open')
    expect(one.body).toBe('')
    expect(one.author).toBe(OWNER)
    const two = await gh.getIssue(2)
    expect(two.title).toBe('HR-032 - Add docs')
    expect(two.labels).toEqual(['task'])
    expect(two.body).toBe('The docs.')
    expect(two.author).toBe('writer-1')
    const three = await gh.getIssue(3)
    expect(three.title).toBe('Plain bug report')
    expect(three.labels).toEqual([])
    expect(three.state).toBe('closed')
    const all = await gh.listIssues({ state: 'all' })
    expect(all.map((i) => i.number)).toEqual([3, 2, 1])
  })

  it('gives the PR the next number, 4, with its title, head, labels and state', async () => {
    const { gh } = build()
    const pr = await gh.getPullRequest(4)
    expect(pr.title).toBe('HR-031 - Add links')
    expect(pr.head_ref).toBe('hl/31-add-links')
    expect(pr.base_ref).toBe('main')
    expect(pr.labels).toEqual(['P1'])
    expect(pr.state).toBe('open')
    expect(pr.merged).toBe(false)
    expect(pr.draft).toBe(false)
  })

  it('puts the claim comment on the issue with its body, author and time', async () => {
    const { gh } = build()
    const comments = await gh.listComments(1)
    expect(comments).toHaveLength(1)
    const [claim] = comments
    expect(claim?.id).toBe(FIRST_COMMENT)
    expect(claim?.body).toBe(claimBody('run-1', START))
    expect(claim?.author).toBe(OWNER)
    expect(claim?.created_at).toBe(START)
    expect(await gh.listComments(2)).toEqual([])
    expect(await gh.listComments(4)).toEqual([])
  })

  it('writes a claim marker that parseMarkers reads back', async () => {
    const { gh } = build()
    const [claim] = await gh.listComments(1)
    expect(parseMarkers(claim?.body ?? '')).toEqual([{ kind: 'claim', run: 'run-1', at: START }])
  })

  it('gives the name map: task IDs for the issues, the whole title for the plain one, the head for the PR', () => {
    const { numbers } = build()
    expect({ ...numbers }).toEqual({
      'HR-031': 1,
      'HR-032': 2,
      'Plain bug report': 3,
      'hl/31-add-links': 4,
    })
    expect(Object.isFrozen(numbers)).toBe(true)
    expect(Object.getPrototypeOf(numbers)).toBeNull()
  })

  it('logs nothing in writes', () => {
    const { gh } = build()
    expect(gh.writes).toEqual([])
  })

  it('takes the claim options at and author, and sets created_at to at', async () => {
    const at = '2026-12-10T08:30:00Z'
    const { gh } = scene()
      .issue('HR-031 - Add links')
      .claim('HR-031', { run: 'run-9', at, author: 'runner-bot' })
      .build()
    const [claim] = await gh.listComments(1)
    expect(claim?.body).toBe(claimBody('run-9', at))
    expect(claim?.author).toBe('runner-bot')
    expect(claim?.created_at).toBe(at)
    expect(parseMarkers(claim?.body ?? '')).toEqual([{ kind: 'claim', run: 'run-9', at }])
  })

  it('takes the default at from the fake clock after advance, with no milliseconds', async () => {
    const { gh } = scene({ start: '2026-12-11T10:00:00.500Z' })
      .issue('HR-031 - Add links')
      .advance(60_000)
      .claim('HR-031', { run: 'run-1' })
      .build()
    const [claim] = await gh.listComments(1)
    expect(claim?.created_at).toBe('2026-12-11T10:01:00Z')
    expect(claim?.body).toBe(claimBody('run-1', '2026-12-11T10:01:00Z'))
  })

  it('passes its options to the fake', async () => {
    const { gh } = scene({ repo: 'acme/widgets', login: 'acme-bot' })
      .issue('HR-031 - Add links')
      .claim('HR-031', { run: 'run-1' })
      .build()
    expect(gh.repo).toEqual({ owner: 'acme', name: 'widgets' })
    expect(await gh.whoAmI()).toBe('acme-bot')
    expect((await gh.getIssue(1)).author).toBe('acme')
    const [claim] = await gh.listComments(1)
    expect(claim?.author).toBe('acme')
  })
})

describe('2. the task helper', () => {
  it('titles the issue "<id> - <title>" and labels it task, then the priority, then labels', async () => {
    const { gh, numbers } = scene()
      .task('HR-040', 'Base work', { priority: 'P1', labels: ['area:github'] })
      .build()
    const issue = await gh.getIssue(1)
    expect(issue.title).toBe('HR-040 - Base work')
    expect(issue.labels).toEqual(['task', 'P1', 'area:github'])
    expect(issue.body).toBe('')
    expect(issue.state).toBe('open')
    expect({ ...numbers }).toEqual({ 'HR-040': 1 })
    expect(gh.writes).toEqual([])
  })

  it('labels a task with no priority task only', async () => {
    const { gh } = scene().task('HR-040', 'Base work').build()
    expect((await gh.getIssue(1)).labels).toEqual(['task'])
  })

  it('starts the body with the Needs line of numbers, then a blank line and the body', async () => {
    const { gh } = scene()
      .task('HR-040', 'Base work')
      .task('HR-041', 'More work')
      .task('HR-042', 'Last work', { needs: ['HR-040', 2], body: 'Do the last part.' })
      .build()
    expect((await gh.getIssue(3)).body).toBe('**Needs:** #1, #2\n\nDo the last part.')
  })

  it('writes only the Needs line when no body is given', async () => {
    const { gh } = scene()
      .task('HR-040', 'Base work')
      .task('HR-041', 'More work', { needs: ['HR-040'] })
      .build()
    expect((await gh.getIssue(2)).body).toBe('**Needs:** #1')
  })

  it('links each need as a blocker, needs first, then blockedBy, seen through listBlockedBy', async () => {
    const { gh } = scene()
      .task('HR-040', 'Base work', { state: 'closed' })
      .task('HR-041', 'More work')
      .issue('Outside blocker')
      .task('HR-042', 'Last work', { needs: ['HR-041', 'HR-040'], blockedBy: ['Outside blocker'] })
      .build()
    const blockers = await gh.listBlockedBy(4)
    expect(blockers.map((i) => i.number)).toEqual([2, 1, 3])
    expect((await gh.getIssue(4)).total_blocked_by).toBe(3)
    expect(gh.writes).toEqual([])
  })

  it('gives blockedBySummary counts: every blocker, and only the open ones', () => {
    const { gh } = scene()
      .task('HR-040', 'Base work', { state: 'closed' })
      .task('HR-041', 'More work')
      .task('HR-042', 'Last work', { needs: ['HR-040', 'HR-041'] })
      .build()
    expect(gh.blockedBySummary(3)).toEqual({ blocked_by: 1, total_blocked_by: 2 })
    expect(gh.blockedBySummary(1)).toEqual({ blocked_by: 0, total_blocked_by: 0 })
  })

  it('takes the issue options state, author and a name', async () => {
    const { gh, numbers } = scene()
      .task('HR-040', 'Base work', { state: 'closed', author: 'planner', name: 'base' })
      .build()
    const issue = await gh.getIssue(1)
    expect(issue.state).toBe('closed')
    expect(issue.author).toBe('planner')
    expect({ ...numbers }).toEqual({ base: 1 })
  })
})

describe('3. the parked helper', () => {
  it('makes an open PR and a comment whose parked marker reads back', async () => {
    const { gh, numbers } = scene()
      .issue('HR-050 - Design the flow')
      .parked('HR-050 - Design the flow', 'hl/50-design-the-flow', {
        run: 'run-2',
        approver: 'design-lead',
      })
      .build()
    const pr = await gh.getPullRequest(2)
    expect(pr.title).toBe('HR-050 - Design the flow')
    expect(pr.head_ref).toBe('hl/50-design-the-flow')
    expect(pr.state).toBe('open')
    expect(pr.merged).toBe(false)
    const comments = await gh.listComments(2)
    expect(comments).toHaveLength(1)
    const [ask] = comments
    expect(ask?.id).toBe(FIRST_COMMENT)
    expect(ask?.body).toBe(parkedBody('run-2', START, 'design-lead'))
    expect(ask?.author).toBe(OWNER)
    expect(ask?.created_at).toBe(START)
    expect(parseMarkers(ask?.body ?? '')).toEqual([
      { kind: 'parked', run: 'run-2', at: START, approver: 'design-lead' },
    ])
    expect(await gh.listComments(1)).toEqual([])
    expect({ ...numbers }).toEqual({ 'HR-050': 1, 'hl/50-design-the-flow': 2 })
    expect(gh.writes).toEqual([])
  })

  it('takes at, the PR options, and the PR author as the comment author', async () => {
    const at = '2026-12-10T09:15:00Z'
    const { gh, numbers } = scene()
      .parked('HR-051 - Pick a store', 'hl/51-pick-a-store', {
        run: 'run-3',
        approver: 'lead-2',
        at,
        author: 'runner-bot',
        draft: true,
        labels: ['parked'],
        base: 'dev',
        name: 'ask',
      })
      .build()
    const pr = await gh.getPullRequest(1)
    expect(pr.draft).toBe(true)
    expect(pr.labels).toEqual(['parked'])
    expect(pr.base_ref).toBe('dev')
    const [ask] = await gh.listComments(1)
    expect(ask?.author).toBe('runner-bot')
    expect(ask?.body).toBe(parkedBody('run-3', at, 'lead-2'))
    expect(parseMarkers(ask?.body ?? '')).toEqual([
      { kind: 'parked', run: 'run-3', at, approver: 'lead-2' },
    ])
    expect({ ...numbers }).toEqual({ ask: 1 })
  })

  it('takes the default at from the fake clock', async () => {
    const { gh } = scene()
      .advance(5 * 60_000)
      .parked('HR-052 - Plan', 'hl/52-plan', { run: 'run-4', approver: 'lead-3' })
      .build()
    const [ask] = await gh.listComments(1)
    expect(ask?.body).toBe(parkedBody('run-4', '2026-12-11T10:05:00Z', 'lead-3'))
  })
})

describe('4. refs and names', () => {
  it('takes a ref by name and by number', async () => {
    const { gh } = scene()
      .issue('HR-031 - Add links')
      .issue('HR-032 - Add docs')
      .comment('HR-031', 'by name')
      .comment(2, 'by number')
      .blockedBy('HR-032', 1)
      .blockedBy(1, 'HR-032')
      .build()
    expect((await gh.listComments(1)).map((c) => c.body)).toEqual(['by name'])
    expect((await gh.listComments(2)).map((c) => c.body)).toEqual(['by number'])
    expect((await gh.listBlockedBy(2)).map((i) => i.number)).toEqual([1])
    expect((await gh.listBlockedBy(1)).map((i) => i.number)).toEqual([2])
    expect(gh.writes).toEqual([])
  })

  it('names an issue by the task ID in any form parseTaskId reads, else by the whole title', () => {
    const { numbers } = scene()
      .issue('HR-031 - Dash form')
      .issue('AB-007: Colon form')
      .issue('[ABCDE-012] Bracket form')
      .issue('  XY-003 - Leading space')
      .issue('hr-040 - lower case prefix')
      .issue('ABCDEF-001 - six capitals')
      .issue('HR-7 - not padded')
      .issue('No ID here')
      .build()
    expect({ ...numbers }).toEqual({
      'HR-031': 1,
      'AB-007': 2,
      'ABCDE-012': 3,
      'XY-003': 4,
      'hr-040 - lower case prefix': 5,
      'ABCDEF-001 - six capitals': 6,
      'HR-7 - not padded': 7,
      'No ID here': 8,
    })
  })

  it('names a task by its ID, a PR by its head and a milestone by its title', () => {
    const { numbers } = scene()
      .task('HR-031', 'Add links')
      .pr('HR-031 - Add links', 'hl/31-add-links')
      .milestone('Sprint 2')
      .build()
    expect({ ...numbers }).toEqual({ 'HR-031': 1, 'hl/31-add-links': 2, 'Sprint 2': 1 })
  })

  it('names a comment only when given a name, as its id', async () => {
    const { gh, numbers } = scene()
      .issue('HR-031 - Add links')
      .comment('HR-031', 'no name')
      .comment('HR-031', 'named', { name: 'note' })
      .claim('HR-031', { run: 'run-1', name: 'the-claim' })
      .build()
    expect({ ...numbers }).toEqual({
      'HR-031': 1,
      note: FIRST_COMMENT + 1,
      'the-claim': FIRST_COMMENT + 2,
    })
    expect((await gh.listComments(1)).map((c) => c.id)).toEqual([
      FIRST_COMMENT,
      FIRST_COMMENT + 1,
      FIRST_COMMENT + 2,
    ])
  })

  it('takes the comment options author and created_at', async () => {
    const { gh } = scene()
      .issue('HR-031 - Add links')
      .comment('HR-031', 'later', { author: 'reviewer-1', created_at: '2026-12-11T11:00:00Z' })
      .comment('HR-031', 'earlier', { created_at: '2026-12-11T09:00:00Z' })
      .build()
    const comments = await gh.listComments(1)
    expect(comments.map((c) => [c.body, c.author, c.created_at])).toEqual([
      ['earlier', OWNER, '2026-12-11T09:00:00Z'],
      ['later', 'reviewer-1', '2026-12-11T11:00:00Z'],
    ])
  })

  it('lets the name option win over the default name', () => {
    const { numbers } = scene()
      .issue('HR-031 - Add links', { name: 'links' })
      .pr('HR-031 - Add links', 'hl/31-add-links', { name: 'links-pr' })
      .milestone('Sprint 2', { name: 'current' })
      .build()
    expect({ ...numbers }).toEqual({ links: 1, 'links-pr': 2, current: 1 })
  })

  it('throws on a taken name and seeds nothing', async () => {
    const s = scene().issue('HR-031 - Add links')
    expect(() => s.issue('HR-031 - Other links')).toThrow(
      new Error('scene: the name "HR-031" is taken'),
    )
    expect(() => s.pr('HR-031 - Add links', 'branch', { name: 'HR-031' })).toThrow(
      new Error('scene: the name "HR-031" is taken'),
    )
    expect(() => s.comment(1, 'x', { name: 'HR-031' })).toThrow(
      new Error('scene: the name "HR-031" is taken'),
    )
    const { gh, numbers } = s.issue('HR-032 - Add docs').build()
    expect({ ...numbers }).toEqual({ 'HR-031': 1, 'HR-032': 2 })
    expect((await gh.listIssues({ state: 'all' })).map((i) => i.title)).toEqual([
      'HR-032 - Add docs',
      'HR-031 - Add links',
    ])
    expect(await gh.listComments(1)).toEqual([])
  })

  it('throws on a name that is not in the map', () => {
    const s = scene().issue('HR-031 - Add links')
    expect(() => s.comment('HR-099', 'x')).toThrow(new Error('scene: no name "HR-099"'))
    expect(() => s.blockedBy('HR-031', 'missing')).toThrow(new Error('scene: no name "missing"'))
    expect(() => s.claim('nope', { run: 'run-1' })).toThrow(new Error('scene: no name "nope"'))
    expect(() => s.issue('HR-032 - x', { milestone: 'Sprint 9' })).toThrow(
      new Error('scene: no name "Sprint 9"'),
    )
  })

  it('passes the fake errors through as they are', () => {
    const s = scene().issue('HR-031 - Add links')
    expect(() => s.comment(99, 'x')).toThrow(new Error('seedComment: no issue or PR #99'))
    expect(() => s.blockedBy('HR-031', 'HR-031')).toThrow(
      new Error('seedBlockedBy: cannot link #1 to #1'),
    )
    expect(() => s.advance(-1)).toThrow(
      new TypeError('advance: ms must be a finite number of 0 or more'),
    )
  })

  it('throws on any call after build, build too', () => {
    const s = scene().issue('HR-031 - Add links')
    s.build()
    const built = new Error('scene: already built')
    expect(() => s.build()).toThrow(built)
    expect(() => s.issue('HR-032 - Add docs')).toThrow(built)
    expect(() => s.task('HR-033', 'More')).toThrow(built)
    expect(() => s.pr('t', 'hl/1-t')).toThrow(built)
    expect(() => s.comment('HR-031', 'x')).toThrow(built)
    expect(() => s.claim('HR-031', { run: 'run-1' })).toThrow(built)
    expect(() => s.parked('t', 'hl/2-t', { run: 'run-1', approver: 'lead' })).toThrow(built)
    expect(() => s.milestone('Sprint 2')).toThrow(built)
    expect(() => s.blockedBy('HR-031', 'HR-031')).toThrow(built)
    expect(() => s.advance(1)).toThrow(built)
  })

  it('gives a frozen name map with no prototype', () => {
    const { numbers } = scene().issue('HR-031 - Add links').build()
    expect(Object.isFrozen(numbers)).toBe(true)
    expect(Object.getPrototypeOf(numbers)).toBeNull()
    expect('toString' in numbers).toBe(false)
  })
})

describe('5. milestones', () => {
  function build() {
    return scene()
      .milestone('Sprint 1', { due_on: '2026-12-05T00:00:00Z', state: 'closed' })
      .milestone('Sprint 2', { due_on: '2026-12-20T00:00:00Z' })
      .task('HR-060', 'Open work', { milestone: 'Sprint 2' })
      .issue('HR-061 - Done work', { milestone: 'Sprint 2', state: 'closed' })
      .issue('HR-062 - Old work', { milestone: 1, state: 'closed' })
      .issue('HR-063 - No sprint', { milestone: null })
      .build()
  }

  it('puts an issue in a milestone given by name or by number', async () => {
    const { gh, numbers } = build()
    expect(numbers['Sprint 1']).toBe(1)
    expect(numbers['Sprint 2']).toBe(2)
    expect((await gh.getIssue(1)).milestone).toBe(2)
    expect((await gh.getIssue(2)).milestone).toBe(2)
    expect((await gh.getIssue(3)).milestone).toBe(1)
    expect((await gh.getIssue(4)).milestone).toBeNull()
    const inSprint = await gh.listIssues({ state: 'all', milestone: 2 })
    expect(inSprint.map((i) => i.number)).toEqual([2, 1])
  })

  it('gives the milestone counts from its issues', async () => {
    const { gh } = build()
    const all = await gh.listMilestones({ state: 'all' })
    expect(all).toEqual([
      {
        number: 1,
        title: 'Sprint 1',
        state: 'closed',
        due_on: '2026-12-05T00:00:00Z',
        open_issues: 0,
        closed_issues: 1,
      },
      {
        number: 2,
        title: 'Sprint 2',
        state: 'open',
        due_on: '2026-12-20T00:00:00Z',
        open_issues: 1,
        closed_issues: 1,
      },
    ])
  })

  it('lets currentMilestone find it at the fake clock', async () => {
    const { gh } = build()
    const current = await gh.currentMilestone()
    expect(current?.number).toBe(2)
    expect(current?.title).toBe('Sprint 2')
    expect(gh.writes).toEqual([])
  })

  it('finds no current milestone once the clock passes its due date', async () => {
    const { gh } = scene()
      .milestone('Sprint 2', { due_on: '2026-12-12T00:00:00Z' })
      .advance(3 * 24 * 60 * 60_000)
      .build()
    expect(await gh.currentMilestone()).toBeNull()
  })
})
