# Spec: HL-312 Blocked-by calls

## Goal

The real GitHub client makes the 3 blocked-by calls of the `GitHubClient` interface: `listBlockedBy`, `addBlockedBy` and `removeBlockedBy`. They use GitHub's built-in issue dependencies through REST. The list gives each blocker as an `Issue`, with its state. Add and remove take the blocker's issue number, look up its internal id, and are safe to repeat: a link that is there already, or gone already, is ok.

## In scope

- `src/core/github/dependencies.ts` (new): the 3 calls as module functions that take a context, their checks and their fixed messages.
- `src/core/github/rest-client.ts`: 3 methods on `RestGitHubClient` that call them with the client's repo, request options and `toIssue`.
- `src/core/github/client.ts`: the 3 calls on `GitHubClient`, and the header and interface comments (the blocked-by calls of story 3.4 are built; the CI call of story 3.3 and the milestone calls of story 3.4 come later).
- The client line in `docs/architecture.md`.
- Draft decisions in `decisions.md`.
- The acceptance tests in `test/core/github/dependencies.test.ts`.

## Out of scope

- `totalBlockedBy` from the issue summary (HL-313), the milestone calls (HL-314), the smoke script (HL-315), the fake GitHub (HL-316).
- The "blocking" direction (`/dependencies/blocking`), sub-issues, parent links.
- A repo field on `Issue` for a blocker in another repo.
- A command that calls these (E4, E5).

## Behaviour

`P` is `/repos/<owner>/<name>/issues`, from `client.repo` as it is. `B(n)` is `P/<n>/dependencies/blocked_by`. `opts` is the request options the client passes on (its own `fetch`, `sleep`, `now`, `token`, `log`; never `login`), as in D-058. Every call is async: a wrong argument rejects the promise, and no call throws before it gives its promise. A `TypeError` message is fixed and never holds the value. No call reads the token or sends anything before every check passes. Checks run in the order listed; the first failure wins.

A **number** is a safe integer of 1 or more (`Number.isSafeInteger` and `>= 1`, the issue calls' rule). A Proxy, a boxed number, a string or a bigint is not a number.

### The blocker lookup (add and remove)

`request('GET', P/<blocker>, undefined, opts)`, mapped through `toIssue` with method `GET`, that path and the answer's status. Its `id` is the blocker's id. A failed GET rejects with its error as it is (a 404 for a blocker that does not exist), and nothing more is sent. GET is retried on a 5xx (D-053).

### The read back (add on a 422, remove on a 404)

The same read as `listBlockedBy(n)`: every page of `B(n)`, each item mapped through `toIssue`. "There" means one item's `id` equals the blocker's id. A read back that fails rejects with its own error as it is.

### listBlockedBy(number)

| Step | Check | Message |
| --- | --- | --- |
| 1 | `number` is a number | `listBlockedBy: number must be a whole number of 1 or more` |

Then `paginate(B(n), {}, opts)`: no param but the `per_page=100` that `paginate` sets. Each item maps through `toIssue` with method `GET`, path `B(n)` and status 200. The result is a new plain array (not frozen) of frozen `Issue`s, in GitHub's order, every page. An empty list gives `[]`. No item is dropped (an item with a `pull_request` key is kept). A misfit item fails the whole call with `GitHub sent an issue HydraLoop cannot read for GET <B(n)>.`, status 200, tries 0. A non-2xx answer (a 404 for an issue that does not exist) rejects with the error from `request` as it is.

### addBlockedBy(number, blocker)

| Step | Check | Message |
| --- | --- | --- |
| 1 | `number` is a number | `addBlockedBy: number must be a whole number of 1 or more` |
| 2 | `blocker` is a number | `addBlockedBy: blocker must be a whole number of 1 or more` |

Then:

1. The blocker lookup.
2. `request('POST', B(n), { issue_id: <id> }, { ...opts, idempotent: true })`. The body is exactly `{"issue_id":<id>}`. A 5xx or a network error is retried (waits 2, 4, 8, 16 s; D-053), since a repeat is ok.
3. A 2xx answer: the call resolves with `undefined`. The answer is not mapped.
4. A `GitHubApiError` with status 422 (whatever its message, with or without the "may have gone through" end): the read back. There: resolve with `undefined`. Not there: reject with the 422 error as it is.
5. Any other error rejects as it is.

Example: the POST gets 502, then 422 on the retry (the first try went through). The read back finds the id, so the call resolves. Requests: GET blocker, POST, POST, GET list; one sleep of 2000 ms.

### removeBlockedBy(number, blocker)

| Step | Check | Message |
| --- | --- | --- |
| 1 | `number` is a number | `removeBlockedBy: number must be a whole number of 1 or more` |
| 2 | `blocker` is a number | `removeBlockedBy: blocker must be a whole number of 1 or more` |

Then:

1. The blocker lookup.
2. `request('DELETE', B(n)/<id>, undefined, opts)`. DELETE is retried on a 5xx (D-053).
3. A 2xx answer: resolve with `undefined`. The answer is not mapped.
4. A `GitHubApiError` with status 404: the read back. Not there: resolve with `undefined`. There: reject with the 404 error as it is. The read back of an issue that does not exist gets its own 404 and rejects with that.
5. Any other error rejects as it is.

Example: the DELETE gets 502, then 404 on the retry (the first try went through). The read back does not find the id, so the call resolves.

### The context

`dependencies.ts` exports the 3 functions, each taking a context first: `{ repo: RepoRef, options: RequestOptions, toIssue(data: unknown, where: { status, method, path }): Issue }`. `RestGitHubClient` builds it from `this.repo`, its request options and its own `toIssue`, so the misfit text is the issue misfit. `dependencies.ts` does not import `rest-client.ts`. The core barrel does not export `dependencies.ts`.

### Types

`GitHubClient` gains:

- `listBlockedBy(number: number): Promise<Issue[]>`
- `addBlockedBy(number: number, blocker: number): Promise<void>`
- `removeBlockedBy(number: number, blocker: number): Promise<void>`

`Issue` is not changed.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/github/dependencies.test.ts`: `listBlockedBy` sends `GET B(n)` with only `per_page=100`, reads every page (two pages through a `Link` `next`), maps each item to a frozen `Issue` with its state, keeps GitHub's order, gives `[]` for an empty list and a new unfrozen array; a misfit item and a 404 reject as the spec says; the number check, with nothing sent and the token not read. |
| 2 | test | `dependencies.test.ts`: `addBlockedBy` looks up the blocker's id (`GET P/<blocker>`) and sends one `POST B(n)` with exactly `{"issue_id":<id>}`, and resolves `undefined`; a 404 on the lookup rejects with no POST; a repeat add (422, the read back finds the id) resolves; a 422 the read back does not explain rejects with the 422; a failed read back rejects with its error; a 502 then 422 resolves after one 2000 ms wait; other errors reject as they are; the checks and their order, with nothing sent and the token not read. |
| 3 | test | `dependencies.test.ts`: `removeBlockedBy` looks up the id and sends one `DELETE B(n)/<id>`, and resolves `undefined`; a 404 with the id gone resolves; a 404 with the id still listed rejects with the 404; a 404 whose read back gets a 404 rejects with the read back's error; a 502 is retried; the checks and their order. |
| 4 | test | `dependencies.test.ts`: the 3 calls pass the client options on (token, rate-limit wait through the fake `sleep`, `Test-Org/repo.x` in the path); type checks in `npm run typecheck`: the 3 signatures on `GitHubClient` and through the core barrel. |
| 5 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` pass. |
| 6 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/github/dependencies.ts`, `src/core/github/client.ts`, `src/core/github/rest-client.ts`, `docs/architecture.md`, `test/core/github/dependencies.test.ts`, files under `.hydraloop/specs/HL-312/`, and files under `.hydraloop/memory/` (not `archive/`). |
| 7 | command | `grep -niE "graphql"` on `dependencies.ts`, `client.ts` and `rest-client.ts` finds nothing; `grep -n "rest-client" src/core/github/dependencies.ts` shows no import of it. |
| 8 | command | `grep -n "blocked-by" docs/architecture.md` shows the client line names the blocked-by calls. |
| 9 | command | `grep -c "^| D-0NN" .hydraloop/specs/HL-312/decisions.md` gives 2 or more. |
