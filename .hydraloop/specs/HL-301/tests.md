# Tests: HL-301 Find the GitHub token

Which test proves which acceptance item of `spec.md`. One new file, `test/core/github/token.test.ts`. It imports `src/core/github/token.ts` and `src/core/index.ts`, so it fails until the build adds them.

How the file works:

- No test runs the real `gh` or reads a real token. `findToken` and `getToken` get their own `env` and a fake `ghToken` (`vi.fn`). Every token is made up, such as `test-token-env-1`, `test-token-gh-1` and `test-token-secret-6`.
- `node:child_process` is mocked for the whole file with `vi.mock`. The mock has only `execFile` (also on `default`), so no other way to start a process is there. The fake `execFile` calls the last function argument later (`setImmediate`) as `(error, stdout, stderr)`, with text stdout. By default it gives an exit error (no gh login).
- `beforeEach` calls `clearTokenCache()` and resets the fake `execFile`. `afterEach` restores spies, unstubs env and clears the cache again.
- Tests that use `process.env` stub both `GITHUB_TOKEN` and `GH_TOKEN` with `vi.stubEnv` to made-up values, so a real token in the session env never reaches an assertion.
- Items 1, 2, 3 and 6 run each test twice, once for `findToken` and once for `getToken` (`describe.each`). The cache is cleared first, so `getToken` does a fresh lookup.
- The no-token check (`expectNoTokenError`): a `HydraError`, `code` `GITHUB_ERROR`, `exitCode` 21, `message` equal to `NO_TOKEN_MESSAGE`, `cause` undefined.

## Item to test

| # | describe | Tests: inputs and expected results |
| --- | --- | --- |
| 1 | `item 1: the order of the sources` | `TOKEN_ENV_KEYS` equals `['GITHUB_TOKEN', 'GH_TOKEN']` and is frozen. For each of `findToken`, `getToken`: both env keys and gh set give `GITHUB_TOKEN`, gh not called; the same with `GH_TOKEN` first in the object; `GITHUB_TOKEN` alone wins over gh; `GH_TOKEN` alone wins over gh; `GITHUB_TOKEN: undefined` and `GH_TOKEN` set give `GH_TOKEN`; `env: {}` gives the gh token and calls gh once; both keys `undefined` give the gh token; other names (`github_token`, `gh_token`, `GITHUB_TOKEN_X`, `GH_TOKEN_X`, `GH_ENTERPRISE_TOKEN`, `GITHUB_PAT`, `' GITHUB_TOKEN'`) do not count, gh token, gh called once; a frozen env works and is not changed. Defaults: with `process.env` stubbed (`GITHUB_TOKEN`, `GH_TOKEN` set), `findToken()`, `findToken({})` and `getToken()` give `GITHUB_TOKEN` and run no `execFile`; with `GITHUB_TOKEN` stubbed to `''`, `findToken({ ghToken })` gives `GH_TOKEN`, gh not called; `findToken({ env: {} })` and `getToken({ env: {} })` use `readGhToken` (fake stdout `test-token-gh-2\n` gives `test-token-gh-2`, one `execFile` each); with the fake exit error, both reject with the no-token error. |
| 2 | `item 2: the no-token error` | `NO_TOKEN_MESSAGE` is `No GitHub token found. Set GITHUB_TOKEN or GH_TOKEN, or run gh auth login.` For each of `findToken`, `getToken`, with `env: {}`, the no-token error and gh called once when gh: gives null, `''`, `' \t\r\n '`, undefined, 123, true, `['test-token-gh-1']`, a Buffer, an object with a `toString` that gives a token; throws; rejects with an Error; rejects with a string. Blank env keys (`'  '`, `'\n'`) and gh null give the no-token error. The error is an `Error`, a `core.HydraError`, with `name` `HydraError`. |
| 3 | `item 3: the value rule` | For each of `findToken`, `getToken`: `GITHUB_TOKEN` `'  test-token-env-1  '`, `'\ttest-token-env-1\n'`, `'test-token-env-1\r\n'` give `test-token-env-1`, and `' test-token env-1 '` gives `test-token env-1` (only the ends are trimmed); `GH_TOKEN` `'\t test-token-env-2 \n'` gives `test-token-env-2`; gh output `'test-token-gh-1\n'` and `'  test-token-gh-1\r\n'` give `test-token-gh-1`. Blank values `''`, `' '`, `'   '`, `'\t'`, `'\n'`, `'\r'`, `'\r\n'`, `' \t\r\n '`: a blank `GITHUB_TOKEN` goes on to `GH_TOKEN` (gh not called); a blank `GH_TOKEN` goes on to gh (called once). Both keys blank go on to gh. Env values that are not strings (123, an object with `toString`) are skipped, no throw. |
| 4 | `item 4: readGhToken runs gh auth token` | `GH_TOKEN_TIMEOUT_MS` is 5000. `readGhToken()` calls `execFile` once with `'gh'`, `['auth', 'token']`, an options object holding `timeout: 5000`, and a callback; `options.shell` is unset or false. Stdout `'test-token-gh-1'` and `'test-token-gh-1\n'` come back as they are; stdout comes back when gh also writes stderr. Null on: an exit error (code 1); an exit error that also has stdout; a timeout error (`killed: true`, `signal: 'SIGTERM'`) with stdout; an ENOENT spawn error; `execFile` throwing a `TypeError`. Two calls run `execFile` twice. As the default `ghToken`: stdout `'  test-token-gh-3\n'` gives `test-token-gh-3`; an exit error, a timeout, no gh, and a blank stdout each give the no-token error. |
| 5 | `item 5: the cache` | A second `getToken` with a new env (a Proxy that records every read) and a new gh gives the first token; the env is never read and neither gh is called. A gh token is cached: three calls, gh runs once, the later env is not read. `getToken()` with `process.env` stubbed gives the cached token, no `execFile`. Two calls at once share one lookup: a held gh, the second call with other options; both give the gh token, gh runs once, the other gh never. Two calls at once that fail both reject with the no-token error, gh runs once. A failed lookup is not cached: the next call runs the new gh, or finds the new env token. `clearTokenCache` makes the next call look again (env, then gh). `clearTokenCache` with no cache does not throw. `clearTokenCache` during a running lookup: the next call finds `test-token-env-1`; the old lookup then gives its gh token to its own caller only, and a later call still gives `test-token-env-1`. A forgotten lookup that fails later does not drop the new cached token. `findToken` has no cache (new env gives the new token, gh runs each time) and does not fill the `getToken` cache. |
| 6 | `item 6: no logging` | Spies on `process.stdout.write`, `process.stderr.write` and `console.log`, `info`, `warn`, `error`, `debug`. For each of `findToken`, `getToken`, nothing is written when: the env gives the token; gh gives the token; the lookup fails. With the made-up token `test-token-secret-6` in what gh throws (an Error), rejects with (an Error with a `token` field, or a string), or in the fake `execFile` error message, stdout and stderr: the no-token error comes back, and its message, cause (undefined), stack and `inspect(err, { showHidden: true })` do not hold the token; nothing is written. `readGhToken` writes nothing when it works, when gh fails and when `execFile` throws. |
| 7 | `item 7: core exports` | `core.getToken`, `findToken`, `readGhToken`, `clearTokenCache`, `TOKEN_ENV_KEYS`, `GH_TOKEN_TIMEOUT_MS`, `NO_TOKEN_MESSAGE` are the same values as in `token.ts`. The four functions are functions. The core exports work (a `core.TokenOptions` value is used, so typecheck proves the type is exported). `HydraError`, `runPlace` and `checkCommand` are still on the core. |
| 8 | command | Prove phase: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`. |
| 9 | command | Prove phase: `git diff --name-only origin/main...HEAD`, `grep -rn -i graphql src/core/github/`. |

## Fails first

On the branch before the code (no `src/core/github/token.ts`, no barrel line).

`npx vitest run test/core/github/token.test.ts`: exit 1.

~~~
 FAIL  test/core/github/token.test.ts [ test/core/github/token.test.ts ]
Error: Cannot find module '/src/core/github/token.js' imported from .../test/core/github/token.test.ts
 ❯ test/core/github/token.test.ts:14:1

 Test Files  1 failed (1)
      Tests  no tests
~~~

`npx vitest run` (all files): `Test Files  1 failed | 58 passed (59)`, `Tests  3813 passed (3813)`. The earlier tests still pass.

`npm run typecheck`: 22 errors, all in the new file: 3 TS2307 (cannot find `../../../src/core/github/token.js`), 18 TS2339 (the token exports missing on `src/core/index`), 1 TS2694 (`TokenOptions` missing on the core). `npx eslint test/core/github/token.test.ts`: 179 errors, all from the missing module (`no-unsafe-*` on types that cannot be resolved).

The tester also ran the tests against a throwaway build of the plan, made in the worktree and removed before the commit. All 150 passed; `npx eslint` on the test file and `npm run typecheck` were clean. Each of 14 one-line breaks of that build failed at least one test: no trim; failures cached; the cache cleared by any failed lookup, not only its own; stdout given on an error; the env key order swapped; a cause on the error; the gh error text in the message; no timeout; no cache; a `console.error` on failure; no catch around `execFile`; `shell: true`; a forgotten lookup writing its token into the cache; a non-string taken with `String()`.

## Approved test files

Small depth: the code reviewer checks the test spec in review (LOOP.md section 8).

| File | git hash-object |
| --- | --- |
| `test/core/github/token.test.ts` | `e311409639af46e7ca98b62a903d20db39c000ad` |

## Added in review round 1

`test/core/github/token-kill.test.ts` checks that `readGhToken` passes `killSignal: 'SIGKILL'` with the 5000 ms timeout (security review round 1). It fails without the fix. The approved file above is unchanged.
