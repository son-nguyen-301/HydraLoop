// Acceptance tests for HL-305 item 2: the types of the GitHub client, from
// .hydraloop/specs/HL-305/spec.md and design.md ("The data", "The interface").
//
// Most checks here are at type level. `npm run typecheck` checks them (tsconfig.test.json covers
// test/, D-006), and a wrong type fails it. vitest runs the runtime part: each value built by hand
// is plain JSON.
import { describe, expect, expectTypeOf, it } from 'vitest'
import * as core from '../../../src/core/index.js'
import { createClient } from '../../../src/core/github/client.js'
import type {
  ClientOptions,
  GitHubClient,
  IssueFields,
  IssueListState,
  IssueQuery,
  NewIssue,
  RepoRef,
  UpdateIssueOptions,
} from '../../../src/core/github/client.js'
import { RestGitHubClient } from '../../../src/core/github/rest-client.js'
import type { RequestOptions } from '../../../src/core/github/request.js'
import type {
  CheckState,
  CiStatus,
  CloseReason,
  Comment,
  Issue,
  IssueState,
  Label,
  Milestone,
  PullRequest,
} from '../../../src/core/github/types.js'
import type { RepoConfig } from '../../../src/core/config/schema.js'
import type { MarkerComment } from '../../../src/core/markers/query.js'

const label: Label = { name: 'task', color: 'ededed', description: '' }

const issue: Issue = {
  id: 1001,
  number: 7,
  title: 'HL-999: a task',
  body: '',
  state: 'open',
  author: 'test-owner',
  labels: ['task', 'P0'],
  milestone: null,
  total_blocked_by: null,
}

const pullRequest: PullRequest = {
  number: 8,
  title: 'HL-999: a task',
  state: 'closed',
  draft: false,
  merged: true,
  merged_at: '2026-12-11T10:00:00Z',
  head_ref: 'hl/999-a-task',
  head_sha: '0123456789abcdef0123456789abcdef01234567',
  base_ref: 'main',
  labels: ['loop-go'],
  mergeable: null,
  mergeable_state: '',
}

const comment: Comment = {
  id: 2001,
  author: 'test-bot',
  body: 'text',
  created_at: '2026-12-11T10:00:00Z',
  updated_at: '2026-12-11T10:05:00Z',
}

const milestone: Milestone = {
  number: 2,
  title: 'Sprint 2',
  state: 'open',
  due_on: null,
  open_issues: 3,
  closed_issues: 4,
}

const checkState: CheckState = { state: 'failure', failed: ['check (node 20)'] }

describe('item 2: the data types', () => {
  it('builds a value of each type, and each is plain JSON', () => {
    for (const value of [label, issue, pullRequest, comment, milestone, checkState]) {
      expect(JSON.parse(JSON.stringify(value)) as unknown).toEqual(value)
    }
  })

  it('has the unions of design.md', () => {
    expectTypeOf<IssueState>().toEqualTypeOf<'open' | 'closed'>()
    expectTypeOf<CloseReason>().toEqualTypeOf<'completed' | 'not_planned'>()
    expectTypeOf<CiStatus>().toEqualTypeOf<'pending' | 'success' | 'failure' | 'none'>()
  })

  it('Label has the fields of design.md', () => {
    expectTypeOf<Label>().toEqualTypeOf<{
      readonly name: string
      readonly color: string
      readonly description: string
    }>()
  })

  it('Issue has the fields of design.md', () => {
    expectTypeOf<Issue>().toEqualTypeOf<{
      readonly id: number
      readonly number: number
      readonly title: string
      readonly body: string
      readonly state: IssueState
      readonly author: string
      readonly labels: readonly string[]
      readonly milestone: number | null
      readonly total_blocked_by: number | null
    }>()
    expectTypeOf<Issue['milestone']>().toEqualTypeOf<number | null>()
    expectTypeOf<Issue['labels']>().toEqualTypeOf<readonly string[]>()
  })

  it('PullRequest has the fields of design.md', () => {
    expectTypeOf<PullRequest>().toEqualTypeOf<{
      readonly number: number
      readonly title: string
      readonly state: IssueState
      readonly draft: boolean
      readonly merged: boolean
      readonly merged_at: string | null
      readonly head_ref: string
      readonly head_sha: string
      readonly base_ref: string
      readonly labels: readonly string[]
      readonly mergeable: boolean | null
      readonly mergeable_state: string
    }>()
    expectTypeOf<PullRequest['mergeable']>().toEqualTypeOf<boolean | null>()
    expectTypeOf<PullRequest['merged_at']>().toEqualTypeOf<string | null>()
  })

  it('Comment has the fields of design.md and fits MarkerComment', () => {
    expectTypeOf<Comment>().toEqualTypeOf<{
      readonly id: number
      readonly author: string
      readonly body: string
      readonly created_at: string
      readonly updated_at: string
    }>()
    expectTypeOf<Comment>().toExtend<MarkerComment>()
    expectTypeOf(comment).toExtend<MarkerComment>()
    const asMarkerComment: MarkerComment = comment
    expect(asMarkerComment.created_at).toBe('2026-12-11T10:00:00Z')
  })

  it('Milestone has the fields of design.md', () => {
    expectTypeOf<Milestone>().toEqualTypeOf<{
      readonly number: number
      readonly title: string
      readonly state: IssueState
      readonly due_on: string | null
      readonly open_issues: number
      readonly closed_issues: number
    }>()
  })

  it('CheckState has the fields of design.md', () => {
    expectTypeOf<CheckState>().toEqualTypeOf<{
      readonly state: CiStatus
      readonly failed: readonly string[]
    }>()
    expectTypeOf<CheckState['state']>().toEqualTypeOf<CiStatus>()
  })

  it('the core barrel exports the data types', () => {
    expectTypeOf<core.Issue>().toEqualTypeOf<Issue>()
    expectTypeOf<core.PullRequest>().toEqualTypeOf<PullRequest>()
    expectTypeOf<core.Comment>().toEqualTypeOf<Comment>()
    expectTypeOf<core.Label>().toEqualTypeOf<Label>()
    expectTypeOf<core.Milestone>().toEqualTypeOf<Milestone>()
    expectTypeOf<core.CheckState>().toEqualTypeOf<CheckState>()
    expectTypeOf<core.CiStatus>().toEqualTypeOf<CiStatus>()
    expectTypeOf<core.IssueState>().toEqualTypeOf<IssueState>()
    expectTypeOf<core.CloseReason>().toEqualTypeOf<CloseReason>()
    expectTypeOf<core.GitHubClient>().toEqualTypeOf<GitHubClient>()
    expectTypeOf<core.ClientOptions>().toEqualTypeOf<ClientOptions>()
  })

  it('the core barrel exports every client.ts type and createClient', () => {
    expectTypeOf<core.RepoRef>().toEqualTypeOf<RepoRef>()
    expectTypeOf<core.IssueListState>().toEqualTypeOf<IssueListState>()
    expectTypeOf<core.IssueQuery>().toEqualTypeOf<IssueQuery>()
    expectTypeOf<core.NewIssue>().toEqualTypeOf<NewIssue>()
    expectTypeOf<core.IssueFields>().toEqualTypeOf<IssueFields>()
    expectTypeOf<core.UpdateIssueOptions>().toEqualTypeOf<UpdateIssueOptions>()
    expectTypeOf(core.createClient).toEqualTypeOf(createClient)
    expect(core.createClient).toBe(createClient)
  })
})

describe('item 2: the client types', () => {
  it('createClient gives a GitHubClient', () => {
    expectTypeOf(createClient).returns.toEqualTypeOf<GitHubClient>()
    expectTypeOf(createClient).parameter(0).toEqualTypeOf<Pick<RepoConfig, 'repo'>>()
    expectTypeOf(createClient).parameter(1).toEqualTypeOf<ClientOptions | undefined>()
  })

  it('RestGitHubClient is a GitHubClient', () => {
    expectTypeOf<RestGitHubClient>().toExtend<GitHubClient>()
    expectTypeOf<RestGitHubClient['options']>().toEqualTypeOf<ClientOptions>()
    const client: GitHubClient = new RestGitHubClient({ owner: 'o', name: 'r' }, {})
    expect(client).toBeInstanceOf(RestGitHubClient)
    expectTypeOf(RestGitHubClient).constructorParameters.toEqualTypeOf<[RepoRef, ClientOptions]>()
  })

  it('has the input types of design.md', () => {
    expectTypeOf<RepoRef>().toEqualTypeOf<{ readonly owner: string; readonly name: string }>()
    expectTypeOf<IssueListState>().toEqualTypeOf<'open' | 'closed' | 'all'>()
    expectTypeOf<IssueQuery>().toEqualTypeOf<{
      readonly state?: IssueListState
      readonly labels?: readonly string[]
      readonly milestone?: number
    }>()
    expectTypeOf<NewIssue>().toEqualTypeOf<{
      readonly title: string
      readonly body: string
      readonly labels?: readonly string[]
      readonly milestone?: number
    }>()
    expectTypeOf<IssueFields>().toEqualTypeOf<{
      readonly title?: string
      readonly body?: string
      readonly labels?: readonly string[]
      readonly milestone?: number | null
    }>()
    expectTypeOf<UpdateIssueOptions>().toEqualTypeOf<{ readonly force?: boolean }>()
  })

  it('ClientOptions is the five request options and login', () => {
    expectTypeOf<ClientOptions>().toEqualTypeOf<{
      readonly fetch?: RequestOptions['fetch']
      readonly sleep?: RequestOptions['sleep']
      readonly now?: RequestOptions['now']
      readonly token?: RequestOptions['token']
      readonly log?: RequestOptions['log']
      readonly login?: string
    }>()
    expectTypeOf<ClientOptions>().not.toHaveProperty('idempotent')
  })

  it('GitHubClient has the repo and the 9 calls of design.md', () => {
    expectTypeOf<GitHubClient['repo']>().toEqualTypeOf<RepoRef>()
    expectTypeOf<GitHubClient['listIssues']>().toEqualTypeOf<
      (query?: IssueQuery) => Promise<Issue[]>
    >()
    expectTypeOf<GitHubClient['getIssue']>().toEqualTypeOf<(number: number) => Promise<Issue>>()
    expectTypeOf<GitHubClient['createIssue']>().toEqualTypeOf<(input: NewIssue) => Promise<Issue>>()
    expectTypeOf<GitHubClient['updateIssue']>().toEqualTypeOf<
      (number: number, fields: IssueFields, options?: UpdateIssueOptions) => Promise<Issue>
    >()
    expectTypeOf<GitHubClient['closeIssue']>().toEqualTypeOf<
      (number: number, reason?: CloseReason) => Promise<Issue>
    >()
    expectTypeOf<GitHubClient['addLabels']>().toEqualTypeOf<
      (number: number, names: readonly string[]) => Promise<void>
    >()
    expectTypeOf<GitHubClient['removeLabel']>().toEqualTypeOf<
      (number: number, name: string) => Promise<void>
    >()
    expectTypeOf<GitHubClient['listRepoLabels']>().toEqualTypeOf<() => Promise<Label[]>>()
    expectTypeOf<GitHubClient['ensureLabels']>().toEqualTypeOf<
      (set: readonly Label[]) => Promise<string[]>
    >()
  })
})
