# Spec: HL-311 CI state of a PR

## Goal

`getCiState(sha)` on `GitHubClient` tells land whether CI on one commit is still running, green, red, or not set up, and names the failed checks for the run summary. It reads the check runs and the commit statuses of the commit through REST.

## In scope

- `src/core/github/ci.ts` (new): the pure rule `ciStateOf(checkRuns, statuses)` and the call `getCiState(ctx, sha)`, which takes a context (`repo` and the request options) as `dependencies.ts` does (D-066).
- `GitHubClient.getCiState(sha): Promise<CheckState>` in `src/core/github/client.ts`; `RestGitHubClient` calls `ci.ts`.
- `FakeGitHub.getCiState(sha)` and the seed call `FakeGitHub.seedCi(sha, ci)`, through the same `ciStateOf`.
- `docs/architecture.md`: the client line names the CI call.

## Out of scope

- Polling, waits and timeouts: land does them (LOOP.md section 15).
- Which commit to read: the caller passes the PR's `head_sha`.
- Required checks and branch protection: not read.
- Changes to `paginate`, `request`, `CheckState` or `CiStatus`.
- Recorded fixture files under `test/fixtures/`: HL-318 records them. The tests here use answers shaped like the real ones read on 2026-12-11 (investigation.md).

## The rule: `ciStateOf(checkRuns, statuses)`

Types, exported from `ci.ts`:

```ts
export interface CiCheckRun {
  readonly name: string
  /** queued, in_progress, completed, waiting, requested, pending, or other text. */
  readonly status: string
  /** null until the run completes. */
  readonly conclusion: string | null
}
export interface CiCommitStatus {
  readonly context: string
  /** error, failure, pending, success, or other text. */
  readonly state: string
}
```

Each item is one of: passed, pending, failed.

- A check run whose `status` is not exactly `completed` is pending, whatever its conclusion.
- A completed check run passes when its `conclusion` is exactly `success`, `neutral` or `skipped`. Any other conclusion fails: `failure`, `cancelled`, `timed_out`, `action_required`, `stale`, `startup_failure`, null, or any other text.
- A commit status passes when its `state` is exactly `success`, is pending when it is exactly `pending`, and fails for any other text (`failure`, `error`, unknown).

The state:

1. No check runs and no statuses: `none`.
2. Else any failed item: `failure`. It wins over pending.
3. Else any pending item: `pending`.
4. Else: `success`.

`failed`: when the state is `failure`, the `name` of each failed check run in the given order, then the `context` of each failed status in the given order, each text once (the first place kept). Else `[]`. The result and its `failed` array are frozen. Names are kept as given (no trim, no case change).

`ciStateOf` does not check its arguments; only `getCiState` and the fake call it.

## The call: `getCiState(sha)`

1. **Argument.** `sha` must be a string of exactly 40 characters `0-9a-f`. Else it rejects with `TypeError` `getCiState: sha must be 40 lower-case hex digits`, before the token is read and with nothing sent. The message never holds the value.
2. **Check runs.** GET `/repos/<owner>/<name>/commits/<sha>/check-runs?filter=latest&per_page=100&page=<p>`, `p` from 1, through `request`.
3. **Statuses.** After every check run page is read: GET `/repos/<owner>/<name>/commits/<sha>/status?per_page=100&page=<p>`, `p` from 1, through `request`. The top-level `state` of this answer is not read: GitHub sends `pending` when the commit has no statuses.
4. **Pages.** For each of the two lists: after page `p`, stop when that page held fewer than 100 items, or when the items read so far are at least that page's `total_count`. Else read page `p + 1`. At most 10 pages (1000 items) per list. When page 10 is read and neither stop holds, reject with `GitHubApiError` `GitHub sent more than 1000 check runs for GET <path>.` (or `... more than 1000 commit statuses ...`), with the status of page 10, method `GET`, `tries: 0`. Edges: a first page of 100 items with `total_count` 100 stops after page 1; 100 items with `total_count` 101 reads page 2; 10 full pages with `total_count` 1000 give 1000 items and no error; 10 full pages with `total_count` 1001 reject. The loop follows no `Link` header.
5. **Answers.** Each page is read through own keys only (`Object.hasOwn`). A check runs page fits when it is a plain object (not an array, not null) whose `total_count` is a safe integer of 0 or more and whose `check_runs` is an array, and each item is a plain object whose `name` is a string, `status` a string, and `conclusion` a string, null, or missing (missing gives null). A status page fits when it is a plain object whose `total_count` is a safe integer of 0 or more and whose `statuses` is an array, and each item is a plain object whose `context` and `state` are strings. Other keys are ignored. A page that does not fit rejects with `GitHubApiError` `GitHub sent check runs HydraLoop cannot read for GET <path>.` or `GitHub sent a commit status HydraLoop cannot read for GET <path>.`, with that page's status, method `GET`, `tries: 0`. The message never holds a value from the answer.
6. **Errors.** In every `GitHubApiError` this call builds, `<path>` and the `path` field are the path with no query: `/repos/<owner>/<name>/commits/<sha>/check-runs` or `/repos/<owner>/<name>/commits/<sha>/status`. An error from `request` (a 404, a 422 for a sha GitHub does not know, a 5xx after its retries, a rate limit) rejects as `request` threw it; nothing more is sent after it.
7. **Result.** `ciStateOf(every check run read, every status read)`, frozen.

It only reads, so it is safe to call again.

## The fake

- `seedCi(sha, ci)` with `ci: { check_runs?: readonly CiCheckRun[]; statuses?: readonly CiCommitStatus[] }` sets the CI of that sha, replacing any earlier seed for it. It keeps frozen copies. It logs nothing. A sha that is not 40 lower-case hex digits throws the same `TypeError` as `getCiState`.
- `getCiState(sha)` rejects with the same `TypeError` for a bad sha; else gives `ciStateOf` of the seeded lists, or `{ state: 'none', failed: [] }` (frozen) for a sha with no seed. It is a read: it logs nothing in `writes`.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/github/ci.test.ts`: from answers shaped like GitHub's real ones, `getCiState` gives `none` (no runs, status answer `state: pending` with no statuses), `success`, `pending` and `failure` with the failed names. |
| 2 | test | `test/core/github/ci.test.ts`: `ciStateOf` follows every rule above: each conclusion and status text, failure over pending, `failed` order and once each, `[]` unless failure, frozen result. |
| 3 | test | `test/core/github/ci.test.ts`: the exact URLs and their order (check run pages, then status pages), and every page edge in step 4, the cap error with its fields included. |
| 4 | test | `test/core/github/ci.test.ts`: a bad sha (upper case, 39 or 41 characters, a non-hex letter, a number, undefined) rejects with the `TypeError`, with no token read and no fetch. |
| 5 | test | `test/core/github/ci.test.ts`: each misfit page and item shape in step 5 rejects with the right message and fields, with no value echoed; a missing `conclusion` reads as null; extra keys are ignored. |
| 6 | test | `test/core/github/ci.test.ts`: a 404 and a 422 from GitHub reject as `request` threw them, and a 422 on the check runs sends no status call. |
| 7 | test | `test/support/fake-github.test.ts` (or a new `test/support/fake-github-ci.test.ts`): `seedCi` and `getCiState` follow "The fake"; neither logs a write; `FakeGitHub` still implements `GitHubClient` (type check). |
| 8 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` all pass. |
| 9 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/github/ci.ts`, `src/core/github/client.ts`, `src/core/github/rest-client.ts`, `test/core/github/ci.test.ts`, files under `test/support/`, `docs/architecture.md`, files under `.hydraloop/specs/HL-311/` and files under `.hydraloop/memory/` (not `archive/`). |
