// FakeGitHub: an in-memory GitHubClient for tests (HL-316). It keeps the rules of GitHub and of
// the real client that the core leans on, so a step tested here behaves the same on GitHub. It
// sends nothing and reads no token.
//
// Seed calls set state and log nothing. Each write call of GitHubClient logs { call, args } in
// writes when it starts. The clock moves only through advance. The CI of a sha is set by seedCi and
// read through ciStateOf, the real client's rule. The current sprint is picked by
// pickCurrentMilestone, the real client's rule.

import type {
  GitHubClient,
  IssueFields,
  CurrentMilestoneOptions,
  IssueQuery,
  MergeOptions,
  MilestoneQuery,
  NewIssue,
  NewPullRequest,
  PullRequestQuery,
  RepoRef,
  UpdateCommentOptions,
  UpdateIssueOptions,
} from '../../src/core/github/client.js'
import { HydraError } from '../../src/core/errors.js'
import { CI_SHA_MESSAGE, ciStateOf } from '../../src/core/github/ci.js'
import type { CiCheckRun, CiCommitStatus } from '../../src/core/github/ci.js'
import {
  checkMilestoneNumber,
  pickCurrentMilestone,
  readCurrentOptions,
  readMilestoneQuery,
} from '../../src/core/github/milestones.js'
import { GitHubApiError } from '../../src/core/github/request.js'
import type { HttpMethod } from '../../src/core/github/request.js'
import type {
  CheckState,
  CloseReason,
  Comment,
  Issue,
  IssueState,
  Label,
  MergeResult,
  Milestone,
  PullRequest,
} from '../../src/core/github/types.js'

/** The CI of one commit, for seedCi. */
export interface SeedCi {
  readonly check_runs?: readonly CiCheckRun[]
  readonly statuses?: readonly CiCommitStatus[]
}

/** A sha as the real client takes it: 40 lower-case hex digits. */
const SHA = /^[0-9a-f]{40}$/

function checkSha(value: unknown): string {
  if (typeof value !== 'string' || !SHA.test(value)) throw new TypeError(CI_SHA_MESSAGE)
  return value
}

export interface FakeGitHubOptions {
  /** owner/name. Default: test-owner/test-repo. */
  readonly repo?: string
  /** The bot's own login, as the real client's login option. The guards use it. Default: none. */
  readonly login?: string
  /** The clock's start, an ISO UTC time. Default: 2026-12-11T10:00:00Z. */
  readonly start?: string
}

/** The 14 write calls of GitHubClient. */
export type WriteCall =
  | 'createIssue'
  | 'updateIssue'
  | 'closeIssue'
  | 'addLabels'
  | 'removeLabel'
  | 'ensureLabels'
  | 'openPullRequest'
  | 'markReady'
  | 'mergePullRequest'
  | 'createComment'
  | 'updateComment'
  | 'addBlockedBy'
  | 'removeBlockedBy'
  | 'closeMilestone'

export interface WriteEntry {
  readonly call: WriteCall
  /** A frozen deep copy of the arguments as given; trailing ones left out or undefined are not in it. */
  readonly args: readonly unknown[]
}

/** GitHub's issue_dependencies_summary counts for one issue. */
export interface BlockedBySummary {
  /** The open blockers. */
  readonly blocked_by: number
  /** Every blocker, open or closed. */
  readonly total_blocked_by: number
}

export interface SeedIssue {
  readonly title: string
  readonly body?: string
  readonly state?: IssueState
  /** Default: the repo owner. */
  readonly author?: string
  readonly labels?: readonly string[]
  readonly milestone?: number | null
}

export interface SeedPullRequest {
  readonly title: string
  readonly head: string
  /** Default: main. */
  readonly base?: string
  readonly body?: string
  readonly draft?: boolean
  /** Default: open, or closed when merged. */
  readonly state?: IssueState
  /** A merged PR is closed, with merged_at from the clock. */
  readonly merged?: boolean
  /** Default: the repo owner. */
  readonly author?: string
  readonly labels?: readonly string[]
  /** Default: a made-up sha. */
  readonly head_sha?: string
  /** Default: true. */
  readonly mergeable?: boolean | null
  /** Default: clean, or draft for a draft. */
  readonly mergeable_state?: string
}

export interface SeedMilestone {
  readonly title: string
  /** Default: open. */
  readonly state?: IssueState
  /** An ISO UTC time. Default: null. */
  readonly due_on?: string | null
}

export interface SeedComment {
  readonly body: string
  /** Default: the repo owner. */
  readonly author?: string
  /** Default: the clock. */
  readonly created_at?: string
}

const DEFAULT_REPO = 'test-owner/test-repo'
const DEFAULT_START = '2026-12-11T10:00:00Z'
/** The author of what the fake creates when it has no login. */
const NO_LOGIN_AUTHOR = 'test-bot'
/** GitHub's color for a label made by adding it to an issue. */
const DEFAULT_LABEL_COLOR = 'ededed'
const ID_BASE = 1_000_000
/** The query paginate puts on the first page it reads. */
const PAGE_QUERY = '?per_page=100'
const FIRST_COMMENT_ID = 2_000_001

interface Item {
  readonly kind: 'issue' | 'pr'
  readonly number: number
  title: string
  body: string
  state: IssueState
  readonly author: string
  labels: string[]
  milestone: number | null
  // PR fields; unused for an issue.
  readonly head_ref: string
  readonly head_sha: string
  readonly base_ref: string
  draft: boolean
  merged_at: string | null
  readonly mergeable: boolean | null
  readonly mergeable_state: string
}

interface StoredComment {
  readonly id: number
  readonly number: number
  readonly author: string
  body: string
  readonly created_at: string
  updated_at: string
  /** The order made, for equal times. */
  readonly order: number
}

/** A login or label name with only A-Z made a-z (D-039). */
function fold(text: string): string {
  return text.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32))
}

/** The time as ISO UTC with no milliseconds. */
function iso(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

function isNumber(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 1
}

function checkNumber(call: string, value: unknown, what = 'number'): number {
  if (!isNumber(value)) throw new TypeError(`${call}: ${what} must be a whole number of 1 or more`)
  return value
}

function apiError(status: number, text: string, method: HttpMethod, path: string): GitHubApiError {
  return new GitHubApiError(`GitHub answered ${status} to ${method} ${path}: ${text}.`, {
    status,
    method,
    path,
    tries: 1,
  })
}

function notFound(method: HttpMethod, path: string): GitHubApiError {
  return apiError(404, 'Not Found', method, path)
}

function invalid(method: HttpMethod, path: string): GitHubApiError {
  return apiError(422, 'Validation Failed', method, path)
}

/** Freezes a value and every object inside it. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key])
  }
  return value
}

/** An own key of an object the caller gave, or undefined. */
function own(object: unknown, key: string): unknown {
  if (typeof object !== 'object' || object === null) return undefined
  return Object.hasOwn(object, key) ? (object as Record<string, unknown>)[key] : undefined
}

export class FakeGitHub implements GitHubClient {
  readonly repo: RepoRef
  private readonly login: string | undefined
  private clock: number
  private readonly items = new Map<number, Item>()
  private readonly comments = new Map<number, StoredComment>()
  private readonly repoLabels: Label[] = []
  /** Issue number to its blocker numbers, in link order. */
  private readonly blockers = new Map<number, number[]>()
  /** A sha to its seeded check runs and statuses. */
  private readonly ci = new Map<
    string,
    { runs: readonly CiCheckRun[]; statuses: readonly CiCommitStatus[] }
  >()
  private nextNumber = 1
  private readonly milestones = new Map<
    number,
    { readonly title: string; state: IssueState; readonly due_on: string | null }
  >()
  private nextMilestone = 1
  private nextCommentId = FIRST_COMMENT_ID
  private commentOrder = 0
  private shaCount = 0
  private readonly log: WriteEntry[] = []

  constructor(options: FakeGitHubOptions = {}) {
    const repo = options.repo ?? DEFAULT_REPO
    const slash = repo.indexOf('/')
    if (slash < 1 || slash === repo.length - 1 || repo.indexOf('/', slash + 1) !== -1) {
      throw new TypeError('FakeGitHub: repo must be owner/name')
    }
    this.repo = Object.freeze({ owner: repo.slice(0, slash), name: repo.slice(slash + 1) })
    this.login = options.login
    const start = Date.parse(options.start ?? DEFAULT_START)
    if (!Number.isFinite(start)) throw new TypeError('FakeGitHub: start must be an ISO UTC time')
    this.clock = start
  }

  // The clock.

  /** The clock in ms since the epoch. An arrow field, so it works unbound: { now: fake.now }. */
  readonly now = (): number => this.clock

  /** Moves the clock forward by ms, a finite number of 0 or more. */
  advance(ms: number): void {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) {
      throw new TypeError('advance: ms must be a finite number of 0 or more')
    }
    this.clock += ms
  }

  // Fake-only reads.

  /** Every write call so far, oldest first. Frozen. */
  get writes(): readonly WriteEntry[] {
    return Object.freeze([...this.log])
  }

  /** GitHub's blocked-by counts for issue n: total_blocked_by every blocker, blocked_by the open ones. */
  blockedBySummary(number: number): BlockedBySummary {
    if (!this.items.has(number)) throw new Error(`blockedBySummary: no issue #${number}`)
    const list = this.blockers.get(number) ?? []
    const open = list.filter((b) => this.items.get(b)?.state === 'open').length
    return Object.freeze({ blocked_by: open, total_blocked_by: list.length })
  }

  // Seed calls: set state, log nothing.

  seedIssue(input: SeedIssue): Issue {
    if (typeof input.title !== 'string') throw new TypeError('seedIssue: title is required')
    const item = this.newItem('issue', {
      title: input.title,
      body: input.body ?? '',
      state: input.state ?? 'open',
      author: input.author ?? this.repo.owner,
      milestone: input.milestone ?? null,
    })
    this.addItemLabels(item, input.labels ?? [])
    return this.toIssue(item)
  }

  seedPullRequest(input: SeedPullRequest): PullRequest {
    if (typeof input.title !== 'string' || typeof input.head !== 'string') {
      throw new TypeError('seedPullRequest: title and head are required')
    }
    const merged = input.merged === true
    if (merged && input.state === 'open') {
      throw new TypeError('seedPullRequest: a merged PR must be closed')
    }
    const draft = input.draft === true
    const item = this.newItem('pr', {
      title: input.title,
      body: input.body ?? '',
      state: merged ? 'closed' : (input.state ?? 'open'),
      author: input.author ?? this.repo.owner,
      milestone: null,
      head_ref: input.head,
      head_sha: input.head_sha ?? this.madeUpSha(),
      base_ref: input.base ?? 'main',
      draft,
      merged_at: merged ? iso(this.clock) : null,
      mergeable: input.mergeable === undefined ? true : input.mergeable,
      mergeable_state: input.mergeable_state ?? (draft ? 'draft' : 'clean'),
    })
    this.addItemLabels(item, input.labels ?? [])
    return this.toPullRequest(item, false)
  }

  seedComment(number: number, input: SeedComment): Comment {
    if (!this.items.has(number)) throw new Error(`seedComment: no issue or PR #${number}`)
    if (typeof input.body !== 'string') throw new TypeError('seedComment: body is required')
    const time = input.created_at ?? iso(this.clock)
    return this.toComment(
      this.newComment(number, input.author ?? this.repo.owner, input.body, time),
    )
  }

  seedLabel(label: Label): void {
    if (this.findLabel(label.name) !== undefined) return
    this.repoLabels.push({ name: label.name, color: label.color, description: label.description })
  }

  seedBlockedBy(number: number, blocker: number): void {
    if (!this.items.has(number) || !this.items.has(blocker) || number === blocker) {
      throw new Error(`seedBlockedBy: cannot link #${blocker} to #${number}`)
    }
    this.link(number, blocker)
  }

  /** Numbers count up from 1, apart from issue numbers. The counts come from the issues and PRs. */
  seedMilestone(input: SeedMilestone): Milestone {
    if (typeof input.title !== 'string') throw new TypeError('seedMilestone: title is required')
    const due = input.due_on ?? null
    if (due !== null && !Number.isFinite(Date.parse(due))) {
      throw new TypeError('seedMilestone: due_on must be an ISO UTC time or null')
    }
    const n = this.nextMilestone++
    this.milestones.set(n, { title: input.title, state: input.state ?? 'open', due_on: due })
    return this.toMilestone(n)
  }

  /** Sets the CI of commit sha, replacing an earlier seed. Keeps frozen copies. Logs nothing. */
  seedCi(sha: string, ci: SeedCi): void {
    const key = checkSha(sha)
    const runs = (ci.check_runs ?? []).map((r) =>
      Object.freeze({ name: r.name, status: r.status, conclusion: r.conclusion }),
    )
    const statuses = (ci.statuses ?? []).map((s) =>
      Object.freeze({ context: s.context, state: s.state }),
    )
    this.ci.set(key, { runs: Object.freeze(runs), statuses: Object.freeze(statuses) })
  }

  // Issues.

  listIssues(query?: IssueQuery): Promise<Issue[]> {
    return this.read(() => {
      const state = own(query, 'state') ?? 'open'
      if (state !== 'open' && state !== 'closed' && state !== 'all') {
        throw new TypeError('listIssues: query.state must be open, closed or all')
      }
      const labels = (own(query, 'labels') as readonly string[] | undefined) ?? []
      const milestone = own(query, 'milestone') as number | undefined
      const wanted = labels.map(fold)
      const out: Issue[] = []
      for (const item of this.newestFirst()) {
        if (item.kind !== 'issue') continue
        if (state !== 'all' && item.state !== state) continue
        const has = new Set(item.labels.map(fold))
        if (!wanted.every((name) => has.has(name))) continue
        if (milestone !== undefined && item.milestone !== milestone) continue
        out.push(this.toIssue(item))
      }
      return out
    })
  }

  getIssue(number: number): Promise<Issue> {
    return this.read(() => {
      const n = checkNumber('getIssue', number)
      return this.toIssue(this.item(n, 'GET', this.issuePath(n)))
    })
  }

  createIssue(input: NewIssue): Promise<Issue> {
    return this.write('createIssue', [input], () => {
      const item = this.newItem('issue', {
        title: input.title,
        body: input.body,
        state: 'open',
        author: this.writer(),
        milestone: input.milestone ?? null,
      })
      this.addItemLabels(item, input.labels ?? [])
      return this.toIssue(item)
    })
  }

  updateIssue(number: number, fields: IssueFields, options?: UpdateIssueOptions): Promise<Issue> {
    return this.write('updateIssue', [number, fields, options], () => {
      const n = checkNumber('updateIssue', number)
      const title = own(fields, 'title') as string | undefined
      const body = own(fields, 'body') as string | undefined
      const labels = own(fields, 'labels') as readonly string[] | undefined
      const milestone = own(fields, 'milestone') as number | null | undefined
      if (
        title === undefined &&
        body === undefined &&
        labels === undefined &&
        milestone === undefined
      ) {
        throw new TypeError('updateIssue: fields must change the title, body, labels or milestone')
      }
      const force = own(options, 'force') === true
      if ((title !== undefined || body !== undefined) && !force) {
        if (this.login === undefined) {
          throw new HydraError(
            'USAGE',
            `updateIssue: HydraLoop does not know its own login, so it does not change the title or body of #${n}.`,
          )
        }
        const read = this.item(n, 'GET', this.issuePath(n))
        if (read.author === '' || fold(read.author) !== fold(this.login)) {
          throw new HydraError(
            'USAGE',
            `updateIssue: #${n} was written by another user, and HydraLoop never edits issue text it did not write.`,
          )
        }
      }
      const item = this.item(n, 'PATCH', this.issuePath(n))
      if (title !== undefined) item.title = title
      if (body !== undefined) item.body = body
      if (labels !== undefined) {
        item.labels = []
        this.addItemLabels(item, labels)
      }
      if (milestone !== undefined) item.milestone = milestone
      return this.toIssue(item)
    })
  }

  closeIssue(number: number, reason?: CloseReason): Promise<Issue> {
    return this.write('closeIssue', [number, reason], () => {
      const n = checkNumber('closeIssue', number)
      const why: unknown = reason ?? 'completed'
      if (why !== 'completed' && why !== 'not_planned') {
        throw new TypeError('closeIssue: reason must be completed or not_planned')
      }
      const item = this.item(n, 'PATCH', this.issuePath(n))
      item.state = 'closed'
      return this.toIssue(item)
    })
  }

  // Labels.

  addLabels(number: number, names: readonly string[]): Promise<void> {
    return this.write('addLabels', [number, names], () => {
      const n = checkNumber('addLabels', number)
      const item = this.item(n, 'POST', `${this.issuePath(n)}/labels`)
      this.addItemLabels(item, names)
    })
  }

  removeLabel(number: number, name: string): Promise<void> {
    return this.write('removeLabel', [number, name], () => {
      const n = checkNumber('removeLabel', number)
      const item = this.items.get(n)
      if (item === undefined) return
      const key = fold(name)
      item.labels = item.labels.filter((label) => fold(label) !== key)
    })
  }

  listRepoLabels(): Promise<Label[]> {
    return this.read(() => this.repoLabels.map((label) => Object.freeze({ ...label })))
  }

  ensureLabels(set: readonly Label[]): Promise<string[]> {
    return this.write('ensureLabels', [set], () => {
      const created: string[] = []
      for (const label of set) {
        if (this.findLabel(label.name) !== undefined) continue
        this.repoLabels.push({
          name: label.name,
          color: label.color,
          description: label.description,
        })
        created.push(label.name)
      }
      return created
    })
  }

  // Pull requests.

  openPullRequest(input: NewPullRequest): Promise<PullRequest> {
    return this.write('openPullRequest', [input], () => {
      for (const item of this.items.values()) {
        if (
          item.kind === 'pr' &&
          item.state === 'open' &&
          item.head_ref === input.head &&
          item.base_ref === input.base
        ) {
          throw invalid('POST', this.pullsPath())
        }
      }
      const draft = input.draft === true
      const item = this.newItem('pr', {
        title: input.title,
        body: input.body,
        state: 'open',
        author: this.writer(),
        milestone: null,
        head_ref: input.head,
        head_sha: this.madeUpSha(),
        base_ref: input.base,
        draft,
        merged_at: null,
        mergeable: true,
        mergeable_state: draft ? 'draft' : 'clean',
      })
      return this.toPullRequest(item, false)
    })
  }

  getPullRequest(number: number): Promise<PullRequest> {
    return this.read(() => {
      const n = checkNumber('getPullRequest', number)
      return this.toPullRequest(this.pull(n, 'GET', `${this.pullsPath()}/${n}`), false)
    })
  }

  listPullRequests(query?: PullRequestQuery): Promise<PullRequest[]> {
    return this.read(() => {
      const state = own(query, 'state') ?? 'open'
      if (state !== 'open' && state !== 'closed' && state !== 'all') {
        throw new TypeError('listPullRequests: query.state must be open, closed or all')
      }
      const head = own(query, 'head') as string | undefined
      const out: PullRequest[] = []
      for (const item of this.newestFirst()) {
        if (item.kind !== 'pr') continue
        if (state !== 'all' && item.state !== state) continue
        if (head !== undefined && item.head_ref !== head) continue
        out.push(this.toPullRequest(item, true))
      }
      return out
    })
  }

  markReady(number: number): Promise<PullRequest> {
    return this.write('markReady', [number], () => {
      const n = checkNumber('markReady', number)
      const path = `${this.pullsPath()}/${n}`
      const item = this.pull(n, 'PATCH', path)
      if (item.draft) {
        throw new GitHubApiError(
          `GitHub left #${n} a draft: the REST API cannot mark a pull request ready. Mark it ready on github.com.`,
          { status: 200, method: 'PATCH', path, tries: 0 },
        )
      }
      return this.toPullRequest(item, false)
    })
  }

  mergePullRequest(number: number, options: MergeOptions): Promise<MergeResult> {
    return this.write('mergePullRequest', [number, options], () => {
      const n = checkNumber('mergePullRequest', number)
      const method = own(options, 'method') ?? 'squash'
      if (method !== 'merge' && method !== 'squash' && method !== 'rebase') {
        throw new TypeError('mergePullRequest: options.method must be merge, squash or rebase')
      }
      const path = `${this.pullsPath()}/${n}/merge`
      const item = this.pull(n, 'PUT', path)
      if (item.state !== 'open' || item.draft || item.mergeable === false) {
        const cause = apiError(405, 'Pull Request is not mergeable', 'PUT', path)
        throw new GitHubApiError(
          `GitHub did not merge #${n}: it is not mergeable. ${cause.message}`,
          {
            status: 405,
            method: 'PUT',
            path,
            tries: 1,
          },
        )
      }
      if (own(options, 'sha') !== item.head_sha) {
        const cause = apiError(
          409,
          'Head branch was modified. Review and try the merge again',
          'PUT',
          path,
        )
        throw new GitHubApiError(
          `GitHub did not merge #${n}: the head changed since the check. ${cause.message}`,
          { status: 409, method: 'PUT', path, tries: 1 },
        )
      }
      item.state = 'closed'
      item.merged_at = iso(this.clock)
      return Object.freeze({ sha: this.madeUpSha() })
    })
  }

  // Comments.

  listComments(number: number): Promise<Comment[]> {
    return this.read(() => {
      const n = checkNumber('listComments', number)
      this.item(n, 'GET', `${this.issuePath(n)}/comments${PAGE_QUERY}`)
      const list = [...this.comments.values()].filter((c) => c.number === n)
      list.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.order - b.order)
      return list.map((c) => this.toComment(c))
    })
  }

  createComment(number: number, body: string): Promise<Comment> {
    return this.write('createComment', [number, body], () => {
      const n = checkNumber('createComment', number)
      this.item(n, 'POST', `${this.issuePath(n)}/comments`)
      return this.toComment(this.newComment(n, this.writer(), body, iso(this.clock)))
    })
  }

  updateComment(id: number, body: string, options?: UpdateCommentOptions): Promise<Comment> {
    return this.write('updateComment', [id, body, options], () => {
      const i = checkNumber('updateComment', id, 'id')
      const path = `${this.issuesPath()}/comments/${i}`
      if (own(options, 'force') !== true) {
        if (this.login === undefined) {
          throw new HydraError(
            'USAGE',
            `updateComment: HydraLoop does not know its own login, so it does not change comment ${i}.`,
          )
        }
        const read = this.comments.get(i)
        if (read === undefined) throw notFound('GET', path)
        if (read.author === '' || fold(read.author) !== fold(this.login)) {
          throw new HydraError(
            'USAGE',
            `updateComment: comment ${i} was written by another user, and HydraLoop never edits text it did not write.`,
          )
        }
      }
      const comment = this.comments.get(i)
      if (comment === undefined) throw notFound('PATCH', path)
      comment.body = body
      comment.updated_at = iso(this.clock)
      return this.toComment(comment)
    })
  }

  // Blocked-by.

  listBlockedBy(number: number): Promise<Issue[]> {
    return this.read(() => {
      const n = checkNumber('listBlockedBy', number)
      this.item(n, 'GET', `${this.blockedByPath(n)}${PAGE_QUERY}`)
      return (this.blockers.get(n) ?? []).map((b) => this.toIssue(this.items.get(b) as Item))
    })
  }

  /** The open blockers of issue n, from its links, in link order. A read: it logs nothing. */
  freshBlockers(number: number): Promise<Issue[]> {
    return this.read(() => {
      const n = checkNumber('freshBlockers', number)
      this.item(n, 'GET', `${this.blockedByPath(n)}${PAGE_QUERY}`)
      return (this.blockers.get(n) ?? [])
        .map((b) => this.items.get(b) as Item)
        .filter((item) => item.state === 'open')
        .map((item) => this.toIssue(item))
    })
  }

  addBlockedBy(number: number, blocker: number): Promise<void> {
    return this.write('addBlockedBy', [number, blocker], () => {
      const n = checkNumber('addBlockedBy', number)
      const b = checkNumber('addBlockedBy', blocker, 'blocker')
      this.item(b, 'GET', this.issuePath(b))
      const path = this.blockedByPath(n)
      this.item(n, 'POST', path)
      if (n === b) throw invalid('POST', path)
      this.link(n, b)
    })
  }

  removeBlockedBy(number: number, blocker: number): Promise<void> {
    return this.write('removeBlockedBy', [number, blocker], () => {
      const n = checkNumber('removeBlockedBy', number)
      const b = checkNumber('removeBlockedBy', blocker, 'blocker')
      this.item(b, 'GET', this.issuePath(b))
      this.item(n, 'GET', `${this.blockedByPath(n)}${PAGE_QUERY}`)
      const list = this.blockers.get(n)
      if (list === undefined) return
      const at = list.indexOf(b)
      if (at !== -1) list.splice(at, 1)
    })
  }
  /** The login the fake writes as: its login option, or test-bot. A read: it logs nothing. */
  whoAmI(): Promise<string> {
    return this.read(() => this.writer())
  }

  /** ciStateOf of the seeded CI of sha, or none with no seed. A read: it logs nothing. */
  getCiState(sha: string): Promise<CheckState> {
    return this.read(() => {
      const seeded = this.ci.get(checkSha(sha))
      return ciStateOf(seeded?.runs ?? [], seeded?.statuses ?? [])
    })
  }

  // Milestones.

  /** The milestones of the state (default open), in number order. A read: it logs nothing. */
  listMilestones(query?: MilestoneQuery): Promise<Milestone[]> {
    return this.read(() => {
      const state = readMilestoneQuery(query)
      const out: Milestone[] = []
      for (const [n, m] of this.milestones) {
        if (state === 'all' || m.state === state) out.push(this.toMilestone(n))
      }
      return out
    })
  }

  /** pickCurrentMilestone of the open milestones at the fake's clock. A read: it logs nothing. */
  currentMilestone(options?: CurrentMilestoneOptions): Promise<Milestone | null> {
    return this.read(() => {
      const timeZone = readCurrentOptions(options)
      const open: Milestone[] = []
      for (const [n, m] of this.milestones) if (m.state === 'open') open.push(this.toMilestone(n))
      return pickCurrentMilestone(open, this.clock, timeZone)
    })
  }

  /** Sets the state to closed; a closed one is given again. An unknown number is a 404. */
  closeMilestone(number: number): Promise<Milestone> {
    return this.write('closeMilestone', [number], () => {
      const n = checkMilestoneNumber(number)
      const m = this.milestones.get(n)
      if (m === undefined) {
        throw notFound('PATCH', `/repos/${this.repo.owner}/${this.repo.name}/milestones/${n}`)
      }
      m.state = 'closed'
      return this.toMilestone(n)
    })
  }

  // Helpers.

  /** Milestone n as the client gives it, with counts from the issues and PRs in it. Frozen. */
  private toMilestone(n: number): Milestone {
    const m = this.milestones.get(n)
    if (m === undefined) throw new Error(`toMilestone: no milestone #${n}`)
    let open = 0
    let closed = 0
    for (const item of this.items.values()) {
      if (item.milestone !== n) continue
      if (item.state === 'open') open++
      else closed++
    }
    return Object.freeze({
      number: n,
      title: m.title,
      state: m.state,
      due_on: m.due_on,
      open_issues: open,
      closed_issues: closed,
    })
  }

  /** Logs a write call at once, then runs body; a throw becomes a rejection. */
  private write<T>(call: WriteCall, args: unknown[], body: () => T): Promise<T> {
    return new Promise((resolve) => {
      const given = [...args]
      while (given.length > 0 && given[given.length - 1] === undefined) given.pop()
      this.log.push(Object.freeze({ call, args: deepFreeze(structuredClone(given)) }))
      resolve(body())
    })
  }

  /** Runs body; a throw becomes a rejection. */
  private read<T>(body: () => T): Promise<T> {
    return new Promise((resolve) => resolve(body()))
  }

  /** The author of what the fake creates. */
  private writer(): string {
    return this.login ?? NO_LOGIN_AUTHOR
  }

  private issuesPath(): string {
    return `/repos/${this.repo.owner}/${this.repo.name}/issues`
  }

  private issuePath(n: number): string {
    return `${this.issuesPath()}/${n}`
  }

  private pullsPath(): string {
    return `/repos/${this.repo.owner}/${this.repo.name}/pulls`
  }

  private blockedByPath(n: number): string {
    return `${this.issuePath(n)}/dependencies/blocked_by`
  }

  /** The issue or PR n, or a 404 for method and path. */
  private item(n: number, method: HttpMethod, path: string): Item {
    const item = this.items.get(n)
    if (item === undefined) throw notFound(method, path)
    return item
  }

  /** The PR n, or a 404 for method and path when it is missing or an issue. */
  private pull(n: number, method: HttpMethod, path: string): Item {
    const item = this.items.get(n)
    if (item === undefined || item.kind !== 'pr') throw notFound(method, path)
    return item
  }

  private newestFirst(): Item[] {
    return [...this.items.values()].sort((a, b) => b.number - a.number)
  }

  private newItem(
    kind: 'issue' | 'pr',
    fields: Pick<Item, 'title' | 'body' | 'state' | 'author' | 'milestone'> &
      Partial<
        Pick<
          Item,
          | 'head_ref'
          | 'head_sha'
          | 'base_ref'
          | 'draft'
          | 'merged_at'
          | 'mergeable'
          | 'mergeable_state'
        >
      >,
  ): Item {
    const item: Item = {
      kind,
      number: this.nextNumber,
      labels: [],
      head_ref: '',
      head_sha: '',
      base_ref: '',
      draft: false,
      merged_at: null,
      mergeable: null,
      mergeable_state: '',
      ...fields,
    }
    this.nextNumber += 1
    this.items.set(item.number, item)
    return item
  }

  private newComment(number: number, author: string, body: string, time: string): StoredComment {
    const comment: StoredComment = {
      id: this.nextCommentId,
      number,
      author,
      body,
      created_at: time,
      updated_at: time,
      order: this.commentOrder,
    }
    this.nextCommentId += 1
    this.commentOrder += 1
    this.comments.set(comment.id, comment)
    return comment
  }

  private madeUpSha(): string {
    this.shaCount += 1
    return this.shaCount.toString(16).padStart(40, '0')
  }

  private findLabel(name: string): Label | undefined {
    const key = fold(name)
    return this.repoLabels.find((label) => fold(label.name) === key)
  }

  /** Adds each name to the item as the repo label's name; a label the repo lacks is added to it. */
  private addItemLabels(item: Item, names: readonly string[]): void {
    for (const name of names) {
      let label = this.findLabel(name)
      if (label === undefined) {
        label = { name, color: DEFAULT_LABEL_COLOR, description: '' }
        this.repoLabels.push(label)
      }
      const key = fold(label.name)
      if (!item.labels.some((l) => fold(l) === key)) item.labels.push(label.name)
    }
  }

  private link(number: number, blocker: number): void {
    const list = this.blockers.get(number) ?? []
    if (!list.includes(blocker)) list.push(blocker)
    this.blockers.set(number, list)
  }

  private toIssue(item: Item): Issue {
    return Object.freeze({
      id: ID_BASE + item.number,
      number: item.number,
      title: item.title,
      body: item.body,
      state: item.state,
      author: item.author,
      labels: Object.freeze([...item.labels]),
      milestone: item.milestone,
      total_blocked_by: item.kind === 'pr' ? null : (this.blockers.get(item.number) ?? []).length,
    })
  }

  private toPullRequest(item: Item, fromList: boolean): PullRequest {
    return Object.freeze({
      number: item.number,
      title: item.title,
      state: item.state,
      draft: item.draft,
      merged: item.merged_at !== null,
      merged_at: item.merged_at,
      head_ref: item.head_ref,
      head_sha: item.head_sha,
      base_ref: item.base_ref,
      labels: Object.freeze([...item.labels]),
      mergeable: fromList ? null : item.mergeable,
      mergeable_state: fromList ? '' : item.mergeable_state,
    })
  }

  private toComment(comment: StoredComment): Comment {
    return Object.freeze({
      id: comment.id,
      author: comment.author,
      body: comment.body,
      created_at: comment.created_at,
      updated_at: comment.updated_at,
    })
  }
}
