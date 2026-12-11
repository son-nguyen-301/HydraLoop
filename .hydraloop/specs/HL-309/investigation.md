# Investigation: HL-309 PR calls - open, get, list, mark ready, merge

Issue #56. Story 3.3 (#55), epic E3 (#44), Sprint 2. Labels `P0`, `size:feature`, `area:github`. Needs #52 (HL-306), closed.

## What exists today

- `src/core/github/client.ts` (D-056, D-059): the `GitHubClient` interface has the 5 issue calls and the 4 label calls. Its comment says stories 3.3 and 3.4 add theirs. It has no PR call yet. `createClient` checks `config.repo` and the options and builds `RestGitHubClient`.
- `src/core/github/types.ts` (D-057): `PullRequest` is already defined (HL-305): `number`, `title`, `state`, `draft`, `merged` (`merged_at !== null`), `merged_at`, `head_ref`, `head_sha`, `base_ref`, `labels`, `mergeable` (`null` while GitHub works it out and always from a list answer), `mergeable_state` (`''` from a list answer). Its comments say HL-309 lists with `head=<owner>:<ref>`.
- `src/core/github/rest-client.ts` (D-058 to D-060): the issue and label calls. Module helpers: `isObject`, `isNumber`, `isTitle`, `readOwn`, `readNames`, `foldAscii`, `misfit`, `field`, `toIssue`, `requestOptions`, `issuesPath`, `checkNumber`. Argument checks give a `TypeError` with a fixed message before the token is read.
- `src/core/github/request.ts` (D-052 to D-055): `request` and `paginate`. PUT and PATCH are retried on a 5xx by default; POST only with `idempotent: true`. `idempotent: false` turns that off for any method. A write whose try got a 5xx says "The change may have gone through". `GitHubApiError` has `status`, `method`, `path`, `tries`, and a public constructor.
- `src/core/index.ts`: the barrel exports `github/request.js`, `github/types.js`, `github/client.js`, `github/labels.js`.
- `test/core/github/client.test.ts` and `client-types.test.ts` (HL-305): check that the client has the 9 calls and their types. They check by name, so 5 new calls do not break them.
- `docs/architecture.md` line 54: the client line names the issue and label calls.
- Backlog #451 (P3): the issue calls' argument checks still run `Array.isArray` outside the `try`, so a revoked Proxy leaks its own error. Memory `github/fixed-errors-cover-proxy-traps.md` says new checks put every step in one `try`.

## GitHub REST facts the calls depend on

- `POST /repos/{o}/{r}/pulls` takes `title`, `head`, `base`, `body`, `draft`. A second PR for the same head gets 422.
- `GET /repos/{o}/{r}/pulls/{n}` gives the full PR, with `mergeable` and `mergeable_state`.
- `GET /repos/{o}/{r}/pulls?state=&head=<owner>:<ref>` lists PRs. A list item has no `mergeable`, `mergeable_state` or `merged`.
- `PATCH /repos/{o}/{r}/pulls/{n}` takes `title`, `body`, `state`, `base`. GitHub's docs list no `draft` key, and LOOP.md section 9 says the REST API cannot turn a draft into a ready PR. So `markReady` must read the answer and fail when the PR is still a draft. This is step 2 of the issue: "if GitHub refuses, report it so the caller can stop".
- `PUT /repos/{o}/{r}/pulls/{n}/merge` takes `merge_method`, `commit_title`, `commit_message`, `sha`. It gives 200 `{ sha, merged, message }`. 405: not mergeable (GitHub's message says why). 409: the head is not `sha`. Memory `github/writes-may-have-run.md`: a merge that worked behind a 502 gets a 405 on a retry, so the PUT must not be retried on a 5xx.

## What the issue asks

1. `openPullRequest({ head, base, title, body, draft })`, `getPullRequest(n)`, `listPullRequests({ state, head })`, `markReady(n)`, `mergePullRequest(n, { method: squash, title })` in `rest-client.ts`.
2. Return the head sha, draft flag, mergeable state and labels: the `PullRequest` type.
3. `markReady`: `PATCH /pulls/{n}` with `draft: false`; if GitHub refuses, report it so the caller can stop.
4. Merge passes `sha`, so a PR that changed since the check is not merged.
5. Acceptance: `test/core/github/pulls.test.ts` checks the request bodies and the not-mergeable error.

Story 3.3 adds: `openPullRequest` creates a draft PR from the task branch to main; `markReady` uses the REST update call; `mergePullRequest` squash-merges with the PR title and fails clearly when GitHub says it is not mergeable. A PR's label calls are the issue label calls.

## Depth

**feature** (the issue's `size:feature` label). One area, `src/core/github/`. The `GitHubClient` interface gains 5 calls and their input types, so the API changes: a short design stage, with a fresh reviewer. No decision row changes: D-056 says later stories add their calls, and D-057 already set `PullRequest`. No park.

## Open questions, with the picks

- **Draft by default.** The story says a draft PR, but REST cannot mark it ready (LOOP.md section 9). Pick: `draft` is optional and defaults to `false`; a caller may ask for a draft.
- **How markReady reports a refusal.** Pick: it sends the PATCH, maps the answer, and when the PR is still a draft throws `GitHubApiError` (`GITHUB_ERROR`) with a fixed message that says to mark it ready on github.com.
- **The not-mergeable error.** Pick: a 405 or 409 from the merge PUT is rethrown as `GitHubApiError` with the same `status`, `method`, `path` and `tries`, and a message that starts with what went wrong (`GitHub did not merge #<n>: ...`), then GitHub's own line. A 200 answer whose `merged` is not `true` throws the same way. A caller tells the cases apart by `status`.
- **Merge retry.** Pick: `idempotent: false`, so a 5xx is not retried and the error says the change may have gone through.
- **What merge gives.** Pick: `{ sha }`, the merge commit, which verify checks out (LOOP.md section 16).
- **Branch names.** `head` and `base` are refused when they hold `:` (a fork form, `owner:ref`), white space or a control character. The list sends `head=<owner>:<ref>` with the repo owner.
- **The merge sha.** Required: 40 hex digits.
- **Merge method.** `squash`, `merge` or `rebase`; default `squash` (`merge.method` in `hydraloop.yaml`).
- **The PR mapping.** One function, `toPullRequest`, like `toIssue`, used for every answer.
