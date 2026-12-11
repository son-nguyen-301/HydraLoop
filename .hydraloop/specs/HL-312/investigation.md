# Investigation: HL-312 Blocked-by calls

Issue #60. Story 3.4 (#59), epic E3 (#44), Sprint 2. Labels `P0`, `size:small`, `area:github`. Needs #52 (HL-306), closed. No open blocked-by link.

## What exists today

- `src/core/github/client.ts` (D-056, D-062): the `GitHubClient` interface has the issue, label, PR and comment calls. Its header and the `GitHubClient` comment say the CI call of story 3.3 and the calls of story 3.4 come later.
- `src/core/github/rest-client.ts` (D-058 to D-065): `RestGitHubClient` and its private helpers: `toIssue` (one issue answer to a frozen `Issue`, or the misfit `GitHubApiError` `GitHub sent an issue HydraLoop cannot read for <METHOD> <path>.`), `readIssue` (one GET, mapped), `requestOptions`, `issuesPath`, `checkNumber`, `Place`. None is exported. `removeLabel` turns a 404 into ok (D-060).
- `src/core/github/types.ts` (D-057): `Issue.id` is GitHub's internal id. Its comment already says the blocked-by POST takes it (HL-312).
- `src/core/github/request.ts` (D-052 to D-055): `request` and `paginate`. A POST is retried on a 5xx only with `idempotent: true`; GET and DELETE are retried. A non-2xx answer throws `GitHubApiError` with only GitHub's top-level `message`, so a 422's detail in `errors[]` is not in the error.
- `src/core/index.ts`: the barrel exports `github/client.js`, `github/types.js`, `github/request.js`, `github/token.js`, `github/labels.js`. Not `rest-client.js`.
- `test/core/github/comments.test.ts`, `pulls.test.ts`: the test style (fake fetch, fake sleep, fixed now, made-up token, spies on the global fetch and `getToken`).
- `docs/architecture.md` line 54: the client line names the issue, label, PR and comment calls.
- HL-313 (#61) lists `src/core/github/dependencies.ts` in its files: it adds a doc comment there. HL-316 (the fake) needs these calls on the interface.

## GitHub REST facts the calls depend on

Read this run from this repo (read only): `GET /repos/{o}/{r}/issues/60/dependencies/blocked_by` gives 200 and a list of full issue objects (`id`, `number`, `title`, `state`, `user`, `labels`, `milestone`, `repository_url`, and more). `GET` on an issue that does not exist gives 404 `Not Found`. The issue `#63` has 3 open blockers and `issue_dependencies_summary.total_blocked_by` 3.

From GitHub's REST docs (issue dependencies):

- `GET .../issues/{n}/dependencies/blocked_by` lists the blockers, with `per_page` and `page`.
- `POST .../issues/{n}/dependencies/blocked_by` with `{ issue_id }`, the blocker's internal id, adds one. 201 on success. 422 on a bad add.
- `DELETE .../issues/{n}/dependencies/blocked_by/{issue_id}` removes one. 200 on success; 404 when not found.
- A blocker may be an issue in another repo. Its `number` is then that repo's number; its `id` is global.

The issue says a repeat add gives 422 "already exists". The text sits in `errors[]`, which `request` does not keep, and a 422 also comes for other reasons (an issue blocking itself, a limit). So the call cannot tell "already exists" from the error text.

## What the issue asks

1. `listBlockedBy(n)`, `addBlockedBy(n, blockerNumber)`, `removeBlockedBy(n, blockerNumber)` in `src/core/github/dependencies.ts`.
2. The POST takes the blocker's id: look it up first.
3. Adding a link that is there already is ok. The story adds: remove is safe to repeat too, and the list gives each blocker with its state.
4. Acceptance: `test/core/github/dependencies.test.ts` checks the id lookup and the repeat-add case.

## Depth

**small** (the `size:small` label). One area, `src/core/github/`. The `GitHubClient` interface gains 3 calls, as D-056 planned. No decision row changes. Spec and plan are self-checked; the tester writes the tests and a fresh reviewer checks them.

## Open questions, with the picks

- **Where the code lives.** The issue names `dependencies.ts`; every other call lives in `rest-client.ts`, whose helpers are private. Importing `toIssue` from `rest-client.ts` while it imports `dependencies.ts` makes an import cycle. Pick: `dependencies.ts` holds the 3 calls as functions that take a small context (`repo`, the request options, and the issue mapper), plus their checks and messages. `RestGitHubClient` passes its own `toIssue` in and calls them. No helper moves.
- **Repeat add.** Pick: on a 422 from the POST, read the blocked-by list back. When the blocker's id is in it, the call is ok; else the 422 rejects as it is. This does not lean on GitHub's error text (memory `github/writes-may-have-run.md`: read the state back). Since a repeat is ok, the POST is marked `idempotent: true`: a 5xx is retried, and a retry after a hidden success gets the 422 and the read back.
- **Repeat remove.** Pick: on a 404 from the DELETE, read the list back. When the blocker is not in it, ok; else the 404 rejects. A list that fails (the issue does not exist) rejects with its own error. This is stricter than `removeLabel` (D-060), which takes any 404, because a wrong issue number must not pass.
- **Return types.** `listBlockedBy` gives `Issue[]` (each with `state`), in GitHub's order, every page. `addBlockedBy` and `removeBlockedBy` give nothing (`Promise<void>`), like `addLabels` and `removeLabel`.
- **Self block.** Not checked here. GitHub answers 422, the read back does not find it, and the 422 rejects.
- **Cross-repo blockers.** Listed as GitHub gives them. `Issue` has no repo field, so their `number` is another repo's. The queue needs only the state. Not changed here; noted in the doc comment.
