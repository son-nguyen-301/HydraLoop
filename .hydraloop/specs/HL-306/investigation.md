# Investigation: HL-306 Issue calls - list, get, create, update, close

Issue #52. Story 3.2 (#50), epic E3 (#44), Sprint 2. Labels `P0`, `size:feature`, `area:github`.

## What exists today

- `src/core/github/client.ts` (HL-305, D-056): the `GitHubClient` interface with the five issue calls and their input types (`IssueQuery`, `NewIssue`, `IssueFields`, `UpdateIssueOptions`), `ClientOptions` (`fetch`, `sleep`, `now`, `token`, `log`, `login`) and `createClient`. `createClient` checks `config.repo` with `repoName` and `options.login`, and keeps a frozen copy of the six own options. It does not check the type of `fetch`, `sleep`, `now`, `token` or `log`.
- `src/core/github/rest-client.ts`: `RestGitHubClient`. Every call rejects with `INTERNAL` `GitHubClient.<call> is not built yet (<task>).` The five issue calls name HL-306.
- `src/core/github/types.ts` (D-057): `Issue` is `{ id, number, title, body, state, author, labels, milestone }`, readonly, snake_case, `body` `''` for null, `labels` as names, `milestone` as a number or null. `CloseReason` is `completed | not_planned`.
- `src/core/github/request.ts`: `request(method, path, body?, options?)` (D-052 to D-054) and `paginate(path, params?, options?)` (D-055). A POST is not retried on a 5xx unless `idempotent: true`; a write that may have run says so in its error. `GitHubApiError` has `status`, `method`, `path`, `tries`.
- `src/core/markers/query.ts`: `foldLogin`, a private A-Z-only fold (memory `markers/ascii-login-fold.md`). Not exported.
- `test/core/github/client.test.ts` (approved in HL-305): items 6 and 7 expect each of the 9 calls to reject with "not built yet". Once the issue calls work, the parts of these tests that cover the 5 issue calls no longer hold.
- No fake GitHub yet (HL-316). The request and paginate tests use a fake `fetch` that gives fresh `Response` objects; this task does the same.

## What the issue asks

1. `listIssues({ state, labels, milestone })`, `getIssue(n)`, `createIssue({ title, body, labels, milestone })`, `updateIssue(n, fields)`, `closeIssue(n, reason)` in `rest-client.ts`.
2. Drop items with a `pull_request` field from list results.
3. Keep the author login, so the core can check "did I write this".
4. Map REST answers to `Issue` in one function.
5. `updateIssue` refuses a body change when the author is not the bot login and force is not set. D-056 widens this to the title (hard rule 5) and says the guard fails closed with no login.
6. Acceptance: `test/core/github/issues.test.ts` checks that PRs are dropped from the list and that the body guard works.

The HL-305 review left a note on this issue (comment on #52, run 20261211-1520-5dc3): `createClient` reads `config.repo` and each option with plain property reads, so a getter that throws reaches the caller as its own error; and it does not check `fetch`, `sleep`, `now`, `token` or `log`, so `{ fetch: 'x' }` fails only inside `request`. This task is the first to pass these options to `request`, so it closes the note in `createClient`.

## Depth

**feature.** New behaviour (five working calls and the guard) in one area. No new module or file format. The interface, the types and the guard rule are already set by D-056 and D-057, so no data or API changes and no design stage. One choice is new and goes in a draft decision: the error code of a guard refusal. Spec and plan get fresh reviewers.

## Open questions, with the picks

- **Error code of a guard refusal.** The codes are fixed (D-008). `USAGE` (exit 23): the caller asked for a change HydraLoop never makes. `INTERNAL` means a bug, `GITHUB_ERROR` means GitHub failed. Pick `USAGE`, in a draft decision.
- **A list answer HydraLoop cannot read.** `paginate` gives only items, not the page status. Pick: a `GitHubApiError` with `status: 200` (a list page that worked is a 200), `tries: 0`, like `paginate`'s own answer errors.
- **getIssue on a PR number.** GitHub's issue endpoint also gives PRs. The issue asks only the list to drop them. Pick: out of scope; getIssue maps what GitHub gives.
- **A label name with a comma in the list filter.** GitHub reads `labels` as a comma list, so such a name cannot be filtered. Pick: a `TypeError`.
