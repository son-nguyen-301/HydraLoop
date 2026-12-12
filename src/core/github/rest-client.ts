// The real GitHub client. The issue, label, PR and comment calls go through request and paginate
// and read this.repo and this.options. Each issue answer becomes an Issue through toIssue, with the
// blocked-by count of its summary; each label answer a Label through toLabel, each PR answer a
// PullRequest through toPullRequest, and each comment answer a Comment through toComment. The
// blocked-by calls live in dependencies.ts; the client passes its repo, its request options and
// toIssue in. The CI call lives in ci.ts and the milestone calls in milestones.ts; the client
// passes its repo and its request options in.
// whoAmI reads GET /user once through readLogin and keeps the answer on the client.
//
// The constructor checks nothing. createClient (client.ts) is the checked way in, so the core
// barrel does not export this class.

import { HydraError } from '../errors.js'
import type {
  ClientOptions,
  CurrentMilestoneOptions,
  GitHubClient,
  IssueFields,
  IssueQuery,
  MergeOptions,
  MilestoneQuery,
  NewIssue,
  NewPullRequest,
  PullRequestQuery,
  RepoRef,
  UpdateCommentOptions,
  UpdateIssueOptions,
} from './client.js'
import { getCiState } from './ci.js'
import { addBlockedBy, freshBlockers, listBlockedBy, removeBlockedBy } from './dependencies.js'
import type { DependencyContext } from './dependencies.js'
import { closeMilestone, currentMilestone, listMilestones } from './milestones.js'
import type { MilestoneContext } from './milestones.js'
import { GitHubApiError, paginate, request } from './request.js'
import type { GitHubResponse, HttpMethod, RequestOptions } from './request.js'
import type {
  CheckState,
  CloseReason,
  Comment,
  Issue,
  Label,
  MergeResult,
  Milestone,
  PullRequest,
} from './types.js'

/** An object, not null, not an array. */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A safe integer of 1 or more. */
function isNumber(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 1
}

/** A string with at least one character that is not white space. */
function isTitle(value: unknown): value is string {
  return typeof value === 'string' && /\S/.test(value)
}

/** One own key: given when it is own and not undefined. A getter that throws gives threw. */
interface Read {
  readonly given: boolean
  readonly value: unknown
  readonly threw: boolean
}

function readOwn(object: object, key: string): Read {
  try {
    if (!Object.hasOwn(object, key)) return { given: false, value: undefined, threw: false }
    const value: unknown = (object as Record<string, unknown>)[key]
    return { given: value !== undefined, value, threw: false }
  } catch {
    return { given: false, value: undefined, threw: true }
  }
}

/**
 * The label names of an array, read once by index into a new array, or null when the value is not
 * an array, an item is not a string of 1 or more characters, an item holds a comma (noComma), or a
 * read throws.
 */
function readNames(value: unknown, noComma: boolean): string[] | null {
  try {
    if (!Array.isArray(value)) return null
    const items = value as unknown[]
    const length = items.length
    const names: string[] = []
    for (let i = 0; i < length; i++) {
      const item = items[i]
      if (typeof item !== 'string' || item.length === 0) return null
      if (noComma && item.includes(',')) return null
      names.push(item)
    }
    return names
  } catch {
    return null
  }
}

/** A login with only A-Z made a-z (D-039). */
function foldAscii(login: string): string {
  return login.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32))
}

/** Where an answer came from, for the misfit error. */
interface Place {
  readonly status: number
  readonly method: HttpMethod
  readonly path: string
}

function misfit(where: Place): GitHubApiError {
  return new GitHubApiError(
    `GitHub sent an issue HydraLoop cannot read for ${where.method} ${where.path}.`,
    { status: where.status, method: where.method, path: where.path, tries: 0 },
  )
}

/** An own key of a GitHub answer, or undefined. */
function field(object: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(object, key) ? object[key] : undefined
}

/**
 * The label names of an issue or PR answer: [] when the key is missing, else each item as a string
 * or an object's string name. null when it does not fit.
 */
function readLabelNames(rawLabels: unknown): string[] | null {
  const labels: string[] = []
  if (rawLabels === undefined) return labels
  if (!Array.isArray(rawLabels)) return null
  for (const item of rawLabels as unknown[]) {
    if (typeof item === 'string') {
      labels.push(item)
      continue
    }
    if (!isObject(item)) return null
    const name = field(item, 'name')
    if (typeof name !== 'string') return null
    labels.push(name)
  }
  return labels
}

/** Maps one REST issue answer to a frozen Issue. Throws the misfit error when it does not fit. */
function toIssue(data: unknown, where: Place): Issue {
  if (!isObject(data)) throw misfit(where)
  const id = field(data, 'id')
  const number = field(data, 'number')
  const title = field(data, 'title')
  const rawBody = field(data, 'body')
  const state = field(data, 'state')
  const user = field(data, 'user')
  const rawLabels = field(data, 'labels')
  const rawMilestone = field(data, 'milestone')
  const rawSummary = field(data, 'issue_dependencies_summary')

  if (!isNumber(id) || !isNumber(number) || typeof title !== 'string') throw misfit(where)
  if (rawBody !== undefined && rawBody !== null && typeof rawBody !== 'string') {
    throw misfit(where)
  }
  if (state !== 'open' && state !== 'closed') throw misfit(where)

  let author = ''
  if (user !== undefined && user !== null) {
    if (!isObject(user)) throw misfit(where)
    const login = field(user, 'login')
    if (typeof login !== 'string') throw misfit(where)
    author = login
  }

  const labels = readLabelNames(rawLabels)
  if (labels === null) throw misfit(where)

  let milestone: number | null = null
  if (rawMilestone !== undefined && rawMilestone !== null) {
    if (!isObject(rawMilestone)) throw misfit(where)
    const n = field(rawMilestone, 'number')
    if (!isNumber(n)) throw misfit(where)
    milestone = n
  }

  let totalBlockedBy: number | null = null
  if (rawSummary !== undefined && rawSummary !== null) {
    if (!isObject(rawSummary)) throw misfit(where)
    const count = field(rawSummary, 'total_blocked_by')
    if (!Number.isSafeInteger(count) || (count as number) < 0) throw misfit(where)
    totalBlockedBy = count as number
  }

  const issue: Issue = {
    id,
    number,
    title,
    body: typeof rawBody === 'string' ? rawBody : '',
    state,
    author,
    labels: Object.freeze(labels),
    milestone,
    total_blocked_by: totalBlockedBy,
  }
  return Object.freeze(issue)
}

/** The request options of the client: only fetch, sleep, now, token and log, when given. */
function requestOptions(options: ClientOptions): RequestOptions {
  const out: Record<string, unknown> = {}
  for (const key of ['fetch', 'sleep', 'now', 'token', 'log'] as const) {
    const value: unknown = options[key]
    if (value !== undefined) out[key] = value
  }
  return out
}

function issuesPath(repo: RepoRef): string {
  return `/repos/${repo.owner}/${repo.name}/issues`
}

const NUMBER_RULE = 'number must be a whole number of 1 or more'

const LIST = {
  query: 'listIssues: query must be an object',
  state: 'listIssues: query.state must be open, closed or all',
  labels: 'listIssues: query.labels must be a list of label names with no comma',
  milestone: 'listIssues: query.milestone must be a whole number of 1 or more',
} as const

const CREATE = {
  input: 'createIssue: input must be an object',
  title: 'createIssue: input.title must be text that is not blank',
  body: 'createIssue: input.body must be text',
  labels: 'createIssue: input.labels must be a list of label names',
  milestone: 'createIssue: input.milestone must be a whole number of 1 or more',
} as const

const UPDATE = {
  fields: 'updateIssue: fields must be an object',
  title: 'updateIssue: fields.title must be text that is not blank',
  body: 'updateIssue: fields.body must be text',
  labels: 'updateIssue: fields.labels must be a list of label names',
  milestone: 'updateIssue: fields.milestone must be a whole number of 1 or more, or null',
  none: 'updateIssue: fields must change the title, body, labels or milestone',
  options: 'updateIssue: options must be an object',
  force: 'updateIssue: options.force must be true or false',
} as const

const CLOSE_REASON = 'closeIssue: reason must be completed or not_planned'

function checkNumber(call: string, value: unknown): number {
  if (!isNumber(value)) throw new TypeError(`${call}: ${NUMBER_RULE}`)
  return value
}

/**
 * One GET of an issue, mapped. getIssue and the guard both use it, as a module function, so a
 * caller who replaces a method on the client cannot skip the guard's read.
 */
async function readIssue(repo: RepoRef, options: ClientOptions, n: number): Promise<Issue> {
  const path = `${issuesPath(repo)}/${n}`
  const answer = await request<unknown>('GET', path, undefined, requestOptions(options))
  return toIssue(answer.data, { status: answer.status, method: 'GET', path })
}

function labelsPath(repo: RepoRef): string {
  return `/repos/${repo.owner}/${repo.name}/labels`
}

/** Maps one REST label answer to a frozen Label. Throws the label misfit error when it does not fit. */
function toLabel(data: unknown, path: string): Label {
  const misfit = (): GitHubApiError =>
    new GitHubApiError(`GitHub sent a label HydraLoop cannot read for GET ${path}.`, {
      status: 200,
      method: 'GET',
      path,
      tries: 0,
    })
  if (!isObject(data)) throw misfit()
  const name = field(data, 'name')
  const color = field(data, 'color')
  const rawDescription = field(data, 'description')
  if (typeof name !== 'string' || typeof color !== 'string') throw misfit()
  if (rawDescription !== undefined && rawDescription !== null) {
    if (typeof rawDescription !== 'string') throw misfit()
  }
  const label: Label = {
    name,
    color,
    description: typeof rawDescription === 'string' ? rawDescription : '',
  }
  return Object.freeze(label)
}

/**
 * Every label of the repo, mapped. listRepoLabels and ensureLabels both use it, as a module
 * function, so a caller who replaces a method on the client cannot change what counts as there.
 */
async function listLabels(repo: RepoRef, options: ClientOptions): Promise<Label[]> {
  const path = labelsPath(repo)
  const items = await paginate<unknown>(path, {}, requestOptions(options))
  return items.map((item) => toLabel(item, path))
}

/** Six hex digits, no '#'. */
const COLOR = /^[0-9a-fA-F]{6}$/

/** One own key of a label item, or the key's fixed message when it does not fit. */
function readLabelKey(item: object, key: 'name' | 'color' | 'description'): string {
  const r = readOwn(item, key)
  const value = r.value
  if (key === 'name') {
    if (r.threw || typeof value !== 'string' || value.length === 0) {
      throw new TypeError(ENSURE.name)
    }
  } else if (key === 'color') {
    if (r.threw || typeof value !== 'string' || !COLOR.test(value)) {
      throw new TypeError(ENSURE.color)
    }
  } else if (r.threw || typeof value !== 'string') {
    throw new TypeError(ENSURE.description)
  }
  return value
}

/**
 * The checked labels of an ensureLabels set, read once, item by item. The array check, the
 * length, each index read and each object check sit in one try, so a Proxy whose trap throws gives
 * the fixed message too. Throws the TypeError of the first failure.
 */
function readLabelSet(value: unknown): Label[] {
  let items: unknown[]
  let length: number
  try {
    if (!Array.isArray(value)) throw new TypeError(ENSURE.set)
    items = value as unknown[]
    length = items.length
  } catch {
    throw new TypeError(ENSURE.set)
  }
  const labels: Label[] = []
  for (let i = 0; i < length; i++) {
    let item: unknown
    try {
      item = items[i]
      if (!isObject(item)) throw new TypeError(ENSURE.set)
    } catch {
      throw new TypeError(ENSURE.set)
    }
    const name = readLabelKey(item, 'name')
    const color = readLabelKey(item, 'color')
    const description = readLabelKey(item, 'description')
    labels.push({ name, color, description })
  }
  return labels
}

/** The name as one path segment, or null when it is not a label name, is . or .., or cannot be encoded. */
function labelSegment(name: unknown): string | null {
  if (typeof name !== 'string' || name.length === 0 || name === '.' || name === '..') return null
  try {
    return encodeURIComponent(name)
  } catch {
    return null
  }
}

const ADD_NAMES = 'addLabels: names must be a list of label names'
const REMOVE_NAME = 'removeLabel: name must be a label name, not . or ..'

const ENSURE = {
  set: 'ensureLabels: set must be a list of labels',
  name: 'ensureLabels: each label name must be text that is not empty',
  color: 'ensureLabels: each label color must be six hex digits with no #',
  description: 'ensureLabels: each label description must be text',
} as const

/**
 * An object, not null, not an array. A step that throws (a revoked Proxy in Array.isArray) gives
 * false, so the caller throws its fixed message.
 */
function readObject(value: unknown): value is Record<string, unknown> {
  try {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
  } catch {
    return false
  }
}

/** A branch of this repo: 1 or more characters, no :, no white space, no control character. */
function isBranch(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || /[:\s]/.test(value)) return false
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) return false
  }
  return true
}

/** 40 lower-case hex digits, as GitHub sends a head sha. */
const SHA = /^[0-9a-f]{40}$/

function pullsPath(repo: RepoRef): string {
  return `/repos/${repo.owner}/${repo.name}/pulls`
}

function pullMisfit(where: Place): GitHubApiError {
  return new GitHubApiError(
    `GitHub sent a pull request HydraLoop cannot read for ${where.method} ${where.path}.`,
    { status: where.status, method: where.method, path: where.path, tries: 0 },
  )
}

/** The own head or base object of an answer, or null when it is not an object. */
function readRef(
  data: Record<string, unknown>,
  key: 'head' | 'base',
): Record<string, unknown> | null {
  const ref = field(data, key)
  return isObject(ref) ? ref : null
}

/** Maps one REST pull request answer to a frozen PullRequest. Throws pullMisfit when it does not fit. */
function toPullRequest(data: unknown, where: Place): PullRequest {
  if (!isObject(data)) throw pullMisfit(where)
  const number = field(data, 'number')
  const title = field(data, 'title')
  const state = field(data, 'state')
  const rawDraft = field(data, 'draft')
  const rawMergedAt = field(data, 'merged_at')
  const head = readRef(data, 'head')
  const base = readRef(data, 'base')
  const labels = readLabelNames(field(data, 'labels'))
  const rawMergeable = field(data, 'mergeable')
  const rawMergeableState = field(data, 'mergeable_state')

  if (!isNumber(number) || typeof title !== 'string') throw pullMisfit(where)
  if (state !== 'open' && state !== 'closed') throw pullMisfit(where)
  if (rawDraft !== undefined && typeof rawDraft !== 'boolean') throw pullMisfit(where)
  if (rawMergedAt !== undefined && rawMergedAt !== null && typeof rawMergedAt !== 'string') {
    throw pullMisfit(where)
  }
  if (head === null || base === null || labels === null) throw pullMisfit(where)
  const headRef = field(head, 'ref')
  const headSha = field(head, 'sha')
  const baseRef = field(base, 'ref')
  if (typeof headRef !== 'string' || typeof headSha !== 'string' || typeof baseRef !== 'string') {
    throw pullMisfit(where)
  }
  if (rawMergeable !== undefined && rawMergeable !== null && typeof rawMergeable !== 'boolean') {
    throw pullMisfit(where)
  }
  if (rawMergeableState !== undefined && typeof rawMergeableState !== 'string') {
    throw pullMisfit(where)
  }

  const mergedAt = typeof rawMergedAt === 'string' ? rawMergedAt : null
  const pull: PullRequest = {
    number,
    title,
    state,
    draft: rawDraft === true,
    merged: mergedAt !== null,
    merged_at: mergedAt,
    head_ref: headRef,
    head_sha: headSha,
    base_ref: baseRef,
    labels: Object.freeze(labels),
    mergeable: typeof rawMergeable === 'boolean' ? rawMergeable : null,
    mergeable_state: typeof rawMergeableState === 'string' ? rawMergeableState : '',
  }
  return Object.freeze(pull)
}

const BRANCH_RULE = 'must be a branch name with no :, white space or control character'

const OPEN = {
  input: 'openPullRequest: input must be an object',
  head: `openPullRequest: input.head ${BRANCH_RULE}`,
  base: `openPullRequest: input.base ${BRANCH_RULE}`,
  title: 'openPullRequest: input.title must be text that is not blank',
  body: 'openPullRequest: input.body must be text',
  draft: 'openPullRequest: input.draft must be true or false',
} as const

const LIST_PULLS = {
  query: 'listPullRequests: query must be an object',
  state: 'listPullRequests: query.state must be open, closed or all',
  head: `listPullRequests: query.head ${BRANCH_RULE}`,
} as const

const MERGE = {
  options: 'mergePullRequest: options must be an object',
  sha: 'mergePullRequest: options.sha must be 40 lower-case hex digits',
  title: 'mergePullRequest: options.title must be text that is not blank',
  method: 'mergePullRequest: options.method must be merge, squash or rebase',
} as const

/** The why of a merge GitHub refused, by status. */
const MERGE_REFUSED: Readonly<Record<number, string>> = Object.freeze({
  405: 'it is not mergeable',
  409: 'the head changed since the check',
})

/** An error about a 2xx answer GitHub sent: the answer's status and tries 0. */
function answerError(message: string, where: Place): GitHubApiError {
  return new GitHubApiError(message, {
    status: where.status,
    method: where.method,
    path: where.path,
    tries: 0,
  })
}

/** A string that Date.parse reads to a finite number. */
function isTime(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

function commentMisfit(where: Place): GitHubApiError {
  return answerError(
    `GitHub sent a comment HydraLoop cannot read for ${where.method} ${where.path}.`,
    where,
  )
}

/** Maps one REST comment answer to a frozen Comment. Throws commentMisfit when it does not fit. */
function toComment(data: unknown, where: Place): Comment {
  if (!isObject(data)) throw commentMisfit(where)
  const id = field(data, 'id')
  const user = field(data, 'user')
  const rawBody = field(data, 'body')
  const createdAt = field(data, 'created_at')
  const updatedAt = field(data, 'updated_at')

  if (!isNumber(id)) throw commentMisfit(where)
  let author = ''
  if (user !== undefined && user !== null) {
    if (!isObject(user)) throw commentMisfit(where)
    const login = field(user, 'login')
    if (typeof login !== 'string') throw commentMisfit(where)
    author = login
  }
  if (rawBody !== undefined && rawBody !== null && typeof rawBody !== 'string') {
    throw commentMisfit(where)
  }
  if (!isTime(createdAt) || !isTime(updatedAt)) throw commentMisfit(where)

  const comment: Comment = {
    id,
    author,
    body: typeof rawBody === 'string' ? rawBody : '',
    created_at: createdAt,
    updated_at: updatedAt,
  }
  return Object.freeze(comment)
}

/** The comments of issue or PR n. */
function commentsPath(repo: RepoRef, n: number): string {
  return `${issuesPath(repo)}/${n}/comments`
}

/** One comment, by its id alone. */
function commentPath(repo: RepoRef, id: number): string {
  return `${issuesPath(repo)}/comments/${id}`
}

/**
 * One GET of a comment, mapped. The updateComment guard uses it as a module function, so a caller
 * who replaces a method on the client cannot skip the guard's read.
 */
async function readComment(repo: RepoRef, options: ClientOptions, id: number): Promise<Comment> {
  const path = commentPath(repo, id)
  const answer = await request<unknown>('GET', path, undefined, requestOptions(options))
  return toComment(answer.data, { status: answer.status, method: 'GET', path })
}

const COMMENT = {
  listNumber: 'listComments: number must be a whole number of 1 or more',
  createNumber: 'createComment: number must be a whole number of 1 or more',
  createBody: 'createComment: body must be text that is not blank',
  id: 'updateComment: id must be a whole number of 1 or more',
  updateBody: 'updateComment: body must be text that is not blank',
  options: 'updateComment: options must be an object',
  force: 'updateComment: options.force must be true or false',
} as const

/** 1 to 100 visible ASCII characters, as createClient's login option. */
function isLogin(value: unknown): value is string {
  return typeof value === 'string' && /^[\x21-\x7E]{1,100}$/.test(value)
}

const USER_PATH = '/user'
const USER_MISFIT = 'GitHub sent a user HydraLoop cannot read for GET /user.'
const NO_ACTOR = 'GitHub answered 403 to GET /user, and GITHUB_ACTOR holds no login.'
/**
 * The error request throws when the token may not read /user, as for a GitHub App installation
 * token. Only this 403 falls back: a rate limit, a 403 with no body or any other 403 does not.
 */
const NOT_FOR_TOKEN = 'GitHub answered 403 to GET /user: Resource not accessible by integration.'

/** The trimmed GITHUB_ACTOR of process.env when it is a login, else null. Own key only. */
function actorLogin(): string | null {
  const env = process.env
  if (!Object.hasOwn(env, 'GITHUB_ACTOR')) return null
  const value = env.GITHUB_ACTOR
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return isLogin(trimmed) ? trimmed : null
}

/**
 * One lookup of the client's own login: GET /user, or GITHUB_ACTOR when GitHub says the token may
 * not read /user.
 */
async function readLogin(options: ClientOptions): Promise<string> {
  let answer: GitHubResponse
  try {
    answer = await request<unknown>('GET', USER_PATH, undefined, requestOptions(options))
  } catch (error) {
    if (
      !(error instanceof GitHubApiError) ||
      error.status !== 403 ||
      error.message !== NOT_FOR_TOKEN
    ) {
      throw error
    }
    const actor = actorLogin()
    if (actor !== null) return actor
    throw new GitHubApiError(NO_ACTOR, {
      status: 403,
      method: 'GET',
      path: USER_PATH,
      tries: error.tries,
    })
  }
  const data: unknown = answer.data
  const login = isObject(data) ? field(data, 'login') : undefined
  if (!isLogin(login)) {
    throw new GitHubApiError(USER_MISFIT, {
      status: answer.status,
      method: 'GET',
      path: USER_PATH,
      tries: 0,
    })
  }
  return login
}

export class RestGitHubClient implements GitHubClient {
  readonly repo: RepoRef
  readonly options: ClientOptions
  /** The running or done lookup of whoAmI, or null. */
  private loginLookup: Promise<string> | null = null

  constructor(repo: RepoRef, options: ClientOptions) {
    this.repo = repo
    this.options = options
  }

  async listIssues(query?: IssueQuery): Promise<Issue[]> {
    const given: unknown = query
    let state: string = 'open'
    let labels: string[] = []
    let milestone: number | undefined
    if (given !== undefined) {
      if (!isObject(given)) throw new TypeError(LIST.query)
      const s = readOwn(given, 'state')
      if (s.threw) throw new TypeError(LIST.state)
      if (s.given) {
        if (s.value !== 'open' && s.value !== 'closed' && s.value !== 'all') {
          throw new TypeError(LIST.state)
        }
        state = s.value
      }
      const l = readOwn(given, 'labels')
      if (l.threw) throw new TypeError(LIST.labels)
      if (l.given) {
        const names = readNames(l.value, true)
        if (names === null) throw new TypeError(LIST.labels)
        labels = names
      }
      const m = readOwn(given, 'milestone')
      if (m.threw || (m.given && !isNumber(m.value))) throw new TypeError(LIST.milestone)
      if (m.given) milestone = m.value as number
    }

    const path = issuesPath(this.repo)
    const params: Record<string, string | number> = { state }
    if (labels.length > 0) params.labels = labels.join(',')
    if (milestone !== undefined) params.milestone = milestone
    const items = await paginate<unknown>(path, params, requestOptions(this.options))
    const where: Place = { status: 200, method: 'GET', path }
    const issues: Issue[] = []
    for (const item of items) {
      if (isObject(item) && Object.hasOwn(item, 'pull_request')) continue
      issues.push(toIssue(item, where))
    }
    return issues
  }

  async getIssue(number: number): Promise<Issue> {
    const n = checkNumber('getIssue', number)
    return readIssue(this.repo, this.options, n)
  }

  async createIssue(input: NewIssue): Promise<Issue> {
    const given: unknown = input
    if (!isObject(given)) throw new TypeError(CREATE.input)
    const t = readOwn(given, 'title')
    if (t.threw || !t.given || !isTitle(t.value)) throw new TypeError(CREATE.title)
    const b = readOwn(given, 'body')
    if (b.threw || !b.given || typeof b.value !== 'string') throw new TypeError(CREATE.body)
    const body: Record<string, unknown> = { title: t.value, body: b.value }
    const l = readOwn(given, 'labels')
    if (l.threw) throw new TypeError(CREATE.labels)
    if (l.given) {
      const names = readNames(l.value, false)
      if (names === null) throw new TypeError(CREATE.labels)
      body.labels = names
    }
    const m = readOwn(given, 'milestone')
    if (m.threw || (m.given && !isNumber(m.value))) throw new TypeError(CREATE.milestone)
    if (m.given) body.milestone = m.value

    const path = issuesPath(this.repo)
    const answer = await request<unknown>('POST', path, body, requestOptions(this.options))
    return toIssue(answer.data, { status: answer.status, method: 'POST', path })
  }

  async updateIssue(
    number: number,
    fields: IssueFields,
    options?: UpdateIssueOptions,
  ): Promise<Issue> {
    const n = checkNumber('updateIssue', number)
    const given: unknown = fields
    if (!isObject(given)) throw new TypeError(UPDATE.fields)
    const body: Record<string, unknown> = {}
    const t = readOwn(given, 'title')
    if (t.threw || (t.given && !isTitle(t.value))) throw new TypeError(UPDATE.title)
    if (t.given) body.title = t.value
    const b = readOwn(given, 'body')
    if (b.threw || (b.given && typeof b.value !== 'string')) throw new TypeError(UPDATE.body)
    if (b.given) body.body = b.value
    const l = readOwn(given, 'labels')
    if (l.threw) throw new TypeError(UPDATE.labels)
    if (l.given) {
      const names = readNames(l.value, false)
      if (names === null) throw new TypeError(UPDATE.labels)
      body.labels = names
    }
    const m = readOwn(given, 'milestone')
    if (m.threw || (m.given && m.value !== null && !isNumber(m.value))) {
      throw new TypeError(UPDATE.milestone)
    }
    if (m.given) body.milestone = m.value
    if (!t.given && !b.given && !l.given && !m.given) throw new TypeError(UPDATE.none)

    const opts: unknown = options
    let force = false
    if (opts !== undefined) {
      if (!isObject(opts)) throw new TypeError(UPDATE.options)
      const f = readOwn(opts, 'force')
      if (f.threw || (f.given && typeof f.value !== 'boolean')) throw new TypeError(UPDATE.force)
      if (f.given) force = f.value as boolean
    }

    if ((t.given || b.given) && !force) {
      const login = Object.hasOwn(this.options, 'login') ? this.options.login : undefined
      if (login === undefined) {
        throw new HydraError(
          'USAGE',
          `updateIssue: HydraLoop does not know its own login, so it does not change the title or body of #${n}.`,
        )
      }
      const issue = await readIssue(this.repo, this.options, n)
      if (issue.author === '' || foldAscii(issue.author) !== foldAscii(login)) {
        throw new HydraError(
          'USAGE',
          `updateIssue: #${n} was written by another user, and HydraLoop never edits issue text it did not write.`,
        )
      }
    }

    const path = `${issuesPath(this.repo)}/${n}`
    const answer = await request<unknown>('PATCH', path, body, requestOptions(this.options))
    return toIssue(answer.data, { status: answer.status, method: 'PATCH', path })
  }

  async closeIssue(number: number, reason?: CloseReason): Promise<Issue> {
    const n = checkNumber('closeIssue', number)
    const why: unknown = reason === undefined ? 'completed' : reason
    if (why !== 'completed' && why !== 'not_planned') throw new TypeError(CLOSE_REASON)
    const path = `${issuesPath(this.repo)}/${n}`
    const answer = await request<unknown>(
      'PATCH',
      path,
      { state: 'closed', state_reason: why },
      requestOptions(this.options),
    )
    return toIssue(answer.data, { status: answer.status, method: 'PATCH', path })
  }

  async addLabels(number: number, names: readonly string[]): Promise<void> {
    const n = checkNumber('addLabels', number)
    const list = readNames(names, false)
    if (list === null) throw new TypeError(ADD_NAMES)
    if (list.length === 0) return
    const path = `${issuesPath(this.repo)}/${n}/labels`
    await request<unknown>(
      'POST',
      path,
      { labels: list },
      { ...requestOptions(this.options), idempotent: true },
    )
  }

  async removeLabel(number: number, name: string): Promise<void> {
    const n = checkNumber('removeLabel', number)
    const segment = labelSegment(name)
    if (segment === null) throw new TypeError(REMOVE_NAME)
    const path = `${issuesPath(this.repo)}/${n}/labels/${segment}`
    try {
      await request<unknown>('DELETE', path, undefined, requestOptions(this.options))
    } catch (err) {
      if (err instanceof GitHubApiError && err.status === 404) return
      throw err
    }
  }

  async listRepoLabels(): Promise<Label[]> {
    return listLabels(this.repo, this.options)
  }

  async ensureLabels(set: readonly Label[]): Promise<string[]> {
    const wanted = readLabelSet(set)
    if (wanted.length === 0) return []
    const there = new Set<string>()
    for (const label of await listLabels(this.repo, this.options)) there.add(foldAscii(label.name))
    const path = labelsPath(this.repo)
    const created: string[] = []
    for (const label of wanted) {
      const key = foldAscii(label.name)
      if (there.has(key)) continue
      there.add(key)
      await request<unknown>(
        'POST',
        path,
        { name: label.name, color: label.color, description: label.description },
        requestOptions(this.options),
      )
      created.push(label.name)
    }
    return created
  }

  async openPullRequest(input: NewPullRequest): Promise<PullRequest> {
    const given: unknown = input
    if (!readObject(given)) throw new TypeError(OPEN.input)
    const h = readOwn(given, 'head')
    if (h.threw || !h.given || !isBranch(h.value)) throw new TypeError(OPEN.head)
    const b = readOwn(given, 'base')
    if (b.threw || !b.given || !isBranch(b.value)) throw new TypeError(OPEN.base)
    const t = readOwn(given, 'title')
    if (t.threw || !t.given || !isTitle(t.value)) throw new TypeError(OPEN.title)
    const body = readOwn(given, 'body')
    if (body.threw || !body.given || typeof body.value !== 'string') {
      throw new TypeError(OPEN.body)
    }
    const d = readOwn(given, 'draft')
    if (d.threw || (d.given && typeof d.value !== 'boolean')) throw new TypeError(OPEN.draft)

    const path = pullsPath(this.repo)
    const answer = await request<unknown>(
      'POST',
      path,
      { title: t.value, head: h.value, base: b.value, body: body.value, draft: d.value === true },
      requestOptions(this.options),
    )
    return toPullRequest(answer.data, { status: answer.status, method: 'POST', path })
  }

  async getPullRequest(number: number): Promise<PullRequest> {
    const n = checkNumber('getPullRequest', number)
    const path = `${pullsPath(this.repo)}/${n}`
    const answer = await request<unknown>('GET', path, undefined, requestOptions(this.options))
    return toPullRequest(answer.data, { status: answer.status, method: 'GET', path })
  }

  async listPullRequests(query?: PullRequestQuery): Promise<PullRequest[]> {
    const given: unknown = query
    let state = 'open'
    let head: string | undefined
    if (given !== undefined) {
      if (!readObject(given)) throw new TypeError(LIST_PULLS.query)
      const s = readOwn(given, 'state')
      if (s.threw) throw new TypeError(LIST_PULLS.state)
      if (s.given) {
        if (s.value !== 'open' && s.value !== 'closed' && s.value !== 'all') {
          throw new TypeError(LIST_PULLS.state)
        }
        state = s.value
      }
      const h = readOwn(given, 'head')
      if (h.threw || (h.given && !isBranch(h.value))) throw new TypeError(LIST_PULLS.head)
      if (h.given) head = h.value as string
    }

    const path = pullsPath(this.repo)
    const params: Record<string, string> = { state }
    if (head !== undefined) params.head = `${this.repo.owner}:${head}`
    const items = await paginate<unknown>(path, params, requestOptions(this.options))
    const where: Place = { status: 200, method: 'GET', path }
    return items.map((item) => toPullRequest(item, where))
  }

  async markReady(number: number): Promise<PullRequest> {
    const n = checkNumber('markReady', number)
    const path = `${pullsPath(this.repo)}/${n}`
    const answer = await request<unknown>(
      'PATCH',
      path,
      { draft: false },
      requestOptions(this.options),
    )
    const where: Place = { status: answer.status, method: 'PATCH', path }
    const pull = toPullRequest(answer.data, where)
    if (pull.draft) {
      throw answerError(
        `GitHub left #${n} a draft: the REST API cannot mark a pull request ready. Mark it ready on github.com.`,
        where,
      )
    }
    return pull
  }

  async mergePullRequest(number: number, options: MergeOptions): Promise<MergeResult> {
    const n = checkNumber('mergePullRequest', number)
    const given: unknown = options
    if (!readObject(given)) throw new TypeError(MERGE.options)
    const s = readOwn(given, 'sha')
    if (s.threw || !s.given || typeof s.value !== 'string' || !SHA.test(s.value)) {
      throw new TypeError(MERGE.sha)
    }
    const t = readOwn(given, 'title')
    if (t.threw || !t.given || !isTitle(t.value)) throw new TypeError(MERGE.title)
    const m = readOwn(given, 'method')
    if (m.threw) throw new TypeError(MERGE.method)
    let method = 'squash'
    if (m.given) {
      if (m.value !== 'merge' && m.value !== 'squash' && m.value !== 'rebase') {
        throw new TypeError(MERGE.method)
      }
      method = m.value
    }

    const path = `${pullsPath(this.repo)}/${n}/merge`
    let answer: GitHubResponse<unknown>
    try {
      answer = await request<unknown>(
        'PUT',
        path,
        { merge_method: method, commit_title: t.value, sha: s.value },
        { ...requestOptions(this.options), idempotent: false },
      )
    } catch (err) {
      if (err instanceof GitHubApiError && err.status !== null) {
        const why = Object.hasOwn(MERGE_REFUSED, err.status) ? MERGE_REFUSED[err.status] : undefined
        if (why !== undefined) {
          throw new GitHubApiError(`GitHub did not merge #${n}: ${why}. ${err.message}`, {
            status: err.status,
            method: err.method,
            path: err.path,
            tries: err.tries,
          })
        }
      }
      throw err
    }

    const where: Place = { status: answer.status, method: 'PUT', path }
    const data = answer.data
    const merged = isObject(data) ? field(data, 'merged') : undefined
    const sha = isObject(data) ? field(data, 'sha') : undefined
    if (typeof merged !== 'boolean' || typeof sha !== 'string') {
      throw answerError(`GitHub sent a merge answer HydraLoop cannot read for PUT ${path}.`, where)
    }
    if (!merged) throw answerError(`GitHub did not merge #${n}: it answered merged false.`, where)
    const result: MergeResult = { sha }
    return Object.freeze(result)
  }

  async listComments(number: number): Promise<Comment[]> {
    const n = checkNumber('listComments', number)
    const path = commentsPath(this.repo, n)
    const items = await paginate<unknown>(path, {}, requestOptions(this.options))
    const where: Place = { status: 200, method: 'GET', path }
    const keyed = items.map((item, index) => {
      const comment = toComment(item, where)
      return { time: Date.parse(comment.created_at), index, comment }
    })
    keyed.sort((a, b) => a.time - b.time || a.index - b.index)
    return keyed.map((k) => k.comment)
  }

  async createComment(number: number, body: string): Promise<Comment> {
    const n = checkNumber('createComment', number)
    if (!isTitle(body)) throw new TypeError(COMMENT.createBody)
    const path = commentsPath(this.repo, n)
    const answer = await request<unknown>('POST', path, { body }, requestOptions(this.options))
    return toComment(answer.data, { status: answer.status, method: 'POST', path })
  }

  async updateComment(id: number, body: string, options?: UpdateCommentOptions): Promise<Comment> {
    if (!isNumber(id)) throw new TypeError(COMMENT.id)
    if (!isTitle(body)) throw new TypeError(COMMENT.updateBody)
    const opts: unknown = options
    let force = false
    if (opts !== undefined) {
      if (!readObject(opts)) throw new TypeError(COMMENT.options)
      const f = readOwn(opts, 'force')
      if (f.threw || (f.given && typeof f.value !== 'boolean')) throw new TypeError(COMMENT.force)
      if (f.given) force = f.value as boolean
    }

    if (!force) {
      const login = Object.hasOwn(this.options, 'login') ? this.options.login : undefined
      if (login === undefined) {
        throw new HydraError(
          'USAGE',
          `updateComment: HydraLoop does not know its own login, so it does not change comment ${id}.`,
        )
      }
      const comment = await readComment(this.repo, this.options, id)
      if (comment.author === '' || foldAscii(comment.author) !== foldAscii(login)) {
        throw new HydraError(
          'USAGE',
          `updateComment: comment ${id} was written by another user, and HydraLoop never edits text it did not write.`,
        )
      }
    }

    const path = commentPath(this.repo, id)
    const answer = await request<unknown>('PATCH', path, { body }, requestOptions(this.options))
    return toComment(answer.data, { status: answer.status, method: 'PATCH', path })
  }

  /** What the blocked-by calls need: this repo, the request options and toIssue. */
  private dependencyContext(): DependencyContext {
    return { repo: this.repo, options: requestOptions(this.options), toIssue }
  }

  async listBlockedBy(number: number): Promise<Issue[]> {
    return listBlockedBy(this.dependencyContext(), number)
  }

  async freshBlockers(number: number): Promise<Issue[]> {
    return freshBlockers(this.dependencyContext(), number)
  }

  async addBlockedBy(number: number, blocker: number): Promise<void> {
    return addBlockedBy(this.dependencyContext(), number, blocker)
  }

  async removeBlockedBy(number: number, blocker: number): Promise<void> {
    return removeBlockedBy(this.dependencyContext(), number, blocker)
  }

  async getCiState(sha: string): Promise<CheckState> {
    return getCiState({ repo: this.repo, options: requestOptions(this.options) }, sha)
  }

  private milestoneContext(): MilestoneContext {
    return { repo: this.repo, options: requestOptions(this.options) }
  }

  async listMilestones(query?: MilestoneQuery): Promise<Milestone[]> {
    return listMilestones(this.milestoneContext(), query)
  }

  async currentMilestone(options?: CurrentMilestoneOptions): Promise<Milestone | null> {
    return currentMilestone(this.milestoneContext(), options)
  }

  async closeMilestone(number: number): Promise<Milestone> {
    return closeMilestone(this.milestoneContext(), number)
  }

  /**
   * The login HydraLoop writes as. The login option when the client has one, with nothing sent.
   * Else one GET /user. The 403 "Resource not accessible by integration" (a GitHub App
   * installation token) falls back to GITHUB_ACTOR in process.env. In GitHub Actions that is the
   * user who started the workflow, not the bot, so the answer is not proof of who wrote a text:
   * never pass it as the login option or compare authors with it. The first answer is cached on
   * the client; a failed lookup is not.
   */
  whoAmI(): Promise<string> {
    if (Object.hasOwn(this.options, 'login') && this.options.login !== undefined) {
      return Promise.resolve(this.options.login)
    }
    if (this.loginLookup !== null) return this.loginLookup
    const lookup = readLogin(this.options)
    this.loginLookup = lookup
    lookup.catch(() => {
      if (this.loginLookup === lookup) this.loginLookup = null
    })
    return lookup
  }
}
