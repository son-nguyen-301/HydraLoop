# Investigation: HL-310 Comment calls - list, create, update

Issue #57. Story 3.3 (#55), epic E3 (#44), Sprint 2. Labels `P0`, `size:small`, `area:github`. Needs #52 (HL-306), closed.

## What exists today

- `src/core/github/client.ts` (D-056, D-062): the `GitHubClient` interface has the 5 issue calls, the 4 label calls and the 5 PR calls. Its header and interface comments say the comment and CI calls of story 3.3 and the calls of story 3.4 come later. `ClientOptions.login` is the bot's login, read by the `updateIssue` guard. `UpdateIssueOptions` is `{ force?: boolean }`.
- `src/core/github/types.ts` (D-057): `Comment` is already defined (HL-305): `id`, `author`, `body`, `created_at`, `updated_at`. Its comments say `updateComment` takes `id` and HL-310 returns `updated_at`. It fits the marker queries' `{ author, created_at, body }` (D-039) as it is.
- `src/core/github/rest-client.ts` (D-058 to D-063): the issue, label and PR calls. Module helpers: `isObject`, `isNumber`, `isTitle`, `readOwn`, `readObject`, `foldAscii`, `field`, `requestOptions`, `issuesPath`, `checkNumber`, `answerError`, `readIssue`, `toIssue`, `toPullRequest`. `updateIssue` holds the D-059 guard: with no `login` it refuses at once with `HydraError` `USAGE`; else it reads the issue and refuses when the author, A-Z folded, is not the login. Argument checks give a `TypeError` with a fixed message before the token is read.
- `src/core/github/request.ts` (D-052 to D-055): `request` and `paginate`. POST is not retried on a 5xx unless `idempotent: true`; PATCH and GET are. `paginate` sets `per_page=100` and follows `Link` `next`.
- `src/core/markers/query.ts` (D-039): `latestMarker` and `lastApprovedStage` read `{ author, created_at, body }`, compare `created_at` with `Date.parse`.
- `src/core/index.ts`: the barrel exports `github/client.js` and `github/types.js`, so a new type in `client.ts` is exported with no change there.
- `test/core/github/pulls.test.ts`, `issues.test.ts`: the test style (fake fetch, fake sleep, fixed now, made-up token, spies on the global fetch and `getToken`).
- `test/core/github/client.test.ts` checks the calls by name (a list of the first 9); new calls do not break it.
- `docs/architecture.md` line 54: the client line names the issue, label and PR calls.

## GitHub REST facts the calls depend on

- `GET /repos/{o}/{r}/issues/{n}/comments` lists the comments of an issue or a PR (the conversation, not the review comments on the diff). It takes `since`, `per_page` and `page`, no `sort`. GitHub gives them in ascending id order.
- `POST /repos/{o}/{r}/issues/{n}/comments` with `{ body }` makes one. A body that is empty gets 422.
- `PATCH /repos/{o}/{r}/issues/comments/{comment_id}` with `{ body }` changes one. The path has no issue number.
- `GET /repos/{o}/{r}/issues/comments/{comment_id}` reads one.
- A comment answer has `id`, `user` (`null` for a deleted user), `body`, `created_at`, `updated_at`, and more.

## What the issue asks

1. `listComments(n)`, `createComment(n, body)`, `updateComment(id, body)` for issues and PRs, in `rest-client.ts`.
2. `listComments` paginates and returns author, created_at, updated_at and body, ready for the marker queries of E2.
3. Sort by `created_at`, oldest first.
4. Acceptance: `test/core/github/comments.test.ts` checks pagination and order.

## Depth

**small** (the issue's `size:small` label). One area, `src/core/github/`. The `GitHubClient` interface gains 3 calls, as D-056 planned ("later stories add theirs"), and `Comment` is already set (D-057). No decision row changes. Spec and plan are self-checked; the tester writes the tests and a fresh reviewer checks them.

## Open questions, with the picks

- **Does `updateComment` get the `updateIssue` guard?** Hard rule 5 and never-rule `issue-text` (D-046) say never edit issue text you did not write. A comment by Son on an issue is text he wrote. Pick: yes, the same guard as D-059, with `options.force` to skip it. With no `login` it refuses with nothing sent; else it reads the comment once (`GET .../issues/comments/<id>`) and refuses when the author does not match. A new draft decision.
- **Order.** Pick: a stable sort on `Date.parse(created_at)`, oldest first; equal times keep GitHub's order. A `created_at` that `Date.parse` cannot read makes the answer a misfit, so the sort is always defined.
- **Retries.** `createComment` is a POST and keeps the default (not retried on a 5xx; the error says the change may have gone through), as memory `github/writes-may-have-run.md` says. `updateComment` is a PATCH with the same body each try, so a retry is safe and keeps the default.
- **Body rule.** GitHub refuses an empty body. Pick: the body must be text that is not blank, the same rule as a title, checked before the token is read.
- **`since`.** Not asked. Not added.
- **The comment mapping.** One function, `toComment`, like `toIssue`, used for every answer. A `null` user gives author `''` (as `toIssue` does), a missing or `null` body gives `''`.
