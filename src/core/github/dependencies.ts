// The blocked-by calls of story 3.4: GitHub's built-in issue dependencies, through REST. Each call
// takes a context, so RestGitHubClient passes its repo, its request options and its own toIssue in,
// and this file never imports rest-client.ts.
//
// Add and remove take the blocker's issue number and look up its internal id first, since GitHub
// links issues by id. Both are safe to repeat. A repeat is told by reading the list back, not by
// GitHub's error text: a 422 on add is ok when the link is there, and a 404 on remove is ok when
// it is gone.
//
// freshBlockers reads the list every time and keeps the open blockers: the count on an Issue can
// lag, so pick calls it just before it takes an issue.

import type { RepoRef } from './client.js'
import { GitHubApiError, paginate, request } from './request.js'
import type { HttpMethod, RequestOptions } from './request.js'
import type { Issue } from './types.js'

/** Where an answer came from, for the issue misfit error. */
export interface AnswerPlace {
  readonly status: number
  readonly method: HttpMethod
  readonly path: string
}

/** What the calls need from the client. */
export interface DependencyContext {
  readonly repo: RepoRef
  /** Only fetch, sleep, now, token and log. */
  readonly options: RequestOptions
  /** Maps one issue answer to a frozen Issue, or throws the issue misfit error. */
  readonly toIssue: (data: unknown, where: AnswerPlace) => Issue
}

const NUMBER_RULE = 'must be a whole number of 1 or more'

/** The fixed TypeError messages. */
const DEPENDENCY_MESSAGES = Object.freeze({
  listNumber: `listBlockedBy: number ${NUMBER_RULE}`,
  freshNumber: `freshBlockers: number ${NUMBER_RULE}`,
  addNumber: `addBlockedBy: number ${NUMBER_RULE}`,
  addBlocker: `addBlockedBy: blocker ${NUMBER_RULE}`,
  removeNumber: `removeBlockedBy: number ${NUMBER_RULE}`,
  removeBlocker: `removeBlockedBy: blocker ${NUMBER_RULE}`,
} as const)

/** A safe integer of 1 or more. */
function isNumber(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 1
}

function check(value: unknown, message: string): number {
  if (!isNumber(value)) throw new TypeError(message)
  return value
}

function issuesPath(repo: RepoRef): string {
  return `/repos/${repo.owner}/${repo.name}/issues`
}

/** The blocked-by links of issue n. */
function blockedByPath(repo: RepoRef, n: number): string {
  return `${issuesPath(repo)}/${n}/dependencies/blocked_by`
}

/** Every blocker of issue n, every page, in GitHub's order. */
async function readBlockers(ctx: DependencyContext, n: number): Promise<Issue[]> {
  const path = blockedByPath(ctx.repo, n)
  const items = await paginate<unknown>(path, {}, ctx.options)
  const where: AnswerPlace = { status: 200, method: 'GET', path }
  return items.map((item) => ctx.toIssue(item, where))
}

/** The internal id of issue blocker, from one GET. */
async function lookupId(ctx: DependencyContext, blocker: number): Promise<number> {
  const path = `${issuesPath(ctx.repo)}/${blocker}`
  const answer = await request<unknown>('GET', path, undefined, ctx.options)
  return ctx.toIssue(answer.data, { status: answer.status, method: 'GET', path }).id
}

/** True when the list of issue n holds the id. A read that fails rejects with its error. */
async function isLinked(ctx: DependencyContext, n: number, id: number): Promise<boolean> {
  const blockers = await readBlockers(ctx, n)
  return blockers.some((issue) => issue.id === id)
}

/** The issues that block issue number, each with its state. */
export async function listBlockedBy(ctx: DependencyContext, number: number): Promise<Issue[]> {
  const n = check(number, DEPENDENCY_MESSAGES.listNumber)
  return readBlockers(ctx, n)
}

/**
 * The open issues that block issue number, in GitHub's order, from the blocked-by list read every
 * time. It never trusts total_blocked_by, which lags a new link and counts closed blockers, so call
 * it just before pick.
 */
export async function freshBlockers(ctx: DependencyContext, number: number): Promise<Issue[]> {
  const n = check(number, DEPENDENCY_MESSAGES.freshNumber)
  const blockers = await readBlockers(ctx, n)
  return blockers.filter((issue) => issue.state === 'open')
}

/**
 * Makes issue blocker block issue number. A 422 is ok when the read back finds the link; else it
 * rejects as it is.
 */
export async function addBlockedBy(
  ctx: DependencyContext,
  number: number,
  blocker: number,
): Promise<void> {
  const n = check(number, DEPENDENCY_MESSAGES.addNumber)
  const b = check(blocker, DEPENDENCY_MESSAGES.addBlocker)
  const id = await lookupId(ctx, b)
  try {
    // A repeat is ok, so a 5xx may be retried.
    await request<unknown>(
      'POST',
      blockedByPath(ctx.repo, n),
      { issue_id: id },
      { ...ctx.options, idempotent: true },
    )
  } catch (err) {
    if (err instanceof GitHubApiError && err.status === 422 && (await isLinked(ctx, n, id))) return
    throw err
  }
}

/**
 * Takes the link from issue blocker to issue number away. A 404 is ok when the read back does not
 * find the link; else it rejects as it is.
 */
export async function removeBlockedBy(
  ctx: DependencyContext,
  number: number,
  blocker: number,
): Promise<void> {
  const n = check(number, DEPENDENCY_MESSAGES.removeNumber)
  const b = check(blocker, DEPENDENCY_MESSAGES.removeBlocker)
  const id = await lookupId(ctx, b)
  try {
    await request<unknown>('DELETE', `${blockedByPath(ctx.repo, n)}/${id}`, undefined, ctx.options)
  } catch (err) {
    if (err instanceof GitHubApiError && err.status === 404 && !(await isLinked(ctx, n, id))) return
    throw err
  }
}
