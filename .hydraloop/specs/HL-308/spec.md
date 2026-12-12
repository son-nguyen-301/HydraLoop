# Spec: HL-308 Read the bot login once

Depth: small. Self-checked (LOOP.md section 8). The tester writes the tests; the code reviewer checks them.

## Goal

The core can ask "who am I" once and get the login HydraLoop writes as. `whoAmI()` calls `GET /user`, falls back to `GITHUB_ACTOR` when the token may not read `/user`, and caches the answer.

## In scope

- `whoAmI(): Promise<string>` on the `GitHubClient` interface (`src/core/github/client.ts`).
- `RestGitHubClient.whoAmI()` (`src/core/github/rest-client.ts`):
  1. The client has an own `login` option (`Object.hasOwn`, so a `login` on `Object.prototype` does not count): resolve it. Nothing is sent and no token is read.
  2. Else one `request('GET', '/user', undefined, requestOptions(this.options))`. The answer must be an object with an own `login` that is a string of 1 to 100 visible ASCII characters (U+0021 to U+007E). Resolve that login as is (no case change, no trim). Any other answer rejects with `GitHubApiError` message `GitHub sent a user HydraLoop cannot read for GET /user.`, `status` the answer's status, `method` `GET`, `path` `/user`, `tries` 0.
  3. `request` rejects with a `GitHubApiError` whose `status` is 403 and whose message is exactly `GitHub answered 403 to GET /user: Resource not accessible by integration.` (the token may not read `/user`, as for a GitHub App installation token; changed in review round 1, so a rate limit that ran out of retries, a secondary rate limit, a 403 with no body or any other 403 does not fall back): read `process.env.GITHUB_ACTOR` at that moment (own key only). Trimmed, it must be 1 to 100 visible ASCII characters; resolve the trimmed value. Else reject with `GitHubApiError` message `GitHub answered 403 to GET /user, and GITHUB_ACTOR holds no login.`, `status` 403, `method` `GET`, `path` `/user`, `tries` the `tries` of the 403 error.
  4. Any other rejection (401, 404, 5xx, a network error, a rate limit, any other 403, no token) rejects with the same error object `request` threw. No fallback.
  5. Cache: the first lookup's promise is kept on the client. Later calls and calls made while it runs get the same answer and send nothing more. A lookup that rejects is not kept: the next call looks up again. Each client has its own cache.
- `FakeGitHub.whoAmI()` (`test/support/fake-github.ts`): resolves the fake's `login`, or `test-bot` (the author it writes as) when it has none. It is a read: it adds nothing to `writes`.
- Also fixed (review round 1): the `updateIssue` and `updateComment` guards read the `login` option as an own key, so a `login` on `Object.prototype` does not count. Tested in `whoami-403.test.ts`.
- Doc comments in `client.ts` and `rest-client.ts`; the client line in `docs/architecture.md`.

## Out of scope

- The `updateIssue` and `updateComment` guards do not call `whoAmI` (D-059, D-065 stay). A caller may pass the answer as `login` to `createClient`.
- No new `createClient` option. No `GET /app` call (it needs a JWT, not a token).
- `GITHUB_ACTOR` in GitHub Actions is the user who started the workflow, not the bot. The doc comments say the answer is not proof of who wrote a text: never pass it as the `login` option or compare authors with it. Whether `whoAmI` should say where its answer came from is backlog (Ask Son).

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/github/whoami.test.ts`: with no `login` option, `whoAmI()` sends one `GET https://api.github.com/user` with the token and resolves the answer's `login` exactly (a mixed-case login and a `name[bot]` login come back as given). |
| 2 | test | With a `login` option, `whoAmI()` resolves it; `fetch` and the token function are never called. |
| 3 | test | The 403 `Resource not accessible by integration` resolves the trimmed `GITHUB_ACTOR` (set with `vi.stubEnv`). `GITHUB_ACTOR` unset, blank, longer than 100 characters, or holding a space or a non-ASCII character inside: rejects with the fixed message of item 3 in scope, `status` 403, `path` `/user`. |
| 4 | test | No fallback (`whoami.test.ts` and `whoami-403.test.ts`): a 401, a 404, a 500 after its retries, a network error and a 403 rate limit with a reset 5 minutes or more away, a short 403 rate limit that ran out of its retries, a secondary rate limit 403, a 403 with no body and a 403 with another message each reject with the error `request` gives (`GitHubApiError`, same message prefix and status), even with `GITHUB_ACTOR` set. |
| 5 | test | A `GET /user` answer that is not an object, has no `login`, a `login` that is not a string, is empty, is longer than 100 characters, or holds a space or a non-ASCII character rejects with the fixed misfit message, `tries` 0. A `login` on the prototype only does not count. |
| 6 | test | Cache: two calls in a row send one fetch; two calls at once send one fetch and give the same login; a failed lookup is not cached (the next call fetches again and can succeed); a fallback answer is cached (a change to `GITHUB_ACTOR` after it is not seen); two clients each fetch once. |
| 7 | test | `GitHubClient['whoAmI']` is `() => Promise<string>` (type test). `FakeGitHub.whoAmI()` resolves its `login`, or `test-bot` with none, and adds nothing to `writes`. |
| 8 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` all pass. |
| 9 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/github/client.ts`, `src/core/github/rest-client.ts`, `test/support/fake-github.ts`, `test/core/github/whoami.test.ts`, `test/core/github/whoami-403.test.ts`, `docs/architecture.md`, files under `.hydraloop/specs/HL-308/` and files under `.hydraloop/memory/`. |
