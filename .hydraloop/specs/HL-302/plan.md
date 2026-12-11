# Plan: HL-302 Write the request function with retries and rate-limit waits

## Files

- New `src/core/github/request.ts`: everything in `spec.md` "In scope", as `design.md` says.
- Change `src/core/index.ts`: add `export * from './github/request.js'`.
- Change `docs/architecture.md` "Core": one line for `src/core/github/request.ts`.
- New `test/core/github/request.test.ts` (the tester writes it).
- New `.hydraloop/specs/HL-302/decisions.md`: the draft decisions.

## Steps

1. The tester writes `tests.md` and `test/core/github/request.test.ts`, and records that they fail.
2. Write `request.ts` in this order:
   1. The constants and types. `HTTP_METHODS` and `RETRY_DELAYS_MS` frozen; a module `Set` of the methods for the check.
   2. `GitHubApiError extends HydraError`, constructor `(message, { status, method, path })`, calling `super('GITHUB_ERROR', message)` with no cause.
   3. `checkInput(method, path, body)`: gives `{ method, path, bodyText }` or throws a `TypeError` with a fixed message. The URL prefix is cut first, then the path rule (starts with `/`, not `//`, every char code 0x21 to 0x7E).
   4. `readHeaderInt(headers, name)`: the trimmed value when it is digits only, else null.
   5. `rateLimitWait(res, now)`: null when the answer is not a rate limit, else the wait in ms, by the rule in `design.md`.
   6. `githubMessage(text)`: GitHub's `message` from a JSON object body, own key, string, `oneLine`, cut to 200; else null.
   7. `request`: check the input; read and check the token; loop up to `1 + RETRY_DELAYS_MS.length` tries; in each, `fetch` then `res.text()` in one try; sort the answer by the table in `design.md`; log and sleep before each retry.
3. Export from `src/core/index.ts`. Add the line in `docs/architecture.md`.
4. Write `decisions.md`.
5. Format, scan the new files for control characters, lint, typecheck, test, build. Commit and push after each step.

## Tests to add

`test/core/github/request.test.ts`, one `describe` per acceptance item 1 to 9. A helper builds the fake `fetch` from a list of answers (`Response` objects or errors to reject with) and records each call's URL and `RequestInit`. The fake `sleep` records its waits. `now` is a fixed number. The token is `test-token-1` through the `token` option, except in item 7, which stubs `GITHUB_TOKEN` with `vi.stubEnv` and calls `clearTokenCache()`.

## Risks

- A test that forgets the `fetch` option would call the real network. Each test passes one; item 7's default-token test also passes `fetch`. The default `fetch` is never reached in tests.
- A test that forgets the `sleep` option would wait 2 to 16 seconds. Each retry test passes one.
- `new Response()` with status 1xx or 0 throws in Node, so the tests do not use them.
- `Headers.get` joins repeated headers with `, `, so `retry-after: 1, 2` is not digits and is ignored.
- `JSON.stringify(undefined)` and of a function give `undefined`, not a throw; the check treats it as a bad body.
