# Spec: HL-310 Comment calls - list, create, update

## Goal

The real GitHub client (`RestGitHubClient` in `src/core/github/rest-client.ts`) makes the 3 comment calls of the `GitHubClient` interface through `request` and `paginate`: `listComments`, `createComment` and `updateComment`. They work on issues and PRs. Each comment answer maps to the `Comment` type (D-057), so a list feeds the marker queries (D-039) as it is. `listComments` reads every page and gives the comments oldest first. `updateComment` refuses to change a comment another user wrote, as `updateIssue` does for issue text (D-059).

## In scope

- The 3 calls in the `GitHubClient` interface and a new `UpdateCommentOptions` type in `src/core/github/client.ts`.
- The 3 calls, one mapping `toComment` and one read `readComment` in `rest-client.ts`.
- The header comments of `client.ts` and `rest-client.ts`, the `GitHubClient` comment, and the `Comment` field comments in `types.ts` that name HL-310. The `client.ts` comments still say the CI call of story 3.3 (HL-311) and the calls of story 3.4 come later.
- The client line in `docs/architecture.md`.
- Draft decisions in `decisions.md`.
- The acceptance tests in `test/core/github/comments.test.ts`.

## Out of scope

- PR review comments on the diff (`/pulls/{n}/comments`).
- The `since` param, deleting a comment, reactions.
- The CI call (HL-311), the fake GitHub (HL-316), the bot login (HL-308), the marker queries (D-039, done).
- A command that calls these (E5).
- Backlog #451 (the issue calls' Proxy checks).

## Behaviour

`P` is `/repos/<owner>/<name>`, from `client.repo` as it is. `opts` is the request options the client passes on (the own `fetch`, `sleep`, `now`, `token`, `log` it keeps; never `login`), as in D-058. Every call is async: a wrong argument rejects the promise; no call throws before it returns its promise. A `TypeError` message is fixed and never holds the value. No call reads the token or sends anything before every check passes. Checks run in the order listed; the first failure wins.

### Kinds

- A **number** is a safe integer of 1 or more (the issue calls' rule).
- A **body** is a string with at least one character that is not white space (`/\S/`, the title rule).
- An **object** is a value whose `typeof` is `object`, not `null`, not an array. The object check, and then for each key `Object.hasOwn` and the read, sit in a `try`; any step that throws (a getter, a Proxy trap, a revoked Proxy) fails with the message of the step it was on: the object message, or the key's message.
- A key is **given** when it is own and its value is not `undefined`. An inherited key is not given.

### listComments(number)

| Step | Check | Message |
| --- | --- | --- |
| 1 | `number` is a number | `listComments: number must be a whole number of 1 or more` |

Then `paginate(P/issues/<n>/comments, {}, opts)`: no param but the `per_page` that `paginate` sets; no `sort`, no `since`. Each item maps through `toComment` with method `GET`, path `P/issues/<n>/comments` and status 200, in the order read. Then the list is sorted by `Date.parse(created_at)`, smallest first, with a stable sort: two comments with the same time in ms keep the order GitHub gave. It gives a new plain array (not frozen) of frozen comments. An empty list gives `[]`. A misfit item fails the whole call; no partial list.

### createComment(number, body)

| Step | Check | Message |
| --- | --- | --- |
| 1 | `number` is a number | `createComment: number must be a whole number of 1 or more` |
| 2 | `body` is a body | `createComment: body must be text that is not blank` |

Then `request('POST', P/issues/<n>/comments, { body }, opts)`, with only the `body` key, the text as given (not trimmed). A POST is not retried on a 5xx (D-053): a retry would post the comment twice. The error then says the change may have gone through, and the caller reads the comments before it tries again. The answer maps through `toComment` with method `POST`, path `P/issues/<n>/comments` and the answer's status.

### updateComment(id, body, options?)

| Step | Check | Message |
| --- | --- | --- |
| 1 | `id` is a number | `updateComment: id must be a whole number of 1 or more` |
| 2 | `body` is a body | `updateComment: body must be text that is not blank` |
| 3 | `options` is `undefined`, or an object (`null` is refused) | `updateComment: options must be an object` |
| 4 | `force` not given, or `true` or `false` | `updateComment: options.force must be true or false` |

Then the guard, unless `force` is `true`:

1. No `login` option on the client: reject with `HydraError` code `USAGE`, message `updateComment: HydraLoop does not know its own login, so it does not change comment <id>.` Nothing is sent and the token is not read.
2. Else read the comment once: `request('GET', P/issues/comments/<id>, undefined, opts)`, mapped through `toComment` with method `GET` and that path. A failed read rejects with its error as it is, and no PATCH is sent.
3. The author is `''`, or the author with only A-Z folded is not the login folded the same way (D-039): reject with `HydraError` code `USAGE`, message `updateComment: comment <id> was written by another user, and HydraLoop never edits text it did not write.` No PATCH is sent.

Then `request('PATCH', P/issues/comments/<id>, { body }, opts)`, with only the `body` key. A PATCH may be retried on a 5xx (D-053); it sends the same body each try, so that is safe. The answer maps through `toComment` with method `PATCH`, that path and the answer's status.

With `force: true` the guard is skipped: one PATCH, no GET, and no `login` needed.

The path has no issue number: GitHub finds a comment by its id alone.

### toComment

Maps one comment answer to a frozen `Comment` with exactly the keys `id`, `author`, `body`, `created_at`, `updated_at`, in that order. It reads own keys only.

| Field | Answer | Gives |
| --- | --- | --- |
| `id` | `id`, a number (safe integer of 1 or more) | the same |
| `author` | `user` missing or `null` | `''` |
| `author` | `user` an object with an own string `login` | that login, as it is |
| `body` | `body` missing or `null` | `''` |
| `body` | `body` a string | the same, `''` kept |
| `created_at` | a string that `Date.parse` reads to a finite number | the string as it is |
| `updated_at` | a string that `Date.parse` reads to a finite number | the string as it is |

Anything else (the answer is not an object; `id` missing, `0`, not a whole number; `user` not an object or `null`, or with a `login` that is missing or not a string; `body` not a string or `null`; `created_at` or `updated_at` missing, not a string, or a string `Date.parse` cannot read) throws `GitHubApiError` with message `GitHub sent a comment HydraLoop cannot read for <METHOD> <path>.`, `status` the answer's status (200 for a list item), `method` and `path` as given, `tries: 0`. The message never holds a value from the answer. Other keys of the answer are dropped.

### Errors from GitHub

A non-2xx answer (a 404, a 422) rejects with the error from `request` as it is: `GitHubApiError`, code `GITHUB_ERROR`.

### Types

- `GitHubClient` gains:
  - `listComments(number: number): Promise<Comment[]>`
  - `createComment(number: number, body: string): Promise<Comment>`
  - `updateComment(id: number, body: string, options?: UpdateCommentOptions): Promise<Comment>`
- `UpdateCommentOptions` in `client.ts`: `{ readonly force?: boolean }`, exported, so the barrel exports it.
- `Comment` in `types.ts` is not changed, only its field comments.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/github/comments.test.ts`: `listComments` reads every page (two pages through a `Link` `next`, `per_page=100`, no other param), maps each item, and gives the comments sorted by `created_at`, oldest first, with ties in GitHub's order, including when GitHub gives them out of order and when two times are equal in ms but differ as text. Number check. An empty list. |
| 2 | test | `comments.test.ts`: `createComment` sends one POST with `{ body }` only, the body as given, and maps the answer; a 502 is not retried and the error ends with the "may have gone through" line; a 422 rejects with the `request` error; the checks and their order; nothing is sent and the token is not read on a failed check. |
| 3 | test | `comments.test.ts`: `updateComment` sends one PATCH with `{ body }` only to `P/issues/comments/<id>` after one GET of the same path when the author matches (A-Z folded; the Kelvin sign does not match `k`); refuses with `USAGE` and no PATCH when the author differs or is `''`; refuses with `USAGE` and nothing sent with no `login`; `force: true` sends one PATCH with no GET and no login; a 502 on the PATCH is retried; a 404 on the GET rejects with no PATCH; the checks and their order, with a getter that throws, a Proxy whose trap throws and a revoked Proxy on `options`. |
| 4 | test | `comments.test.ts`: `toComment` through each call: the 5 keys in order, frozen, extra keys dropped, `null` user and body give `''`; each misfit case gives the fixed message with the right `status`, `method`, `path` and `tries: 0`, and never echoes a probe value. |
| 5 | test | `comments.test.ts` type checks in `npm run typecheck`: the 3 calls on `GitHubClient` with their types, and `UpdateCommentOptions` from `client.ts` and the core barrel. |
| 6 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` pass. |
| 7 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/github/client.ts`, `src/core/github/rest-client.ts`, `src/core/github/types.ts`, `docs/architecture.md`, `test/core/github/comments.test.ts`, files under `.hydraloop/specs/HL-310/`, and files under `.hydraloop/memory/` (not `archive/`). |
| 8 | command | `grep -niE "graphql"` on `client.ts` and `rest-client.ts` finds nothing; `grep -c "HL-310"` on `client.ts` and `rest-client.ts` gives 0 (no "comes later" note left for this task). |
| 9 | command | `grep -n "comment" docs/architecture.md` shows the client line names the comment calls and the guard. |
| 10 | command | `grep -c "^| D-0NN" .hydraloop/specs/HL-310/decisions.md` gives 2 or more. |
