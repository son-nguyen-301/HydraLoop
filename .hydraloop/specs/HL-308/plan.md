# Plan: HL-308 Read the bot login once

Self-checked (small depth).

## Files

- `src/core/github/client.ts`: add `whoAmI(): Promise<string>` to `GitHubClient` with a doc comment. Update the header comment.
- `src/core/github/rest-client.ts`: add `whoAmI` to `RestGitHubClient`; a private field for the cached promise; module helpers `isLogin(value)` (1 to 100 visible ASCII), `readUser(answer)` (own key `login`), and the two fixed messages.
- `test/support/fake-github.ts`: add `whoAmI()` through `this.read(() => this.writer())`.
- `test/core/github/whoami.test.ts`: new, written by the tester.
- `docs/architecture.md`: the client line says the client reads its own login once.

## Steps

1. The tester writes `tests.md` and `whoami.test.ts` from the spec; they fail on the code as it is (no `whoAmI`).
2. Add `whoAmI` to the interface and the fake (typecheck passes again).
3. Build `RestGitHubClient.whoAmI` in this order: login option, cache check, GET, mapping, 403 fallback, cache drop on failure.
4. Docs. `npm run format`, then the checks of spec item 8.

## Tests to add

`test/core/github/whoami.test.ts` covers spec items 1 to 7 with a fake `fetch` (a `Response` per call), a fake token (`test-token-1`), a fake `sleep`, and `vi.stubEnv` for `GITHUB_ACTOR`, undone after each test.

## Risks

- A test file that calls `whoAmI` on a fake built with `fetch` must not reach the real network: every test passes `fetch` and `token`.
- The rate-limit test must make `request` throw at once: a 403 with `x-ratelimit-remaining: 0` and a reset more than 5 minutes after `now`.
- `process.env.GITHUB_ACTOR` may be set on the machine running the tests (GitHub Actions sets it). Each test stubs it, set or unset, so the machine's value never counts.
