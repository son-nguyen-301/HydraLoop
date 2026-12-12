// The next free task ID (story 2.5): one more than the highest ID found at the start of any issue
// or PR title in the repo, open or closed. hydraloop issue new uses it (HL-516).
//
// It reads GitHub only through the client it is given: one issue list and one PR list, both with
// state all. It takes no lock: the run lock keeps two runs from numbering at once.
// A wrong argument is a TypeError with a fixed message that never echoes the value.

import type { GitHubClient } from './github/client.js'
import type { Issue, PullRequest } from './github/types.js'
import { formatTaskId, parseTaskId } from './ids.js'

const BAD_GH = 'nextFreeId: gh must have listIssues and listPullRequests'
const BAD_CONFIG = 'nextFreeId: config must be an object'
const BAD_PREFIX = 'nextFreeId: config.id must be 2 to 5 capital letters'
const BAD_LIST = 'nextFreeId: a list call must give a list'
const NO_NEXT = 'nextFreeId: the highest task number leaves no next number'

/** The config id rule: 2 to 5 capital letters. */
const PREFIX = /^[A-Z]{2,5}$/

type ListIssues = GitHubClient['listIssues']
type ListPullRequests = GitHubClient['listPullRequests']

/** The two list functions of gh, read once. Any step that throws gives the fixed message. */
function readClient(gh: unknown): { listIssues: ListIssues; listPullRequests: ListPullRequests } {
  try {
    if (typeof gh !== 'object' || gh === null) {
      throw new TypeError(BAD_GH)
    }
    const client = gh as Record<string, unknown>
    const listIssues = client.listIssues
    const listPullRequests = client.listPullRequests
    if (typeof listIssues !== 'function' || typeof listPullRequests !== 'function') {
      throw new TypeError(BAD_GH)
    }
    return {
      listIssues: listIssues as ListIssues,
      listPullRequests: listPullRequests as ListPullRequests,
    }
  } catch {
    throw new TypeError(BAD_GH)
  }
}

/** The config id, read once. Any step that throws gives the fixed message. */
function readPrefix(config: unknown): string {
  let id: unknown
  try {
    if (typeof config !== 'object' || config === null) {
      throw new TypeError(BAD_CONFIG)
    }
    id = (config as Record<string, unknown>).id
  } catch {
    throw new TypeError(BAD_CONFIG)
  }
  if (typeof id !== 'string' || !PREFIX.test(id)) {
    throw new TypeError(BAD_PREFIX)
  }
  return id
}

/** The highest task number in the titles of items, or start when none is higher. */
function highest(items: unknown, prefix: string, start: number): number {
  if (!Array.isArray(items)) {
    throw new TypeError(BAD_LIST)
  }
  let max = start
  for (const item of items as unknown[]) {
    if (typeof item !== 'object' || item === null) {
      continue
    }
    const title: unknown = (item as { title?: unknown }).title
    if (typeof title !== 'string') {
      continue
    }
    const id = parseTaskId(title, prefix)
    if (id === null) {
      continue
    }
    const n = Number(id.slice(prefix.length + 1))
    if (n > max) {
      max = n
    }
  }
  return max
}

/**
 * The next free task ID: the highest number in any issue or PR title, open or closed, plus one,
 * as formatTaskId writes it; <id>-001 when no title has an ID. A GitHubClient fits gh and a
 * RepoConfig fits config. It calls gh.listIssues and then
 * gh.listPullRequests, once each, with state all. An error from either rejects with that error.
 */
export async function nextFreeId(
  gh: Pick<GitHubClient, 'listIssues' | 'listPullRequests'>,
  config: { readonly id: string },
): Promise<string> {
  const client = readClient(gh)
  const prefix = readPrefix(config)
  const issues: Issue[] = await client.listIssues.call(gh, { state: 'all' })
  let max = highest(issues, prefix, 0)
  const pulls: PullRequest[] = await client.listPullRequests.call(gh, { state: 'all' })
  max = highest(pulls, prefix, max)
  if (max === 0) {
    return formatTaskId(prefix, 1)
  }
  if (max >= Number.MAX_SAFE_INTEGER) {
    throw new RangeError(NO_NEXT)
  }
  return formatTaskId(prefix, max + 1)
}
