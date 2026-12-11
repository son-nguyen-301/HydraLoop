# Design: HL-305 Define the GitHubClient interface and the Issue type

## The parts

| File | What it holds |
| --- | --- |
| `src/core/github/types.ts` | The plain data the client gives: `Issue`, `PullRequest`, `Comment`, `Label`, `Milestone`, `CheckState`, and the small unions they use. Types only, no code. |
| `src/core/github/client.ts` | `RepoRef`, the input types of the calls, `ClientOptions`, the `GitHubClient` interface (the issue and label calls), and `createClient(config, options?)`. |
| `src/core/github/rest-client.ts` | `RestGitHubClient`, the real client. Today it is empty: each call rejects with `HydraError` `INTERNAL` that names the task that builds it. HL-306 and HL-307 fill it in. |
| `src/core/index.ts` | Re-exports `types.ts` and `client.ts`. Not `rest-client.ts` (see below). |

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
  /** Six hex digits, no '#'. ensureLabels creates a label with it, and keeps an edited one (HL-307). */
  readonly color: string
  /** '' when GitHub gives none. ensureLabels creates a label with it (HL-307). */
  readonly description: string
}

export interface Issue {
  /** GitHub's internal id: the blocked-by POST takes it, not the number (HL-312). */
  readonly id: number
  /** The ID in the title, the order, and every call (LOOP.md section 4). */
  readonly number: number
  /** Starts with the task ID (LOOP.md section 0). */
  readonly title: string
  /** '' when GitHub gives null. The Needs line (LOOP.md section 4). */
  readonly body: string
  /** Open tasks only, and close upward (LOOP.md sections 4 and 15). */
  readonly state: IssueState
  /** The login of the user who opened it: the body guard (HL-306). */
  readonly author: string
  /** Label names, in GitHub's order: task, manual, priority, pin (LOOP.md section 4). */
  readonly labels: readonly string[]
  /** The milestone number, or null: sprint mode (HL-314). */
  readonly milestone: number | null
}

export interface PullRequest {
  readonly number: number
  /** The squash commit title is the PR title (story 3.3, LOOP.md section 15). */
  readonly title: string
  readonly state: IssueState
  /** HL-309 returns it; markReady turns it off. */
  readonly draft: boolean
  /** merged_at !== null, so a list answer (which has no merged field) fills it too. Merge state (HL-309, HL-316). */
  readonly merged: boolean
  /** The daily limit counts merges by this time (LOOP.md section 17). */
  readonly merged_at: string | null
  /** The task branch: pick finds the open task PR by it (LOOP.md section 4). A branch name alone can match a PR from a fork, so HL-309 lists with head=<owner>:<ref>. */
  readonly head_ref: string
  /** Merge passes it, so a PR that changed since the check is not merged (HL-309). */
  readonly head_sha: string
  /** The PR must target the base branch (story 3.3). */
  readonly base_ref: string
  /** Label names: loop-go on a PR (LOOP.md sections 3 and 17). */
  readonly labels: readonly string[]
  /** null while GitHub is still working it out, and always null from a list answer, which has no such field. HL-309. */
  readonly mergeable: boolean | null
  /** HL-309 returns it, so merge can say why GitHub will not merge. '' from a list answer. */
  readonly mergeable_state: string
}

export interface Comment {
  /** updateComment takes it (HL-310). */
  readonly id: number
  /** The marker queries trust a comment by its author (D-039). */
  readonly author: string
  readonly body: string
  /** The marker queries and the lock read it (D-039, LOOP.md section 3). */
  readonly created_at: string
  /** HL-310 returns it. */
  readonly updated_at: string
}

export interface Milestone {
  readonly number: number
  /** The current sprint is the open milestone `Sprint <N>` with the lowest N (LOOP.md section 4). */
  readonly title: string
  /** currentMilestone takes only open ones (HL-314). */
  readonly state: IssueState
  /** null when the milestone has no due date. HL-314 reads it; how it orders sprints is for that task. */
  readonly due_on: string | null
  /** 0 means the sprint is done, so land closes it (LOOP.md section 15). */
  readonly open_issues: number
  /** With open_issues, the sprint's done / total in the run summary (LOOP.md section 18). */
  readonly closed_issues: number
}

/** none: the commit has no checks and no statuses (HL-311). */
export type CiStatus = 'pending' | 'success' | 'failure' | 'none'

export interface CheckState {
  readonly state: CiStatus
  /** The names of failed or cancelled checks, for the run summary. Empty unless state is failure (HL-311). */
  readonly failed: readonly string[]
}
```

A field with no user named above is left out until a task needs it: no `html_url`, no issue or PR `created_at` or `updated_at`, no PR `body` or `author`. The task that needs one adds it.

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
export interface ClientOptions
  extends Pick<RequestOptions, 'fetch' | 'sleep' | 'now' | 'token' | 'log'> {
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

export function createClient(config: Pick<RepoConfig, 'repo'>, options?: ClientOptions): GitHubClient
```

The body guard covers the title too. Story 3.2 names only the body, but hard rule 5 says "never edit issue text you did not write", and a title is issue text. Labels and milestone are not text, so the guard leaves them open: the run adds and removes labels on any task issue (LOOP.md section 21). The guard needs the bot's login. It comes from the `login` client option, added now so HL-306 needs no change to the factory: HL-308 (`whoAmI`) is P1 and lands after HL-306 and HL-307. The guard fails closed: with no login known, `updateIssue` refuses every title or body change unless `force` (hard rule 5). HL-308 may fill a missing login from `whoAmI`; that task says how, with its own decision row.

Every call is async and gives a promise. The interface fixes the names, the arguments and the result types; the tasks that build each call (HL-306, HL-307) own its behaviour, as their issues say. The doc comments above point to them.

### createClient

1. `config` must be an object (not `null`, not an array) with an own `repo` that passes `repoName` from `src/core/config/kinds.ts` (`owner/name`, no part made only of dots). Else a `TypeError` with the fixed message `createClient: config.repo must be owner/name`, which never echoes the value.
2. `options` must be `undefined` or an object (not `null`, not an array). Else a `TypeError` `createClient: options must be an object`. Its own `login`, when present and not `undefined`, must be a string of 1 to 100 visible ASCII characters (U+0021 to U+007E). Else a `TypeError` `createClient: options.login must be a GitHub login`. Neither message echoes the value.
3. It splits `repo` at the `/` into `{ owner, name }`, frozen, case kept.
4. It keeps a copy of only the own `fetch`, `sleep`, `now`, `token`, `log` and `login` of `options` (frozen; a missing, `undefined` or inherited one is left out). The calls pass the first five to `request` and `paginate`; `login` is for the guard.
5. It gives a new `RestGitHubClient`. It reads no token, calls no `fetch` and logs nothing: the first call that needs GitHub reads the token, through `request`.

A full `RepoConfig` from `loadConfig` works, since it has `repo`.

List results are plain mutable arrays of readonly items: the caller owns the array it gets.

## Tests

Hard rule 4: `createClient` and the stub calls are code, so they get tests in `test/core/github/client.test.ts`: a bad `config` or `repo`, a bad `options` or `login`, the fixed messages that never echo the value, no token read and no `fetch` call, the frozen `repo` and options copy, inherited and `undefined` options left out, and each stub call rejecting with `INTERNAL` and its task ID. The tester writes them from the spec.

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

- `src/core/index.ts` re-exports `types.js` and `client.js`. It does not re-export `rest-client.js`: the constructor checks nothing, so `createClient` stays the one checked way in from outside `src/core/github/`. No name clashes with the barrel today: `Label`, `Issue`, `Comment`, `Milestone` and the rest are new names there (checked by `npm run typecheck`, which fails on a clash in `export *`).
- `docs/architecture.md` "Core" gets a line for the client and its types, which says each call rejects with `INTERNAL` until HL-306 and HL-307 build it. In the "Planned" line, "the GitHub REST client and its fake (E3)" becomes "the GitHub calls and the fake (E3)".
- Nothing else calls the client yet.

## Options considered

1. **Field names: snake_case like REST (picked)** or camelCase. camelCase is the usual TypeScript style, and HL-313's text says `totalBlockedBy`. But the marker queries already take `created_at` (D-039), and HL-310 asks for comments ready for them; camelCase would need a copy of every comment before each query. snake_case also matches the fixtures. HL-313 will add `total_blocked_by`; the draft decision says so, so story 3.4's "totalBlockedBy" means that field.
2. **The empty client: calls that reject with INTERNAL (picked)**, calls that throw at once, or an interface with no calls yet. The issue says to start with the issue and label calls, so the interface has them, and the real client must have every call to compile. A rejected promise keeps one failure path for callers, who already `await` every call.
3. **Where the real client lives: `rest-client.ts` (picked)** or `client.ts`. HL-306 and HL-307 say "add the calls to `src/core/github/rest-client.ts`", so it starts there.
4. **`createClient` takes `Pick<RepoConfig, 'repo'>` (picked)** or the whole `RepoConfig`. The client needs only the repo, and a test or the smoke script (HL-315) can then pass `{ repo: 'o/r' }`.

## Draft decision

Two rows in `decisions.md`: the client, `createClient` and the empty client; the data types and their names.
