// The GitHubClient interface, the one way commands make their GitHub calls for one repo, and
// createClient, the checked way to build the real client. It has the issue and label calls of
// story 3.2, the PR, comment and CI calls of story 3.3 and the blocked-by and milestone calls of
// story 3.4.
//
// createClient reads no token and sends nothing. The first call that needs GitHub reads the token,
// through request.

import { repoName } from '../config/kinds.js'
import type { RepoConfig } from '../config/schema.js'
import type { RequestOptions } from './request.js'
import { RestGitHubClient } from './rest-client.js'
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
} from './types.js'

export interface RepoRef {
  readonly owner: string
  readonly name: string
}

export type IssueListState = IssueState | 'all'

export interface IssueQuery {
  /** Default: open. */
  readonly state?: IssueListState
  /** Only issues with every one of these labels. */
  readonly labels?: readonly string[]
  /** Only issues in this milestone number. */
  readonly milestone?: number
}

export interface NewIssue {
  readonly title: string
  readonly body: string
  readonly labels?: readonly string[]
  readonly milestone?: number
}

export interface IssueFields {
  readonly title?: string
  readonly body?: string
  /** Replaces every label on the issue. To add or remove one, use addLabels or removeLabel. */
  readonly labels?: readonly string[]
  /** null takes the issue out of its milestone. */
  readonly milestone?: number | null
}

export interface UpdateIssueOptions {
  /** Change the title or body of an issue another user wrote, or with no login known. Default: false. */
  readonly force?: boolean
}

export type PullRequestListState = IssueState | 'all'

export type MergeMethod = 'merge' | 'squash' | 'rebase'

export interface NewPullRequest {
  /** A branch of this repo, with no owner: prefix. */
  readonly head: string
  /** The branch to merge into. */
  readonly base: string
  readonly title: string
  readonly body: string
  /** Default: false. The REST API cannot mark a draft ready later. */
  readonly draft?: boolean
}

export interface PullRequestQuery {
  /** Default: open. */
  readonly state?: PullRequestListState
  /** Only PRs from this branch of this repo. Sent as head=<owner>:<head>. */
  readonly head?: string
}

export interface MergeOptions {
  /** The head sha the caller checked, 40 lower-case hex digits. GitHub refuses the merge when the head moved. */
  readonly sha: string
  /** The commit title. */
  readonly title: string
  /** Default: squash. */
  readonly method?: MergeMethod
}

export interface MilestoneQuery {
  /** Default: open. */
  readonly state?: IssueListState
}

export interface CurrentMilestoneOptions {
  /** The global config's timezone, which decides what today is. Default: UTC. */
  readonly timeZone?: string
}

export interface UpdateCommentOptions {
  /** Change a comment another user wrote, or with no login known. Default: false. */
  readonly force?: boolean
}

/** The request options the client passes on to request and paginate. */
export interface ClientOptions extends Pick<
  RequestOptions,
  'fetch' | 'sleep' | 'now' | 'token' | 'log'
> {
  /**
   * The bot's own login, for the updateIssue and updateComment guards. Default: none, and the
   * guards refuse every title, body or comment change.
   */
  readonly login?: string
}

/**
 * The GitHub calls the core makes, for one repo. The real client (RestGitHubClient) and the fake
 * (HL-316) both implement it. It has the issue and label calls of story 3.2, the PR, comment and
 * CI calls of story 3.3 and the blocked-by and milestone calls of story 3.4. A create, an update,
 * a close or a merge that failed with "may have gone through" may still have run: read the state
 * back before you try again.
 */
export interface GitHubClient {
  readonly repo: RepoRef
  /** Issues only: pull requests are dropped. */
  listIssues(query?: IssueQuery): Promise<Issue[]>
  getIssue(number: number): Promise<Issue>
  createIssue(input: NewIssue): Promise<Issue>
  /** Refuses a title or body change on an issue another user wrote, unless force. */
  updateIssue(number: number, fields: IssueFields, options?: UpdateIssueOptions): Promise<Issue>
  /** Default reason: completed. */
  closeIssue(number: number, reason?: CloseReason): Promise<Issue>
  /**
   * Works on issues and pull requests. An empty list sends nothing. GitHub creates a label the repo
   * does not have with a default color, so run ensureLabels first.
   */
  addLabels(number: number, names: readonly string[]): Promise<void>
  /** Works on issues and pull requests. A label that is not there (a 404) is not an error. */
  removeLabel(number: number, name: string): Promise<void>
  listRepoLabels(): Promise<Label[]>
  /**
   * Lists the repo labels once, creates only the labels that are missing (names compared with
   * only A-Z folded) and never changes one; gives the created names. HYDRALOOP_LABELS is the set.
   */
  ensureLabels(set: readonly Label[]): Promise<string[]>
  /**
   * Opens a PR from head to base. Not retried on a 5xx: after a "may have gone through" error,
   * look for it with listPullRequests({ head }) before you try again.
   */
  openPullRequest(input: NewPullRequest): Promise<PullRequest>
  getPullRequest(number: number): Promise<PullRequest>
  /** In GitHub's order. A list answer has no mergeable fields: mergeable is null, mergeable_state ''. */
  listPullRequests(query?: PullRequestQuery): Promise<PullRequest[]>
  /**
   * Sends the REST update with draft false. GitHub's REST API leaves a draft a draft, so this
   * rejects with GITHUB_ERROR while the PR is still a draft, and the caller stops.
   */
  markReady(number: number): Promise<PullRequest>
  /**
   * Merges at sha (default method: squash). Not retried on a 5xx: read getPullRequest(n).merged
   * before you try again. A 405 (not mergeable) or a 409 (the head moved) rejects with a message
   * that starts "GitHub did not merge #<n>".
   */
  mergePullRequest(number: number, options: MergeOptions): Promise<MergeResult>
  /**
   * The comments of an issue or PR (not the review comments on the diff), every page, sorted by
   * created_at, oldest first; equal times keep GitHub's order.
   */
  listComments(number: number): Promise<Comment[]>
  /**
   * Adds a comment to an issue or PR. Not retried on a 5xx: after a "may have gone through" error,
   * read the comments with listComments before you try again.
   */
  createComment(number: number, body: string): Promise<Comment>
  /**
   * Changes the body of a comment, found by its id alone. Refuses a comment another user wrote,
   * unless force: it reads the comment first and compares its author with the login.
   */
  updateComment(id: number, body: string, options?: UpdateCommentOptions): Promise<Comment>
  /**
   * The issues that block issue number, each with its state, every page, in GitHub's order. A
   * blocker in another repo has that repo's number.
   */
  listBlockedBy(number: number): Promise<Issue[]>
  /**
   * The open issues that block issue number, in GitHub's order. It reads the blocked-by list every
   * time and never trusts total_blocked_by, which can lag a new link and counts closed blockers.
   * Call it just before pick.
   */
  freshBlockers(number: number): Promise<Issue[]>
  /**
   * Makes issue blocker (a number in this repo) block issue number. It reads the blocker for its
   * internal id first. Safe to repeat: a 422 is ok when the link is there when read back.
   */
  addBlockedBy(number: number, blocker: number): Promise<void>
  /**
   * Takes the link from issue blocker to issue number away. It reads the blocker for its internal
   * id first. Safe to repeat: a 404 is ok when the link is gone when read back.
   */
  removeBlockedBy(number: number, blocker: number): Promise<void>
  /**
   * The login HydraLoop writes as: the login option when set, with nothing sent; else GET /user;
   * else, when GitHub answers 403 "Resource not accessible by integration", the trimmed
   * GITHUB_ACTOR. In GitHub Actions that is the user who started the workflow, not the bot, so
   * the answer is not proof of who wrote a text: never pass it as the login option or compare
   * authors with it. Read once: the first answer is cached on the client; a failed lookup is not.
   */
  whoAmI(): Promise<string>
  /**
   * The CI state of commit sha (40 lower-case hex digits): none with no check runs and no
   * statuses; failure when any failed, with their names; else pending while any runs; else
   * success. Reads every check run (latest per name), then every commit status. Only reads.
   */
  getCiState(sha: string): Promise<CheckState>
  /** The milestones of the state (default open), every page, in GitHub's order. Only reads. */
  listMilestones(query?: MilestoneQuery): Promise<Milestone[]>
  /**
   * The current sprint: the open milestone with the nearest due date that is today or later, or
   * null. Today is the client's clock in timeZone (default UTC); a due date is the UTC date of
   * due_on. No due date is never current. Equal due dates: the lowest number. Only reads.
   */
  currentMilestone(options?: CurrentMilestoneOptions): Promise<Milestone | null>
  /** Closes the milestone, at the end of a sprint. Safe to repeat, so a 5xx is retried. */
  closeMilestone(number: number): Promise<Milestone>
}

/** The option keys createClient keeps. Frozen. */
const CLIENT_OPTION_KEYS = Object.freeze([
  'fetch',
  'sleep',
  'now',
  'token',
  'log',
  'login',
] as const)

const CONFIG_MESSAGE = 'createClient: config.repo must be owner/name'
const OPTIONS_MESSAGE = 'createClient: options must be an object'
const LOGIN_MESSAGE = 'createClient: options.login must be a GitHub login'
const LOG_MESSAGE = 'createClient: options.log must have a debug function'

/** The fixed message for a wrong value of one option. */
function optionMessage(key: (typeof CLIENT_OPTION_KEYS)[number]): string {
  if (key === 'login') return LOGIN_MESSAGE
  if (key === 'log') return LOG_MESSAGE
  return `createClient: options.${key} must be a function`
}

/** True when the value fits the option. A read of log.debug that throws does not fit. */
function fitsOption(key: (typeof CLIENT_OPTION_KEYS)[number], value: unknown): boolean {
  if (key === 'login') return typeof value === 'string' && LOGIN.test(value)
  if (key === 'log') {
    if ((typeof value !== 'object' && typeof value !== 'function') || value === null) return false
    try {
      return typeof (value as { debug?: unknown }).debug === 'function'
    } catch {
      return false
    }
  }
  return typeof value === 'function'
}

/** 1 to 100 visible ASCII characters. */
const LOGIN = /^[\x21-\x7E]{1,100}$/

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Builds the real client for config.repo. Throws a TypeError with a fixed message, which never
 * holds the value, when config.repo is not owner/name, options is not an object, fetch, sleep,
 * now or token is not a function, log has no debug function, or options.login is not 1 to 100
 * visible ASCII characters. A read that throws counts as a wrong value. Keeps a frozen copy of
 * only the own options in CLIENT_OPTION_KEYS that are not undefined. Reads no token and calls
 * nothing.
 */
export function createClient(
  config: Pick<RepoConfig, 'repo'>,
  options?: ClientOptions,
): GitHubClient {
  const input: unknown = config
  if (!isPlainObject(input) || !Object.hasOwn(input, 'repo')) throw new TypeError(CONFIG_MESSAGE)
  let repo: unknown
  try {
    repo = input.repo
  } catch {
    throw new TypeError(CONFIG_MESSAGE)
  }
  if (typeof repo !== 'string' || !repoName.safeParse(repo).success) {
    throw new TypeError(CONFIG_MESSAGE)
  }

  const given: unknown = options
  if (given !== undefined && !isPlainObject(given)) throw new TypeError(OPTIONS_MESSAGE)
  const copy: Record<string, unknown> = {}
  if (given !== undefined) {
    for (const key of CLIENT_OPTION_KEYS) {
      if (!Object.hasOwn(given, key)) continue
      let value: unknown
      try {
        value = given[key]
      } catch {
        throw new TypeError(optionMessage(key))
      }
      if (value === undefined) continue
      if (!fitsOption(key, value)) throw new TypeError(optionMessage(key))
      copy[key] = value
    }
  }

  const slash = repo.indexOf('/')
  const ref: RepoRef = Object.freeze({ owner: repo.slice(0, slash), name: repo.slice(slash + 1) })
  return new RestGitHubClient(ref, Object.freeze(copy))
}
