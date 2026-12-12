// The CI call of story 3.3: the state of CI on one commit, from its check runs and its commit
// statuses, through REST. The call takes a context, so RestGitHubClient passes its repo and its
// request options in, and this file never imports rest-client.ts. ciStateOf is the rule alone;
// the fake GitHub uses it too, so the two cannot drift.
//
// Both answers are lists wrapped in an object, which paginate does not read (D-055). So the call
// counts pages itself, with page=<p>, follows no Link header, and stops at MAX_CI_PAGES.

import type { RepoRef } from './client.js'
import { GitHubApiError, PAGE_SIZE, request } from './request.js'
import type { RequestOptions } from './request.js'
import type { CheckState, CiStatus } from './types.js'

/** One check run, as the rule needs it. */
export interface CiCheckRun {
  readonly name: string
  /** queued, in_progress, completed, waiting, requested, pending, or other text. */
  readonly status: string
  /** null until the run completes. */
  readonly conclusion: string | null
}

/** One commit status, as the rule needs it. */
export interface CiCommitStatus {
  readonly context: string
  /** error, failure, pending, success, or other text. */
  readonly state: string
}

/** What the call needs from the client. */
export interface CiContext {
  readonly repo: RepoRef
  /** Only fetch, sleep, now, token and log. */
  readonly options: RequestOptions
}

/** The most pages read per list: 1000 items. */
export const MAX_CI_PAGES = 10

/** The fixed TypeError message for a bad sha. */
export const CI_SHA_MESSAGE = 'getCiState: sha must be 40 lower-case hex digits'

const SHA = /^[0-9a-f]{40}$/

/** The conclusions of a completed check run that pass. */
const PASSING_CONCLUSIONS: ReadonlySet<string> = new Set(['success', 'neutral', 'skipped'])

type Outcome = 'passed' | 'pending' | 'failed'

function runOutcome(run: CiCheckRun): Outcome {
  if (run.status !== 'completed') return 'pending'
  return run.conclusion !== null && PASSING_CONCLUSIONS.has(run.conclusion) ? 'passed' : 'failed'
}

function statusOutcome(status: CiCommitStatus): Outcome {
  if (status.state === 'success') return 'passed'
  if (status.state === 'pending') return 'pending'
  return 'failed'
}

/**
 * The CI state of one commit. No runs and no statuses: none. Else any failed item: failure, with
 * the failed run names, then the failed status contexts, each once. Else any pending item:
 * pending. Else success. Frozen. Checks nothing.
 */
export function ciStateOf(
  checkRuns: readonly CiCheckRun[],
  statuses: readonly CiCommitStatus[],
): CheckState {
  if (checkRuns.length === 0 && statuses.length === 0) return frozenState('none', [])
  const failed: string[] = []
  const seen = new Set<string>()
  let pending = false
  const note = (outcome: Outcome, name: string): void => {
    if (outcome === 'pending') pending = true
    if (outcome === 'failed' && !seen.has(name)) {
      seen.add(name)
      failed.push(name)
    }
  }
  for (const run of checkRuns) note(runOutcome(run), run.name)
  for (const status of statuses) note(statusOutcome(status), status.context)
  if (failed.length > 0) return frozenState('failure', failed)
  return frozenState(pending ? 'pending' : 'success', [])
}

function frozenState(state: CiStatus, failed: string[]): CheckState {
  return Object.freeze({ state, failed: Object.freeze(failed) })
}

type Plain = Record<string, unknown>

function isPlain(value: unknown): value is Plain {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The own value of key, or undefined. */
function own(value: Plain, key: string): unknown {
  return Object.hasOwn(value, key) ? value[key] : undefined
}

function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0
}

/** One page of a list: its items and its total_count, or null when it does not fit. */
interface Page<T> {
  readonly items: T[]
  readonly total: number
}

function readRunPage(data: unknown): Page<CiCheckRun> | null {
  if (!isPlain(data)) return null
  const total = own(data, 'total_count')
  const list = own(data, 'check_runs')
  if (!isCount(total) || !Array.isArray(list)) return null
  const items: CiCheckRun[] = []
  for (const item of list as unknown[]) {
    if (!isPlain(item)) return null
    const name = own(item, 'name')
    const status = own(item, 'status')
    const conclusion = own(item, 'conclusion')
    if (typeof name !== 'string' || typeof status !== 'string') return null
    if (conclusion !== undefined && conclusion !== null && typeof conclusion !== 'string') {
      return null
    }
    items.push({ name, status, conclusion: conclusion ?? null })
  }
  return { items, total }
}

function readStatusPage(data: unknown): Page<CiCommitStatus> | null {
  if (!isPlain(data)) return null
  const total = own(data, 'total_count')
  const list = own(data, 'statuses')
  if (!isCount(total) || !Array.isArray(list)) return null
  const items: CiCommitStatus[] = []
  for (const item of list as unknown[]) {
    if (!isPlain(item)) return null
    const context = own(item, 'context')
    const state = own(item, 'state')
    if (typeof context !== 'string' || typeof state !== 'string') return null
    items.push({ context, state })
  }
  return { items, total }
}

/** How one list is read and named in its errors. */
interface ListKind<T> {
  /** Before per_page and page, with its trailing &, or ''. */
  readonly query: string
  readonly read: (data: unknown) => Page<T> | null
  readonly misfit: string
  readonly many: string
}

const RUNS: ListKind<CiCheckRun> = {
  query: 'filter=latest&',
  read: readRunPage,
  misfit: 'GitHub sent check runs HydraLoop cannot read',
  many: 'check runs',
}

const STATUSES: ListKind<CiCommitStatus> = {
  query: '',
  read: readStatusPage,
  misfit: 'GitHub sent a commit status HydraLoop cannot read',
  many: 'commit statuses',
}

/**
 * Every item of one list, page by page. Stops on a page of fewer than PAGE_SIZE items, or once
 * the items read reach that page's total_count. Past MAX_CI_PAGES it rejects.
 */
async function readList<T>(ctx: CiContext, path: string, kind: ListKind<T>): Promise<T[]> {
  const items: T[] = []
  for (let p = 1; ; p++) {
    const answer = await request<unknown>(
      'GET',
      `${path}?${kind.query}per_page=${PAGE_SIZE}&page=${p}`,
      undefined,
      ctx.options,
    )
    const where = { status: answer.status, method: 'GET' as const, path, tries: 0 }
    const page = kind.read(answer.data)
    if (page === null) throw new GitHubApiError(`${kind.misfit} for GET ${path}.`, where)
    items.push(...page.items)
    if (page.items.length < PAGE_SIZE || items.length >= page.total) return items
    if (p >= MAX_CI_PAGES) {
      throw new GitHubApiError(
        `GitHub sent more than ${MAX_CI_PAGES * PAGE_SIZE} ${kind.many} for GET ${path}.`,
        where,
      )
    }
  }
}

/**
 * The CI state of commit sha: every check run (latest per name), then every commit status. A
 * bad sha rejects with a TypeError before the token is read. An error from request rejects as it
 * is. It only reads, so it is safe to call again.
 */
export async function getCiState(ctx: CiContext, sha: string): Promise<CheckState> {
  const given: unknown = sha
  if (typeof given !== 'string' || !SHA.test(given)) throw new TypeError(CI_SHA_MESSAGE)
  const commit = `/repos/${ctx.repo.owner}/${ctx.repo.name}/commits/${given}`
  const runs = await readList(ctx, `${commit}/check-runs`, RUNS)
  const statuses = await readList(ctx, `${commit}/status`, STATUSES)
  return ciStateOf(runs, statuses)
}
