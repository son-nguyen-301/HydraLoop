// The real GitHub client. The issue calls (HL-306) go through request and paginate and read
// this.repo and this.options. Each answer becomes an Issue through toIssue. The label calls still
// reject with INTERNAL and name HL-307; they leave out their parameters until that task adds them.
//
// The constructor checks nothing. createClient (client.ts) is the checked way in, so the core
// barrel does not export this class.

import { HydraError } from '../errors.js'
import type {
  ClientOptions,
  GitHubClient,
  IssueFields,
  IssueQuery,
  NewIssue,
  RepoRef,
  UpdateIssueOptions,
} from './client.js'
import { GitHubApiError, paginate, request } from './request.js'
import type { HttpMethod, RequestOptions } from './request.js'
import type { CloseReason, Issue, Label } from './types.js'

function notBuilt<T>(call: string, task: string): Promise<T> {
  return Promise.reject(
    new HydraError('INTERNAL', `GitHubClient.${call} is not built yet (${task}).`),
  )
}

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

  const labels: string[] = []
  if (rawLabels !== undefined) {
    if (!Array.isArray(rawLabels)) throw misfit(where)
    for (const item of rawLabels as unknown[]) {
      if (typeof item === 'string') {
        labels.push(item)
        continue
      }
      if (!isObject(item)) throw misfit(where)
      const name = field(item, 'name')
      if (typeof name !== 'string') throw misfit(where)
      labels.push(name)
    }
  }

  let milestone: number | null = null
  if (rawMilestone !== undefined && rawMilestone !== null) {
    if (!isObject(rawMilestone)) throw misfit(where)
    const n = field(rawMilestone, 'number')
    if (!isNumber(n)) throw misfit(where)
    milestone = n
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

export class RestGitHubClient implements GitHubClient {
  readonly repo: RepoRef
  readonly options: ClientOptions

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
      const login = this.options.login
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

  addLabels(): Promise<void> {
    return notBuilt('addLabels', 'HL-307')
  }

  removeLabel(): Promise<void> {
    return notBuilt('removeLabel', 'HL-307')
  }

  listRepoLabels(): Promise<Label[]> {
    return notBuilt('listRepoLabels', 'HL-307')
  }

  ensureLabels(): Promise<string[]> {
    return notBuilt('ensureLabels', 'HL-307')
  }
}
