# Plan: HL-302 Write the request function with retries and rate-limit waits

## Files

- New `src/core/github/request.ts`: everything in `spec.md` "In scope", as `design.md` says.
- Change `src/core/index.ts`: add `export * from './github/request.js'`.
- Change `docs/architecture.md` "Core": one line for `src/core/github/request.ts`.
- New `test/core/github/request.test.ts` and `.hydraloop/specs/HL-302/tests.md` (the tester writes them).
- `.hydraloop/specs/HL-302/decisions.md` (already on the branch): update a draft row if the build changes what it says.

## Steps

1. The tester writes `tests.md` and `test/core/github/request.test.ts`, and records that they fail.
2. Write `request.ts` in this order:
   1. The constants and types. `HTTP_METHODS` and `RETRY_DELAYS_MS` frozen; a module `Set` of the methods for the check.
   2. `GitHubApiError extends HydraError`, constructor `(message, { status, method, path, tries })`, calling `super('GITHUB_ERROR', message)` with no cause. The bad-token error is a `GitHubApiError` with `status: null` and `tries: 0`.
   3. `checkInput(method, path, body)`: gives `{ method, path, bodyText }` or throws a `TypeError` with a fixed message. The URL prefix is cut first, then the path rule (starts with `/`, not `//`, every char code 0x21 to 0x7E).
   4. `readHeaderInt(headers, name)`: the trimmed value when it is digits only, else null.
   5. `rateLimitWait(res, now)`: null when the answer is not a rate limit, else the time to wait in ms and whether it is reset-based, by the rule in `design.md`. The cap check uses the time and runs first, on every try, the last one included: a wait of 5 minutes or more always gives the "not under 5 minutes" error. A reset-based sleep adds 1000 after it.
   6. `githubMessage(text)`: GitHub's `message` from a JSON object body, own key, string; folded with `oneLine`, cut to 200 code points (`Array.from`), trimmed, trailing periods and spaces dropped (in that order); null when nothing is left or there is no such message.
   7. `request`: check the input; read and check the token; loop up to `1 + RETRY_DELAYS_MS.length` tries; in each, `fetch` then `res.text()` in one try; sort the answer by the table in `design.md`; log and sleep before each retry. The `<s>` in the log line is `Math.ceil(ms / 1000)`; most tests use a `now` on a whole second; item 8's rounding case uses one 400 ms past a whole second. A flag, set when a try of a method other than GET gets a 5xx or a network error and never on a rate-limit answer, adds the "may have gone through" line to the error.
3. Export from `src/core/index.ts`. Add the line in `docs/architecture.md`.
4. Update `decisions.md` if the build changed a draft row.
5. Format, scan the new files for control characters, then run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm ci && npm run check`, `git diff --name-only origin/main...HEAD` (the scope of item 11) and `grep -rn -i graphql src/core/github/`. Commit and push after each step.

## Tests to add

`test/core/github/request.test.ts`, one `describe` per test item (1 to 9 and 13). A helper builds the fake `fetch` from a list of answers (`Response` objects or errors to reject with; a body whose read throws is a `Response` on a `ReadableStream` that errors; each answer is a fresh `Response`, since a body reads only once) and records each call's URL and `RequestInit`. The fake `sleep` records its waits. `now` is a fixed number. The token is `test-token-1` through the `token` option. Item 7's default-token case stubs `GITHUB_TOKEN` with `vi.stubEnv` and calls `clearTokenCache()` first and after, and `vi.unstubAllEnvs()` after (`vitest.config.ts` does not unstub on its own). Item 7's no-token case never reaches the real `gh`: it passes a fake that rejects with one `HydraError('GITHUB_ERROR', NO_TOKEN_MESSAGE)` the test holds, and checks with `toBe` that the same object comes back. A second case may pass `token: () => findToken({ env: {}, ghToken: async () => null })` (no cache, so a token an earlier test left in the `getToken` cache cannot leak in) and check the code and message.

A shared `beforeEach` spies on `process.stdout.write`, `process.stderr.write` and `console.log`, `info`, `warn`, `error` and `debug`; item 8 checks none was called, and an `afterEach` checks it for every test.

## Risks

- A test that forgets the `fetch` option would call the real network. Each test passes one; item 7's default-token test also passes `fetch`. Item 13 reaches the default `fetch` only through `vi.stubGlobal`, so the real one never runs, and restores it with `vi.unstubAllGlobals()`.
- A test that forgets the `sleep` option would wait 2 to 16 seconds. Each retry test passes one.
- A no-token test that clears the env and uses the default `getToken` would run the real `gh auth token` (hard rule 4) and could find a real token. Item 7's no-token case passes its own token function.
- `new Response()` with status 1xx or 0 throws in Node, so the tests do not use them.
- `Headers.get` joins repeated headers with `, `, so `retry-after: 1, 2` is not digits and is ignored.
- `JSON.stringify(undefined)` and of a function give `undefined`, not a throw; the check treats it as a bad body.
