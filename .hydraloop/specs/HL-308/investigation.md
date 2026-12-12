# Investigation: HL-308 Read the bot login once

Issue #54, story #50 (3.2 Issues and labels), epic #44 (E3 GitHub REST layer), Sprint 2.

## What exists today

- `src/core/github/client.ts`: the `GitHubClient` interface and `createClient`. `ClientOptions` has `login`, "the bot's own login", which the `updateIssue` and `updateComment` guards use (D-056, D-059, D-065). With no `login` the guards refuse every title, body or comment change. D-056 says the `login` option lets HL-306 build the guard before `whoAmI` (HL-308) lands.
- `src/core/github/rest-client.ts`: `RestGitHubClient`. Every call goes through `request` or `paginate` from `request.ts` with `requestOptions(this.options)`. Answers are mapped through own keys, and a misfit is a `GitHubApiError` with `tries: 0`.
- `src/core/github/request.ts`: `request` throws `GitHubApiError` (`GITHUB_ERROR`) with `status`, `method`, `path`, `tries`. A 403 is a rate limit only with `retry-after` or `x-ratelimit-remaining: 0`; a rate limit it cannot wait out (5 minutes or more) throws `GitHub rate limit on <label>: ...` with the 403 or 429 status. Any other 403 throws `GitHub answered 403 to GET /user: <message>.`
- `src/core/github/token.ts`: `getToken` caches the token for the process, reads `process.env` by default, and does not cache a failed lookup.
- `test/support/fake-github.ts`: `FakeGitHub implements GitHubClient` (D-068). Its `login` option is the bot's login; what it writes has author `login ?? 'test-bot'`.
- Nothing in `src/` or `test/` names `whoAmI` or `GITHUB_ACTOR` today.

## What the issue asks

Add `whoAmI()` to the client. It calls `GET /user`. When that call is not allowed for the token (a GitHub App installation token gets a 403 there), fall back to the `GITHUB_ACTOR` env value. Cache the answer for the process. Proof: `test/core/github/whoami.test.ts` checks the user call and the fallback.

The issue names only `rest-client.ts`. `whoAmI` must also go on the `GitHubClient` interface (`client.ts`) so callers can use it, and so on `FakeGitHub`, which implements that interface; else typecheck fails.

## Depth

small (the `size:small` label). One area, one new call, no new module or file format.

## Open questions, answered here

- Does `whoAmI` change the guards? No. D-059 and D-065 say a client with no `login` refuses. Wiring `whoAmI` into the guards would change those decisions, which this task does not ask for. A caller can pass the `whoAmI` answer as `login` to `createClient`.
- `GITHUB_ACTOR` in GitHub Actions is the user who started the workflow, not the bot that the token writes as. The issue asks for this fallback, so the task builds it and the doc comment says what the value is.
- "Cache it for the process": the client caches the answer. A command builds one client per process, so it reads the login once.
