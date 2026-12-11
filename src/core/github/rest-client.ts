// The real GitHub client. It is empty for now: each call rejects with INTERNAL and names the task
// that builds it (HL-306 for the issue calls, HL-307 for the label calls). No call reads a token
// or sends anything yet, and no call reads `this`.
//
// The constructor checks nothing. createClient (client.ts) is the checked way in, so the core
// barrel does not export this class.
//
// A call leaves out the parameters it does not use yet; the task that builds it adds them, with
// the types the GitHubClient interface gives.

import { HydraError } from '../errors.js'
import type { ClientOptions, GitHubClient, RepoRef } from './client.js'
import type { Issue, Label } from './types.js'

function notBuilt<T>(call: string, task: string): Promise<T> {
  return Promise.reject(
    new HydraError('INTERNAL', `GitHubClient.${call} is not built yet (${task}).`),
  )
}

export class RestGitHubClient implements GitHubClient {
  readonly repo: RepoRef
  readonly options: ClientOptions

  constructor(repo: RepoRef, options: ClientOptions) {
    this.repo = repo
    this.options = options
  }

  listIssues(): Promise<Issue[]> {
    return notBuilt('listIssues', 'HL-306')
  }

  getIssue(): Promise<Issue> {
    return notBuilt('getIssue', 'HL-306')
  }

  createIssue(): Promise<Issue> {
    return notBuilt('createIssue', 'HL-306')
  }

  updateIssue(): Promise<Issue> {
    return notBuilt('updateIssue', 'HL-306')
  }

  closeIssue(): Promise<Issue> {
    return notBuilt('closeIssue', 'HL-306')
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
