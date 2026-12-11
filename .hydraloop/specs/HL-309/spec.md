# Spec: HL-309 PR calls - open, get, list, mark ready, merge

## Goal

The real GitHub client (`RestGitHubClient` in `src/core/github/rest-client.ts`) makes the 5 PR calls of the `GitHubClient` interface through `request` and `paginate`: `openPullRequest`, `getPullRequest`, `listPullRequests`, `markReady` and `mergePullRequest`. Each PR answer maps to the `PullRequest` type (D-057), with the head sha, the draft flag, the mergeable state and the labels. Merge passes the head sha and fails clearly when GitHub will not merge. `markReady` reports when GitHub leaves the PR a draft, so the caller can stop.

## In scope

- The 5 calls and their input types in `src/core/github/client.ts` (`NewPullRequest`, `PullRequestQuery`, `MergeOptions`, `PullRequestListState`, `MergeMethod`), and `MergeResult` in `src/core/github/types.ts`.
- The 5 calls, one mapping `toPullRequest`, and a `readObject` check helper in `rest-client.ts`.
- The header comments of `client.ts` and `rest-client.ts`, and the comments in `types.ts` that name HL-309. The `client.ts` comments still say the comment and CI calls of story 3.3 (HL-310, HL-311) and the calls of story 3.4 come later.
- The client line in `docs/architecture.md`.
- Draft decisions in `decisions.md`.

## Out of scope

- Comment calls (HL-310), CI state (HL-311), the fake GitHub (HL-316), the bot login (HL-308).
- PR labels: the label calls of HL-307 already work on a PR number.
- A command that calls these (`pr open`, land: E5).
- GraphQL, or any other way to mark a PR ready (hard rule 2, D-003).
- Closing a PR, changing its title, body or base, and a commit message on merge.
- Backlog #451 (the issue calls' Proxy checks). The new checks follow memory `github/fixed-errors-cover-proxy-traps.md` on their own.

## Story 3.3 criterion "markReady turns a draft into a ready PR using the REST update call"

GitHub's REST update call has no `draft` key, so it cannot do this (LOOP.md section 9). This task meets the criterion only as far as REST allows: `markReady` sends the REST update call and, when the PR is still a draft, fails with a fixed message so the caller stops. The PR body says so under "Found, not fixed".

The story also says `openPullRequest` creates a draft. Here a draft is opened only with `draft: true` (item 1); the default is `false`, as LOOP.md section 9 says and design option 1 picks. The PR body says this too.

## Behaviour

`P` is `/repos/<owner>/<name>`, from `client.repo` as it is. `opts` is the request options the client passes on (the own `fetch`, `sleep`, `now`, `token`, `log` it keeps; never `login`), as in D-058. Every call is async: a wrong argument rejects the promise; no call throws before it returns its promise. A `TypeError` message is fixed and never holds the value. No call reads the token or sends anything before every check passes. Checks run in the order listed; the first failure wins.

### Kinds

- A **number** is a safe integer of 1 or more. Else `<call>: number must be a whole number of 1 or more` (the issue calls' rule and message).
- An **object** is a value whose `typeof` is `object`, not `null`, not an array. The `typeof` check, `Array.isArray`, and then for each key `Object.hasOwn` and the read, each sit in a `try`; any step that throws (a getter, a Proxy trap, a revoked Proxy) fails with the message of the step it was on: the object message, or the key's message.
- A key is **given** when it is own and its value is not `undefined`. An inherited key is not given.
- A **branch** is a string of 1 or more characters with no `:`, no character that `\s` matches, and no control character (U+0000 to U+001F, U+007F).
- A **title** is a string with at least one character that is not white space (`/\S/`).
- A **body** is a string, `''` allowed.
- A **sha** is 40 lower-case hex digits, `/^[0-9a-f]{40}$/`.

### openPullRequest(input)

| Step | Check | Message |
| --- | --- | --- |
| 1 | `input` is an object | `openPullRequest: input must be an object` |
| 2 | `head` given and a branch | `openPullRequest: input.head must be a branch name with no :, white space or control character` |
| 3 | `base` given and a branch | `openPullRequest: input.base must be a branch name with no :, white space or control character` |
| 4 | `title` given and a title | `openPullRequest: input.title must be text that is not blank` |
| 5 | `body` given and a body | `openPullRequest: input.body must be text` |
| 6 | `draft` not given, or `true` or `false` | `openPullRequest: input.draft must be true or false` |

Then `request('POST', P/pulls, { title, head, base, body, draft }, opts)`, keys in that order, `draft` `false` when not given. Other keys of `input` are not sent. A POST is not retried on a 5xx (D-053): a second POST for the same head gets 422, and the error says the change may have gone through. The caller then looks for the PR with `listPullRequests({ head })`. The answer maps through `toPullRequest` with `POST P/pulls` and the answer's status.

### getPullRequest(number)

Step 1: `number` is a number (`getPullRequest: number must be ...`). Then `request('GET', P/pulls/<n>, undefined, opts)`; the answer maps through `toPullRequest`.

### listPullRequests(query?)

| Step | Check | Message |
| --- | --- | --- |
| 1 | `query` is `undefined`, or an object (`null` is refused) | `listPullRequests: query must be an object` |
| 2 | `state` not given, or `open`, `closed` or `all` | `listPullRequests: query.state must be open, closed or all` |
| 3 | `head` not given, or a branch | `listPullRequests: query.head must be a branch name with no :, white space or control character` |

Then `paginate(P/pulls, params, opts)` with `params` `{ state }` (default `open`), plus `head: '<owner>:<head>'` (the repo owner as in `client.repo`) when given. No `sort` and no other param; GitHub's order is kept. Each item maps through `toPullRequest` with `GET P/pulls` and status 200. It gives a new plain array.

### markReady(number)

Step 1: `number` is a number (`markReady: number must be ...`). Then `request('PATCH', P/pulls/<n>, { draft: false }, opts)`. PATCH may be retried on a 5xx (D-053); sending it twice is safe. The answer maps through `toPullRequest` with `PATCH P/pulls/<n>`.

- The mapped PR has `draft: false`: resolves it.
- `draft: true`: rejects with `GitHubApiError`, `status` the answer's status, `method` `PATCH`, `path` `P/pulls/<n>`, `tries: 0`, message `GitHub left #<n> a draft: the REST API cannot mark a pull request ready. Mark it ready on github.com.`
- A non-2xx answer (a 404, a 422) rejects with the error from `request` as it is.

### mergePullRequest(number, options)

| Step | Check | Message |
| --- | --- | --- |
| 1 | `number` is a number | `mergePullRequest: number must be a whole number of 1 or more` |
| 2 | `options` is an object | `mergePullRequest: options must be an object` |
| 3 | `sha` given and a sha | `mergePullRequest: options.sha must be 40 lower-case hex digits` |
| 4 | `title` given and a title | `mergePullRequest: options.title must be text that is not blank` |
| 5 | `method` not given, or `merge`, `squash` or `rebase` | `mergePullRequest: options.method must be merge, squash or rebase` |

Then `request('PUT', P/pulls/<n>/merge, { merge_method, commit_title, sha }, { ...opts, idempotent: false })`, keys in that order, `merge_method` `squash` when not given. Not retried on a 5xx or a network error: GitHub may have merged, and a retry would get a 405. The error from `request` says the change may have gone through; the caller reads `getPullRequest(n).merged` before it tries again.

Errors from `request`:

- `GitHubApiError` with `status` 405: rejects with a new `GitHubApiError` with the same `status`, `method`, `path` and `tries`, no `cause`, and the message `GitHub did not merge #<n>: it is not mergeable. <the first error's message>`.
- `status` 409: the same, with `the head changed since the check` in place of `it is not mergeable`.
- Any other error: rejects with it as it is.

Example: a 405 with body `{"message":"Pull Request is not mergeable"}` on #7 gives `GitHub did not merge #7: it is not mergeable. GitHub answered 405 to PUT /repos/o/r/pulls/7/merge: Pull Request is not mergeable.`, status 405, tries 1.

A 2xx answer is read in this order. All errors here have the answer's status, `method` `PUT`, the path and `tries: 0`.

1. Not an object, an own `merged` that is not a boolean (missing counts), or an own `sha` that is not a string (missing counts): `GitHub sent a merge answer HydraLoop cannot read for PUT <path>.`
2. `merged: false`: `GitHub did not merge #<n>: it answered merged false.`
3. Else resolves a frozen `MergeResult` `{ sha }`, the answer's `sha` as it is. No other key.

### The mapping (`toPullRequest`)

Own keys only, also on `head` and `base`. A frozen `PullRequest` with exactly the D-057 fields in the type's order (`number`, `title`, `state`, `draft`, `merged`, `merged_at`, `head_ref`, `head_sha`, `base_ref`, `labels`, `mergeable`, `mergeable_state`); `labels` is a frozen array. Any other key is left out.

| Field | From | Fits when |
| --- | --- | --- |
| (the answer) | — | an object, not `null`, not an array |
| `number` | `number` | a safe integer of 1 or more |
| `title` | `title` | a string |
| `state` | `state` | `open` or `closed` |
| `draft` | `draft` | a boolean; missing gives `false` |
| `merged_at` | `merged_at` | a string or `null`; missing gives `null` |
| `merged` | — | `merged_at !== null` |
| `head_ref`, `head_sha` | `head.ref`, `head.sha` | `head` an object; both strings |
| `base_ref` | `base.ref` | `base` an object; `ref` a string |
| `labels` | `labels` | missing gives `[]`; else an array whose items are strings or objects with a string `name` |
| `mergeable` | `mergeable` | a boolean or `null`; missing gives `null` |
| `mergeable_state` | `mergeable_state` | a string; missing gives `''` |

When it does not fit: `GitHubApiError` `GitHub sent a pull request HydraLoop cannot read for <METHOD> <path>.`, with the answer's status (200 for a list item), the method and path of the call, and `tries: 0`. The message never holds a value from the answer.

## Acceptance items

Each item names one proof type. All tests use a fake `fetch`, a fake `sleep`, a fixed `now` and a made-up token (`test-token-1`); none calls GitHub. Clients come from `createClient({ repo: 'o/r' }, options)`.

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/github/pulls.test.ts`: `openPullRequest({ head: 'hl/309-pr-calls', base: 'main', title: 'HL-309: PR calls', body: 'Closes #56' })` sends one `POST /repos/o/r/pulls` with body exactly `{"title":"HL-309: PR calls","head":"hl/309-pr-calls","base":"main","body":"Closes #56","draft":false}` and resolves the mapped PR. With `draft: true` the body has `"draft":true`. An extra input key is not sent. A 502 is sent once and rejects with `GitHubApiError` status 502 whose message ends with `The change may have gone through; check before you try again.` |
| 2 | test | `pulls.test.ts`: `openPullRequest` argument checks, each with its fixed message from the spec table, before the token is read: `input` `null`, an array, a string, a revoked Proxy; `head` missing, `''`, `o:feature`, `a b`, `a\tb`, `a\u0000b`, `a\u007fb`, a number, inherited (`Object.create({ head: 'x' })`), a getter that throws, a Proxy whose `getOwnPropertyDescriptor` trap throws; `base` with the same bad values; `title` missing, `''`, `'  '`, a number; `body` missing, `null`, a number; `draft` `'yes'`, `1`, `null`. The first failure wins: `{ head: '', base: '' }` gives the head message. `body: ''` and a branch with `/`, `.` and non-ASCII letters (`hl/é-1`) are taken. |
| 3 | test | `pulls.test.ts`: `getPullRequest(7)` sends `GET /repos/o/r/pulls/7` and maps a full answer to a frozen `PullRequest` with exactly the 12 fields in order, `labels` frozen, extra keys left out; `draft`, `merged_at`, `labels`, `mergeable` and `mergeable_state` missing give `false`, `null`, `[]`, `null` and `''`; `merged_at` a string gives `merged: true`; a label may be a string. Each misfit (answer `null`, an array or a string; `number` 0, 1.5 or a string; `title` a number; `state` `merged`; `draft` `'false'`; `merged_at` a number; `head` missing, `null` or without `sha`; `head.ref` a number; `base` missing or `base.ref` missing; `labels` not an array or an item without a string `name`; `mergeable` `'yes'`; `mergeable_state` `null`; `head` only under a `__proto__` key from `JSON.parse`) rejects with `GitHubApiError` `GitHub sent a pull request HydraLoop cannot read for GET /repos/o/r/pulls/7.`, status 200, `tries: 0`. A bad number (0, 1.5, `'7'`, `null`) rejects with its `TypeError` before the token is read. |
| 4 | test | `pulls.test.ts`: `listPullRequests()` sends `GET /repos/o/r/pulls` with exactly `state=open` and `per_page=100`; `{ state: 'all', head: 'hl/309-pr-calls' }` sends `state=all`, `head=o:hl/309-pr-calls` (as read back by `URLSearchParams`) and `per_page=100`. It follows a `next` link and gives the mapped PRs of both pages in order, with `mergeable` `null` and `mergeable_state` `''` from list items that lack them. A misfit item rejects with the misfit error for `GET /repos/o/r/pulls`, status 200, `tries: 0`. Argument checks, each with its fixed message, before the token is read: `query` `null`, an array, a revoked Proxy; `state` `'merged'`, `'OPEN'`; `head` `''`, `'o:x'`, `'a b'`, a getter that throws. |
| 5 | test | `pulls.test.ts`: `markReady(7)` sends one `PATCH /repos/o/r/pulls/7` with body exactly `{"draft":false}`. An answer with `draft: false` resolves the mapped PR. An answer with `draft: true` rejects with `GitHubApiError` code `GITHUB_ERROR`, message `GitHub left #7 a draft: the REST API cannot mark a pull request ready. Mark it ready on github.com.`, status 200, method `PATCH`, path `/repos/o/r/pulls/7`, `tries: 0`. A 422 rejects with the error from `request` (status 422, `GitHub answered 422 to PATCH /repos/o/r/pulls/7...`). A 502 then a 200 sends the PATCH twice and resolves. A bad number rejects with its `TypeError` before the token is read. |
| 6 | test | `pulls.test.ts`: `mergePullRequest(7, { sha: <40 hex>, title: 'HL-309: PR calls (#454)' })` sends one `PUT /repos/o/r/pulls/7/merge` with body exactly `{"merge_method":"squash","commit_title":"HL-309: PR calls (#454)","sha":"<sha>"}`; `method: 'rebase'` sends `"merge_method":"rebase"`. A 200 `{ sha, merged: true, message }` resolves a frozen `{ sha }` with exactly that key. A 405 with `{"message":"Pull Request is not mergeable"}` rejects with exactly `GitHub did not merge #7: it is not mergeable. GitHub answered 405 to PUT /repos/o/r/pulls/7/merge: Pull Request is not mergeable.`, `GitHubApiError`, code `GITHUB_ERROR`, status 405, method `PUT`, that path, `tries: 1`, no `cause`. A 409 gives the same with `the head changed since the check` and status 409. A 200 with `merged: false` rejects with `GitHub did not merge #7: it answered merged false.`, status 200, `tries: 0`. A 200 answer `null`, with `merged` missing or `'true'`, or with `sha` missing or a number, rejects with `GitHub sent a merge answer HydraLoop cannot read for PUT /repos/o/r/pulls/7/merge.`, status 200, `tries: 0`; `{ merged: false }` with no `sha` gives this misfit message, not "merged false". A 502 is sent once (not retried) and rejects with status 502 and the "may have gone through" ending. A network error (the fake `fetch` rejects) is sent once and rejects with status `null` and the same ending. A 403 with no rate-limit headers rejects with the error from `request` as it is (status 403, no "did not merge"). |
| 7 | test | `pulls.test.ts`: `mergePullRequest` argument checks, each with its fixed message, before the token is read: number 0, 1.5, `'7'`; `options` missing, `null`, an array, a revoked Proxy; `sha` missing, 39 or 41 digits, upper-case hex, `g` in it, a number, a getter that throws; `title` missing, `''`, `' '`; `method` `'fast-forward'`, `'SQUASH'`, `null`. The first failure wins: `mergePullRequest(0, null)` gives the number message; `{ sha: 'x', title: '' }` gives the sha message. |
| 8 | test | `pulls.test.ts`: the PR calls pass the client's options on: every fetch carries `Authorization: Bearer test-token-1`, and a 503 then a 200 on `getPullRequest` waits 2000 ms through the fake `sleep`. The client from `createClient` has the 5 new calls as functions, and the core barrel's types compile with `MergeResult`, `NewPullRequest`, `PullRequestQuery` and `MergeOptions` (an `expectTypeOf` check of each call's signature). |
| 9 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` all pass. |
| 10 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/github/rest-client.ts`, `src/core/github/client.ts`, `src/core/github/types.ts`, `test/core/github/pulls.test.ts`, `docs/architecture.md`, files under `.hydraloop/specs/HL-309/`, and files under `.hydraloop/memory/` (not `archive/`). |
| 11 | command | `grep -niE "graphql" src/core/github/rest-client.ts src/core/github/client.ts` prints nothing, and `grep -c "HL-309" src/core/github/types.ts src/core/github/client.ts src/core/github/rest-client.ts` prints `0` for each file. |
| 12 | command | `grep -n "rest-client.ts" docs/architecture.md` prints the client line, which names the PR calls (open, get, list, mark ready, merge) and says mark ready fails while GitHub leaves the PR a draft; `grep -c "HL-309" docs/architecture.md` prints `0`. |
| 13 | command | `grep -c "^| D-0NN" .hydraloop/specs/HL-309/decisions.md` prints at least `2`: one row for the PR calls and their mapping, one for the markReady refusal and the merge errors. |
