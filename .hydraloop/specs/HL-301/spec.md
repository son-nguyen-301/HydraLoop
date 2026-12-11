# Spec: HL-301 Find the GitHub token

Depth: small. Self-checked (LOOP.md section 8).

## Goal

The core finds one GitHub token for the REST client, from the env or from gh's login, without ever printing it.

## In scope

`src/core/github/token.ts` exports:

- `TOKEN_ENV_KEYS`: `['GITHUB_TOKEN', 'GH_TOKEN']`, frozen, in lookup order.
- `GH_TOKEN_TIMEOUT_MS`: `5000`.
- `NO_TOKEN_MESSAGE`: `No GitHub token found. Set GITHUB_TOKEN or GH_TOKEN, or run gh auth login.`
- `type GhToken = () => Promise<string | null>`: gives the output of `gh auth token`, or null.
- `interface TokenOptions { readonly env?: Env; readonly ghToken?: GhToken }`. Defaults: `process.env` and `readGhToken`.
- `readGhToken()`: runs `gh` with the arguments `auth token` (no shell) and a 5000 ms timeout. Gives its stdout as text. On any failure (no `gh`, a non-zero exit, the timeout, a spawn error) gives null. Never rejects.
- `findToken(options?)`: no cache. Checks the sources in order: `GITHUB_TOKEN`, `GH_TOKEN`, then `ghToken()`. A value counts when it is a string that is not empty after trim; the trimmed value is the token. `ghToken` runs only when both env keys give no token. A `ghToken` that throws, rejects, or gives a non-string or a blank string gives no token. With no token it rejects with `HydraError('GITHUB_ERROR', NO_TOKEN_MESSAGE)`, with no cause.
- `getToken(options?)`: `findToken` with a cache for the life of the process. Once a token is found, every later call gives it and reads no env and runs no `gh`, whatever options it gets. Calls made while a lookup runs share that lookup. A failed lookup is not cached: the next call looks again.
- `clearTokenCache()`: forgets the cached token and any running lookup, for tests.

Never log the token: the module writes nothing to stdout or stderr, and no error it throws holds a token or the text of a `gh` failure.

`src/core/index.ts` re-exports the module. `docs/architecture.md` "Core" lists it.

## Out of scope

- The request function and the `Authorization` header (HL-302).
- A host other than github.com, `GH_HOST`, GitHub Enterprise.
- Checking that a token is valid with GitHub.
- Any CLI command.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/github/token.test.ts`: the order. `GITHUB_TOKEN` wins over `GH_TOKEN` and gh; `GH_TOKEN` wins over gh; gh is used only when both env keys give no token; gh is not called when an env key gives a token. |
| 2 | test | Same file: the no-token error. With no env token and gh giving null, a blank string, a non-string, throwing or rejecting, `findToken` and `getToken` reject with a `HydraError`, code `GITHUB_ERROR`, exit code 21, message `NO_TOKEN_MESSAGE`, no cause. |
| 3 | test | Same file: the value rule. Values are trimmed; empty or blank values (spaces, tabs, line ends) are skipped and the lookup goes on. |
| 4 | test | Same file, with `node:child_process` mocked (no real `gh` runs): `readGhToken` calls `execFile` with `gh`, `['auth', 'token']` and `timeout: 5000`, gives the stdout, and gives null on an error, a timeout or a throw from `execFile`. |
| 5 | test | Same file: the cache. A second `getToken` gives the first token and does not read the env or call gh again, even with new options. Two calls at once run gh once. A failed lookup is not cached. `clearTokenCache` makes the next call look again. |
| 6 | test | Same file: no logging. A lookup that finds a token and one that fails write nothing to stdout or stderr. When gh throws an error whose message holds a made-up token, the rejection's message and cause do not hold it. |
| 7 | test | Same file: `src/core/index.ts` re-exports `getToken`, `findToken`, `readGhToken`, `clearTokenCache`, `TOKEN_ENV_KEYS`, `GH_TOKEN_TIMEOUT_MS` and `NO_TOKEN_MESSAGE`. |
| 8 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` all pass. |
| 9 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/github/token.ts`, `src/core/index.ts`, `docs/architecture.md`, files under `test/core/github/`, `.hydraloop/specs/HL-301/` and `.hydraloop/memory/` (never `archive/`). `grep -rn -i graphql src/core/github/` finds nothing. |
