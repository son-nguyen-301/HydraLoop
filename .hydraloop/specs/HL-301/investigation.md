# Investigation: HL-301 Find the GitHub token

Issue #46. Story #45 (3.1 REST client with token lookup, retries and pagination). Epic #44. Sprint 2. P0, `size:small`.

## What exists today

- `src/core/github/` does not exist. This is the first file in it.
- `src/core/errors.ts`: `HydraError` with the code `GITHUB_ERROR` (exit 21, D-008). A thrown `HydraError` prints one line on stderr (D-009).
- `src/core/env.ts`: the `Env` type, a read-only map of env keys. `runPlace(env = process.env)` shows the pattern: a function reads only the env it is given, with `process.env` as the default.
- `src/core/index.ts`: re-exports every core module.
- No file in `src/` runs a child process today.
- `docs/architecture.md` "Core" lists each core module. The GitHub client is "Planned".
- The next task, HL-302 (#47), writes the request function and will call `getToken()`.

## What the issue asks

`getToken()` returns the first token found in `GITHUB_TOKEN`, then `GH_TOKEN`, then the output of `gh auth token`. It never logs the token. With no token it fails with `GITHUB_ERROR` and a plain hint. `gh auth token` runs with a 5 second timeout and its errors are ignored. The token is cached for the life of the process. File: `src/core/github/token.ts`. Proof: `test/core/github/token.test.ts` checks the order of the three sources and the no-token error.

## Depth

Small. The issue has `size:small`. One file, one function, no new command, no config or marker format, no decision change.

## Open questions, settled here

- Sync or async: async. The request function (HL-302) is async, and an async child process does not block the process for up to 5 seconds.
- Tests must not run the real `gh`. The `gh` call is a function the caller can swap, as `env` is.
- A blank env value (empty or only spaces) is not a token; the lookup goes on to the next source. Values are trimmed.
- The cache must not hide a failed lookup: only a found token is cached.
