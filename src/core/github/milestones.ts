// The milestone calls of story 3.4: list the milestones, find the current sprint, and close a
// sprint's milestone, through REST. Each call takes a context, so RestGitHubClient passes its repo
// and its request options in, and this file never imports rest-client.ts. pickCurrentMilestone is
// the rule alone; the fake GitHub uses it too, so the two cannot drift.
//
// The current sprint is the open milestone with the nearest due date that is today or later, with
// today in the given time zone (HL-314). LOOP.md section 4 picks the lowest Sprint <N>; the two
// differ only for an open sprint past its due date (HL-2029).

import { isTimeZone } from '../config/kinds.js'
import type { CurrentMilestoneOptions, MilestoneQuery, RepoRef } from './client.js'
import { GitHubApiError, paginate, request } from './request.js'
import type { HttpMethod, RequestOptions } from './request.js'
import type { IssueState, Milestone } from './types.js'

/** What the calls need from the client. */
export interface MilestoneContext {
  readonly repo: RepoRef
  /** Only fetch, sleep, now, token and log. */
  readonly options: RequestOptions
}

/** Where an answer came from, for the misfit error. */
export interface MilestonePlace {
  readonly status: number
  readonly method: HttpMethod
  readonly path: string
}

/** The fixed TypeError messages. */
export const MILESTONE_MESSAGES = Object.freeze({
  listQuery: 'listMilestones: query must be an object',
  listState: 'listMilestones: query.state must be open, closed or all',
  currentOptions: 'currentMilestone: options must be an object',
  currentTimeZone:
    'currentMilestone: options.timeZone must be a time zone such as UTC or Europe/Berlin',
  closeNumber: 'closeMilestone: number must be a whole number of 1 or more',
} as const)

/** The time zone when none is given. */
export const DEFAULT_TIME_ZONE = 'UTC'

/** An object, not null, not an array. A check that throws (a revoked Proxy) gives false. */
function isObject(value: unknown): value is Record<string, unknown> {
  try {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
  } catch {
    return false
  }
}

/** A safe integer of min or more. */
function isCount(value: unknown, min: number): value is number {
  return Number.isSafeInteger(value) && (value as number) >= min
}

/** An own key that is not undefined, or threw when the read throws. */
function readOwn(object: Record<string, unknown>, key: string): { value: unknown; threw: boolean } {
  try {
    return { value: Object.hasOwn(object, key) ? object[key] : undefined, threw: false }
  } catch {
    return { value: undefined, threw: true }
  }
}

/** An own key of a GitHub answer, or undefined. */
function field(object: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(object, key) ? object[key] : undefined
}

function misfit(where: MilestonePlace): GitHubApiError {
  return new GitHubApiError(
    `GitHub sent a milestone HydraLoop cannot read for ${where.method} ${where.path}.`,
    { status: where.status, method: where.method, path: where.path, tries: 0 },
  )
}

function milestonesPath(repo: RepoRef): string {
  return `/repos/${repo.owner}/${repo.name}/milestones`
}

/**
 * Maps one REST milestone answer to a frozen Milestone. Throws the misfit error when it does not
 * fit.
 */
export function toMilestone(data: unknown, where: MilestonePlace): Milestone {
  if (!isObject(data)) throw misfit(where)
  const number = field(data, 'number')
  const title = field(data, 'title')
  const state = field(data, 'state')
  const rawDue = field(data, 'due_on')
  const open = field(data, 'open_issues')
  const closed = field(data, 'closed_issues')

  if (!isCount(number, 1) || typeof title !== 'string') throw misfit(where)
  if (state !== 'open' && state !== 'closed') throw misfit(where)
  if (rawDue !== undefined && rawDue !== null) {
    if (typeof rawDue !== 'string' || !Number.isFinite(Date.parse(rawDue))) throw misfit(where)
  }
  if (!isCount(open, 0) || !isCount(closed, 0)) throw misfit(where)

  const milestone: Milestone = {
    number,
    title,
    state,
    due_on: typeof rawDue === 'string' ? rawDue : null,
    open_issues: open,
    closed_issues: closed,
  }
  return Object.freeze(milestone)
}

/** The state of a list query, or throws the fixed TypeError. */
export function readMilestoneQuery(query: unknown): IssueState | 'all' {
  if (query === undefined) return 'open'
  if (!isObject(query)) throw new TypeError(MILESTONE_MESSAGES.listQuery)
  const s = readOwn(query, 'state')
  if (s.threw) throw new TypeError(MILESTONE_MESSAGES.listState)
  if (s.value === undefined) return 'open'
  if (s.value !== 'open' && s.value !== 'closed' && s.value !== 'all') {
    throw new TypeError(MILESTONE_MESSAGES.listState)
  }
  return s.value
}

/** The time zone of currentMilestone's options, or throws the fixed TypeError. */
export function readCurrentOptions(options: unknown): string {
  if (options === undefined) return DEFAULT_TIME_ZONE
  if (!isObject(options)) throw new TypeError(MILESTONE_MESSAGES.currentOptions)
  const t = readOwn(options, 'timeZone')
  if (t.threw) throw new TypeError(MILESTONE_MESSAGES.currentTimeZone)
  if (t.value === undefined) return DEFAULT_TIME_ZONE
  if (typeof t.value !== 'string' || !isTimeZone(t.value)) {
    throw new TypeError(MILESTONE_MESSAGES.currentTimeZone)
  }
  return t.value
}

/** The number of closeMilestone, or throws the fixed TypeError. */
export function checkMilestoneNumber(value: unknown): number {
  if (!isCount(value, 1)) throw new TypeError(MILESTONE_MESSAGES.closeNumber)
  return value
}

/** The date of ms in timeZone, as YYYY-MM-DD, from the parts, not from a locale's text. */
function dateIn(ms: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(ms)
  const part = (type: string): string => parts.find((p) => p.type === type)?.value ?? ''
  return `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}`
}

/** The UTC date of an ISO time, as YYYY-MM-DD. */
function utcDate(time: string): string {
  return new Date(Date.parse(time)).toISOString().slice(0, 10)
}

/**
 * The current sprint: of the open milestones with a due date that is today or later, the one with
 * the earliest due date; on equal due dates, the lowest number. null when none is left. Today is
 * the date of nowMs in timeZone; a due date is the UTC date of due_on, as GitHub stores it. Pure.
 */
export function pickCurrentMilestone(
  milestones: readonly Milestone[],
  nowMs: number,
  timeZone: string,
): Milestone | null {
  const today = dateIn(nowMs, timeZone)
  let best: Milestone | null = null
  let bestDue = ''
  for (const m of milestones) {
    if (m.state !== 'open' || m.due_on === null) continue
    const due = utcDate(m.due_on)
    if (due < today) continue
    if (best === null || due < bestDue || (due === bestDue && m.number < best.number)) {
      best = m
      bestDue = due
    }
  }
  return best
}

/** Every milestone of the state (default open), every page, in GitHub's order. */
export async function listMilestones(
  ctx: MilestoneContext,
  query?: MilestoneQuery,
): Promise<Milestone[]> {
  const state = readMilestoneQuery(query)
  const path = milestonesPath(ctx.repo)
  const items = await paginate<unknown>(path, { state }, ctx.options)
  const where: MilestonePlace = { status: 200, method: 'GET', path }
  return items.map((item) => toMilestone(item, where))
}

/** The current sprint's milestone, or null. See pickCurrentMilestone. */
export async function currentMilestone(
  ctx: MilestoneContext,
  options?: CurrentMilestoneOptions,
): Promise<Milestone | null> {
  const timeZone = readCurrentOptions(options)
  const open = await listMilestones(ctx, { state: 'open' })
  const now = ctx.options.now ?? Date.now
  return pickCurrentMilestone(open, now(), timeZone)
}

/** Closes milestone number. Safe to repeat, so a 5xx may be retried. */
export async function closeMilestone(ctx: MilestoneContext, number: number): Promise<Milestone> {
  const n = checkMilestoneNumber(number)
  const path = `${milestonesPath(ctx.repo)}/${n}`
  const answer = await request<unknown>(
    'PATCH',
    path,
    { state: 'closed' },
    { ...ctx.options, idempotent: true },
  )
  return toMilestone(answer.data, { status: answer.status, method: 'PATCH', path })
}
