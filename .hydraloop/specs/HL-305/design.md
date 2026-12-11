# Design: HL-305 Define the GitHubClient interface and the Issue type

## The parts

| File | What it holds |
| --- | --- |
| `src/core/github/types.ts` | The plain data the client gives: `Issue`, `PullRequest`, `Comment`, `Label`, `Milestone`, `CheckState`, and the small unions they use. Types only, no code. |
| `src/core/github/client.ts` | `RepoRef`, the input types of the calls, `ClientOptions`, the `GitHubClient` interface (the issue and label calls), and `createClient(config, options?)`. |
| `src/core/github/rest-client.ts` | `RestGitHubClient`, the real client. Today it is empty: each call rejects with `HydraError` `INTERNAL` that names the task that builds it. HL-306 and HL-307 fill it in. |
| `src/core/index.ts` | Re-exports the three new modules. |

`client.ts` imports `RestGitHubClient` to build it. `rest-client.ts` imports only types from `client.ts` (`import type`), so there is no import loop at run time.

## The data (`types.ts`)

Plain readonly objects with only JSON values: no methods, no `Date`, no `Map`. So a command can put them in `--json` output as they are, and the fake can build them by hand.

Field names follow the GitHub REST answer (snake_case), so the code reads like the API docs and the fixtures of HL-318. A field the client flattens from a nested object gets a name in the same style: `author` (from `user.login`), `labels` (label names), `milestone` (the milestone number), `head_ref`, `head_sha`, `base_ref`. The `Comment` type then fits `MarkerComment` (`{ author, created_at, body }`, D-039) with no mapping, which HL-310 asks for ("ready for the marker queries").

Only fields the core uses, each with the task or step that needs it:

```ts
export type IssueState = 'open' | 'closed'
export type CloseReason = 'completed' | 'not_planned'

export interface Label {
  readonly name: string
  /** Six hex digits, no '#'. */
  readonly color: string
  /** '' when GitHub gives none. */
  readonly description: string
}

export interface Issue {
  /** GitHub's internal id: the blocked-by POST takes it, not the number (HL-312). */
  readonly id: number
  readonly number: number
  readonly title: string
  /** '' when GitHub gives null. */
  readonly body: string
  readonly state: IssueState
  /** The login of the user who opened it: the body guard (HL-306). */
  readonly author: string
  /** Label names, in GitHub's order. */
  readonly labels: readonly string[]
  /** The milestone number, or null: sprint mode (HL-314). */
  readonly milestone: number | null
  readonly created_at: string
  readonly updated_at: string
  readonly html_url: string
}

export interface PullRequest {
  readonly number: number
  readonly title: string
  readonly body: string
  readonly state: IssueState
  readonly draft: boolean
  readonly merged: boolean
  /** The daily limit counts merges by this time (LOOP.md section 17). */
  readonly merged_at: string | null
  readonly head_ref: string
  /** Merge passes it, so a PR that changed since the check is not merged (HL-309). */
  readonly head_sha: string
  readonly base_ref: string
  readonly author: string
  readonly labels: readonly string[]
  /** null while GitHub is still working it out. */
  readonly mergeable: boolean | null
  readonly mergeable_state: string
  readonly created_at: string
  readonly updated_at: string
  readonly html_url: string
}

export interface Comment {
  readonly id: number
  readonly author: string
  readonly body: string
  readonly created_at: string
  readonly updated_at: string
  readonly html_url: string
}

export interface Milestone {
  readonly number: number
  readonly title: string
  readonly state: IssueState
  /** null when the milestone has no due date. */
  readonly due_on: string | null
  readonly open_issues: number
  readonly closed_issues: number
}

/** none: the commit has no checks and no statuses (HL-311). */
export type CiStatus = 'pending' | 'success' | 'failure' | 'none'

export interface CheckState {
  readonly state: CiStatus
  /** The names of failed or cancelled checks, for the run summary. Empty unless state is failure. */
  readonly failed: readonly string[]
}
```

Times are GitHub's ISO 8601 text, kept as text. The marker queries compare them with `Date.parse` (D-039).

`PullRequest`, `Comment`, `Milestone` and `CheckState` have no call yet. They are here because the issue names them, and the stories that add their calls (3.3, 3.4) may add a field, with the task that needs it.

## The interface (`client.ts`)

```ts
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
  readonly labels?: readonly string[]
  /** null takes the issue out of its milestone. */
  readonly milestone?: number | null
}

export interface UpdateIssueOptions {
  /** Change the body of an issue another user wrote. Default: false (HL-306). */
  readonly force?: boolean
}

/** The request options the client passes on to request and paginate. */
export type ClientOptions = Pick<RequestOptions, 'fetch' | 'sleep' | 'now' | 'token' | 'log'>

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
  /** Refuses a body change on an issue another user wrote, unless force (HL-306). */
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

export function createClient(config: Pick<RepoConfig, 'repo'>, options?: ClientOptions): GitHubClient
```

Every call is async and gives a promise. The interface fixes the names, the arguments and the result types; the tasks that build each call (HL-306, HL-307) own its behaviour, as their issues say. The doc comments above point to them.

### createClient

1. `config` must be an object (not `null`, not an array) with an own `repo` that passes `repoName` from `src/core/config/kinds.ts` (`owner/name`, no part made only of dots). Else a `TypeError` with the fixed message `createClient: config.repo must be owner/name`, which never echoes the value.
2. `options` must be `undefined` or an object (not `null`, not an array). Else a `TypeError` `createClient: options must be an object`.
3. It splits `repo` at the `/` into `{ owner, name }`, frozen, case kept.
4. It keeps a copy of only `fetch`, `sleep`, `now`, `token` and `log` from `options` (frozen), for the calls to pass to `request` and `paginate`.
5. It gives a new `RestGitHubClient`. It reads no token, calls no `fetch` and logs nothing: the first call that needs GitHub reads the token, through `request`.

A full `RepoConfig` from `loadConfig` works, since it has `repo`.

## The empty real client (`rest-client.ts`)

```ts
export class RestGitHubClient implements GitHubClient {
  readonly repo: RepoRef
  readonly options: ClientOptions
  constructor(repo: RepoRef, options: ClientOptions)
  // each GitHubClient call
}
```

Each call returns a promise that rejects with `new HydraError('INTERNAL', 'GitHubClient.<call> is not built yet (<task>).')`: `listIssues`, `getIssue`, `createIssue`, `updateIssue` and `closeIssue` name HL-306; `addLabels`, `removeLabel`, `listRepoLabels` and `ensureLabels` name HL-307. A call never throws before it returns its promise, reads no token and sends nothing. `INTERNAL` (exit 22) fits: a call the code has not built yet is a fault in HydraLoop, not in GitHub or the config. The constructor checks nothing; `createClient` is the checked way in.

## What changes for other modules

- `src/core/index.ts` re-exports `types.js`, `client.js` and `rest-client.js`. No name clashes with the barrel today: `Label`, `Issue`, `Comment`, `Milestone` and the rest are new names there (checked by `npm run typecheck`, which fails on a clash in `export *`).
- `docs/architecture.md` "Core" gets a line for the client and its types; the "Planned" line keeps "the GitHub calls and the fake (E3)".
- Nothing else calls the client yet.

## Options considered

1. **Field names: snake_case like REST (picked)** or camelCase. camelCase is the usual TypeScript style, and HL-313's text says `totalBlockedBy`. But the marker queries already take `created_at` (D-039), and HL-310 asks for comments ready for them; camelCase would need a copy of every comment before each query. snake_case also matches the fixtures. HL-313 will add `total_blocked_by`.
2. **The empty client: calls that reject with INTERNAL (picked)**, calls that throw at once, or an interface with no calls yet. The issue says to start with the issue and label calls, so the interface has them, and the real client must have every call to compile. A rejected promise keeps one failure path for callers, who already `await` every call.
3. **Where the real client lives: `rest-client.ts` (picked)** or `client.ts`. HL-306 and HL-307 say "add the calls to `src/core/github/rest-client.ts`", so it starts there.
4. **`createClient` takes `Pick<RepoConfig, 'repo'>` (picked)** or the whole `RepoConfig`. The client needs only the repo, and a test or the smoke script (HL-315) can then pass `{ repo: 'o/r' }`.

## Draft decision

One row in `decisions.md`: the client, its types and names, `createClient`, and the empty client's error.
