// The GitHubClient interface, the one way commands make their GitHub calls for one repo, and
// createClient, the checked way to build the real client. Story 3.2 starts the interface with the
// issue and label calls; stories 3.3 and 3.4 add theirs.
//
// createClient reads no token and sends nothing. The first call that needs GitHub reads the token,
// through request.

import { repoName } from '../config/kinds.js'
import type { RepoConfig } from '../config/schema.js'
import type { RequestOptions } from './request.js'
import { RestGitHubClient } from './rest-client.js'
import type { CloseReason, Issue, IssueState, Label } from './types.js'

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
  /** Change the title or body of an issue another user wrote. Default: false (HL-306). */
  readonly force?: boolean
}

/** The request options the client passes on to request and paginate. */
export interface ClientOptions extends Pick<
  RequestOptions,
  'fetch' | 'sleep' | 'now' | 'token' | 'log'
> {
  /** The bot's own login, for the updateIssue guard (HL-306). Default: none. */
  readonly login?: string
}

/**
 * The GitHub calls the core makes, for one repo. The real client (RestGitHubClient) and the fake
 * (HL-316) both implement it. Story 3.2 adds the issue and label calls; stories 3.3 and 3.4 add
 * theirs. A create, an update or a close that failed with "may have gone through" may still have
 * run: read the state back before you try again.
 */
export interface GitHubClient {
  readonly repo: RepoRef
  /** Issues only: pull requests are dropped (HL-306). */
  listIssues(query?: IssueQuery): Promise<Issue[]>
  getIssue(number: number): Promise<Issue>
  createIssue(input: NewIssue): Promise<Issue>
  /** Refuses a title or body change on an issue another user wrote, unless force (HL-306). */
  updateIssue(number: number, fields: IssueFields, options?: UpdateIssueOptions): Promise<Issue>
  /** Default reason: completed. */
  closeIssue(number: number, reason?: CloseReason): Promise<Issue>
  /** Works on issues and pull requests. */
  addLabels(number: number, names: readonly string[]): Promise<void>
  /** Works on issues and pull requests. A label that is not there is not an error (HL-307). */
  removeLabel(number: number, name: string): Promise<void>
  listRepoLabels(): Promise<Label[]>
  /** Creates only the labels that are missing and never changes one; gives the created names (HL-307). */
  ensureLabels(set: readonly Label[]): Promise<string[]>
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

/** 1 to 100 visible ASCII characters. */
const LOGIN = /^[\x21-\x7E]{1,100}$/

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Builds the real client for config.repo. Throws a TypeError with a fixed message, which never
 * holds the value, when config.repo is not owner/name, options is not an object, or options.login
 * is not 1 to 100 visible ASCII characters. Keeps a frozen copy of only the own options in
 * CLIENT_OPTION_KEYS that are not undefined. Reads no token and calls nothing.
 */
export function createClient(
  config: Pick<RepoConfig, 'repo'>,
  options?: ClientOptions,
): GitHubClient {
  const input: unknown = config
  if (!isPlainObject(input) || !Object.hasOwn(input, 'repo')) throw new TypeError(CONFIG_MESSAGE)
  const repo = input.repo
  if (typeof repo !== 'string' || !repoName.safeParse(repo).success) {
    throw new TypeError(CONFIG_MESSAGE)
  }

  const given: unknown = options
  if (given !== undefined && !isPlainObject(given)) throw new TypeError(OPTIONS_MESSAGE)
  const copy: Record<string, unknown> = {}
  if (given !== undefined) {
    for (const key of CLIENT_OPTION_KEYS) {
      if (!Object.hasOwn(given, key)) continue
      const value = given[key]
      if (value === undefined) continue
      if (key === 'login' && (typeof value !== 'string' || !LOGIN.test(value))) {
        throw new TypeError(LOGIN_MESSAGE)
      }
      copy[key] = value
    }
  }

  const slash = repo.indexOf('/')
  const ref: RepoRef = Object.freeze({ owner: repo.slice(0, slash), name: repo.slice(slash + 1) })
  return new RestGitHubClient(ref, Object.freeze(copy))
}
