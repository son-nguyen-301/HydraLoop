# Plan: HL-301 Find the GitHub token

Depth: small. Self-checked.

## Files

- New `src/core/github/token.ts`: everything in spec.md "In scope".
- Change `src/core/index.ts`: add `export * from './github/token.js'`.
- Change `docs/architecture.md` "Core": add one line for `src/core/github/token.ts`.
- New `test/core/github/token.test.ts` (the tester writes it).
- New `.hydraloop/specs/HL-301/decisions.md`: one draft decision.

## Steps

1. The tester writes `tests.md` and `test/core/github/token.test.ts`, and records that they fail.
2. Write `token.ts`. `readGhToken` wraps `execFile` from `node:child_process` in a promise, with `{ timeout: GH_TOKEN_TIMEOUT_MS, windowsHide: true, encoding: 'utf8' }`, and resolves null in the callback on any error and in a catch around the call. `findToken` reads each env key with an own-key check, so a key on the prototype does not count. `getToken` keeps one module-level promise: set on the first call, cleared when its lookup rejects, cleared by `clearTokenCache`.
3. Export from `src/core/index.ts`. Add the line in `docs/architecture.md`.
4. Format, lint, typecheck, test, build. Commit and push.

## Tests to add

`test/core/github/token.test.ts`, one `describe` per acceptance item 1 to 7. `findToken` and `getToken` tests pass `env` and a fake `ghToken`. `readGhToken` tests mock `node:child_process` with `vi.mock`. Tokens are made-up text such as `test-token-env-1`. Each test calls `clearTokenCache()` first.

## Risks

- A test that runs the real `gh` would read a real login. Every test passes a fake or mocks `execFile`.
- The cache is process-wide, so a test that forgets `clearTokenCache` leaks a token into the next. `beforeEach` clears it.
- `execFile` with `timeout` sends SIGKILL (since review round 1; it was SIGTERM); the callback then gets an error, which gives null.
