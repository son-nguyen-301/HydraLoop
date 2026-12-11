# Design: HL-309 PR calls

## Parts

All in `src/core/github/`. No new module.

| File | Change |
| --- | --- |
| `client.ts` | 5 new calls on `GitHubClient` and 3 input types: `NewPullRequest`, `PullRequestQuery`, `MergeOptions`. |
| `types.ts` | One new output type, `MergeResult`. `PullRequest` (D-057) stays as it is; comments that name HL-309 lose the task number. |
| `rest-client.ts` | The 5 calls, one mapping `toPullRequest`, the argument checks. Header comment. |
| `client.ts` comments | The header and the interface comment no longer say story 3.3 adds its calls later. `openPullRequest` says to recover with `listPullRequests({ head })` after a "may have gone through" error. |
| `test/core/github/pulls.test.ts` | New: the acceptance tests. |
| `docs/architecture.md` | The client line: the PR calls work. |
| `.hydraloop/specs/HL-309/decisions.md` | Draft rows. |

The core barrel already exports `client.js` and `types.js`, so the new types are exported with no barrel change.

## Interfaces

```ts
// client.ts
export type PullRequestListState = IssueState | 'all'
export type MergeMethod = 'merge' | 'squash' | 'rebase'

export interface NewPullRequest {
  readonly head: string        // a branch of this repo, no owner: prefix
  readonly base: string        // the branch to merge into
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
  /** The head sha the caller checked. GitHub refuses the merge when the head moved. */
  readonly sha: string
  /** The commit title. */
  readonly title: string
  /** Default: squash. */
  readonly method?: MergeMethod
}

interface GitHubClient {
  // ...the 9 calls of story 3.2...
  openPullRequest(input: NewPullRequest): Promise<PullRequest>
  getPullRequest(number: number): Promise<PullRequest>
  listPullRequests(query?: PullRequestQuery): Promise<PullRequest[]>
  markReady(number: number): Promise<PullRequest>
  mergePullRequest(number: number, options: MergeOptions): Promise<MergeResult>
}

// types.ts
export interface MergeResult {
  /** The merge commit on the base branch: verify checks it out (LOOP.md section 16). */
  readonly sha: string
}
```

## The calls

`P` is `/repos/<owner>/<name>`. Each call checks its arguments first (a `TypeError` with a fixed message, before the token is read), then makes one `request` or one `paginate`.

| Call | Request | Retry on a 5xx | Gives |
| --- | --- | --- | --- |
| `openPullRequest` | `POST P/pulls` `{ title, head, base, body, draft }` | no (POST default) | the new PR |
| `getPullRequest` | `GET P/pulls/<n>` | yes | the PR |
| `listPullRequests` | `paginate(P/pulls, { state, head? })` | yes | the PRs, GitHub's order |
| `markReady` | `PATCH P/pulls/<n>` `{ draft: false }` | yes (PATCH default; sending it twice is safe) | the PR, not a draft |
| `mergePullRequest` | `PUT P/pulls/<n>/merge` `{ merge_method, commit_title, sha }` | no (`idempotent: false`) | `{ sha }` |

### markReady

GitHub's PATCH route has no `draft` key, so today it leaves a draft a draft. `markReady` sends the PATCH, maps the answer, and when `draft` is still `true` throws `GitHubApiError` with `status` the answer's status, `method` `PATCH`, the path, `tries: 0`, and the fixed message `GitHub left #<n> a draft: the REST API cannot mark a pull request ready. Mark it ready on github.com.`. The caller stops. If GitHub ever honours the key, the call works with no change.

### mergePullRequest

- A 405 (GitHub will not merge: checks, reviews, conflicts, a base that moved) or a 409 (the head is not `sha`) from `request` is caught and thrown again as a new `GitHubApiError` with the same `status`, `method`, `path` and `tries`, and the message `GitHub did not merge #<n>: <why>. <the first error's message>`, where `<why>` is `it is not mergeable` for 405 and `the head changed since the check` for 409. So the line says what went wrong first and keeps GitHub's reason, which `request` already folded to one line and cut to 200 characters. No cause rides along (D-054).
- A 2xx answer is read in this order: not an object, `merged` not a boolean, or `sha` not a string gives the merge misfit error below. Then `merged: false` gives `GitHubApiError` `GitHub did not merge #<n>: it answered merged false.` Both with the answer's status and `tries: 0`.
- A non-2xx answer to the markReady PATCH (a 404, a 422) passes through as it is.
- Any other error passes through as it is.
- A 5xx is not retried: GitHub may have merged, and a retry would get a 405 (memory `github/writes-may-have-run.md`). The error from `request` already says the change may have gone through. The caller reads the PR back (`getPullRequest(n).merged`) before it tries again.

### The mapping (`toPullRequest`)

One function maps every PR answer (create, get, list item, PATCH). Own keys only; a frozen `PullRequest` with the D-057 fields in the type's order.

| Field | From | Fits when |
| --- | --- | --- |
| `number` | `number` | a safe integer of 1 or more |
| `title` | `title` | a string |
| `state` | `state` | `open` or `closed` |
| `draft` | `draft` | a boolean; missing gives `false` |
| `merged_at` | `merged_at` | a string or `null`; missing gives `null` |
| `merged` | — | `merged_at !== null` |
| `head_ref`, `head_sha` | `head.ref`, `head.sha` | `head` an object, both strings |
| `base_ref` | `base.ref` | `base` an object, `ref` a string |
| `labels` | `labels` | as `toIssue`: an array of strings or objects with a string `name`; missing gives `[]` |
| `mergeable` | `mergeable` | a boolean or `null`; missing gives `null` |
| `mergeable_state` | `mergeable_state` | a string; missing gives `''` |

Not fitting: `GitHubApiError` `GitHub sent a pull request HydraLoop cannot read for <METHOD> <path>.`, with the answer's status (200 for a list item, since `paginate` keeps none), and `tries: 0`. The merge answer has its own misfit line: `GitHub sent a merge answer HydraLoop cannot read for PUT <path>.`

### Argument rules

- A **number** is a safe integer of 1 or more (`checkNumber`, as the issue calls).
- A **branch** is a string of 1 or more characters with no `:`, no white space (`\s`) and no control character (U+0000 to U+001F, U+007F). `:` is refused because `owner:ref` names a fork's branch, and HydraLoop works in one repo.
- A **title** is text that is not blank (`isTitle`). A **body** is text, `''` allowed.
- `draft` is `true` or `false` when given.
- `state` is `open`, `closed` or `all` when given.
- `sha` is 40 lower-case hex digits, as GitHub sends `head_sha`. An upper-case sha is refused, so it never reaches GitHub and comes back as a misleading 409.
- `method` is `merge`, `squash` or `rebase` when given.
- Every step on an argument (the object check, the own-key check, the read) sits in one `try`, so a getter, a Proxy trap or a revoked Proxy that throws gives the fixed message (memory `github/fixed-errors-cover-proxy-traps.md`). The object check is a new `readObject` helper; the issue calls keep theirs (backlog #451).

## What changes for other modules

Nothing reads the PR calls yet. Later callers: `pr open` (E5), land (merge, then `getPullRequest` to read a merge back), pick (find the open task PR by `head`), the fake (HL-316), which implements the same 5 calls. The fake must refuse a mark ready the same way, or tests of land would pass against a GitHub that does not exist.

## Options considered

1. **Draft by default** (the story's words). Rejected: REST cannot mark it ready, so every run would stop at `markReady`. `draft` stays a choice, default `false`.
2. **GraphQL `markPullRequestReadyForReview`**. Rejected: hard rule 2 and D-003.
3. **A new error class for "not mergeable"**. Rejected for now: `status` already tells 405 from 409, and one class keeps `catch` simple. A later caller that needs more adds it.
4. **Merge retried on a 5xx** (the PUT default). Rejected: a merge that went through gets a 405 on the retry, which would read as "not mergeable".
5. **Merge gives the PR**. Rejected: it costs a second GET, and the merge commit `sha` is what verify needs. The caller can call `getPullRequest`.

Pick: the interfaces and rules above.

## Decisions

No row in `.hydraloop/DECISIONS.md` changes. D-056 says later stories add their calls; D-057 set `PullRequest`. Draft rows go in `decisions.md`: the PR calls and their rules.
