# Tests: HL-305 Define the GitHubClient interface and the Issue type

Which test proves which acceptance item of `spec.md`. Two new files, 127 tests:

- `test/core/github/client.test.ts` (113 tests): items 3 to 8. It imports `createClient` from `src/core/github/client.ts`, `RestGitHubClient` from `src/core/github/rest-client.ts`, `HydraError` from `src/core/errors.ts` and the core barrel `src/core/index.ts`.
- `test/core/github/client-types.test.ts` (14 tests): item 2. Most of its checks are at type level (`expectTypeOf`), so `npm run typecheck` is part of the proof: a wrong type fails it.

How `client.test.ts` works:

- No test calls GitHub or reads a real token. Every value is made up: `test-token-1`, `test-token-env-1`, `test-token-env-2`, `test-bot`.
- A shared `beforeEach` makes fresh spies: `fetch`, `sleep`, `now`, `token` and `log.debug` (the option spies), and a spy stubbed as the global `fetch`. It stubs `GITHUB_TOKEN` and `GH_TOKEN`. `getToken` in `src/core/github/token.ts` is wrapped in a spy with `vi.mock`, so a read through the default token shows too. `afterEach` unstubs globals and env.
- `spyOptions(extra)` gives the five option spies plus `extra`. `expectNothingCalled()` fails if any option spy, the global `fetch` or `getToken` was called.
- `build(config, options)` calls `createClient` past the types, for bad values. `thrownBy(run)` gives what a call throws.
- `expectTypeError(err, message, value)`: a `TypeError`, not a `HydraError`, whose message is exactly `message`, holds no `probe7` (case ignored), and does not hold `value` when `value` is a non-empty string that is not itself part of the fixed message (see the gap below).
- `rejectionOf(client, call, args)`: calls it with `args`, checks it did not throw and gave a `Promise`, checks the promise rejects, and gives the rejection. `expectNotBuilt(err, call, task)`: a `HydraError`, `code` `INTERNAL`, `exitCode` 22, message exactly `GitHubClient.<call> is not built yet (<task>).`
- `TYPED_ARGS` holds right arguments for each of the 9 calls. `ODD_ARGS` holds 9 wrong sets: `[]`, `[undefined]`, `[null]`, `[null, null, null]`, `['probe7', {}, []]`, `[-1.5, Symbol, 1n]`, `[NaN, a function, a Date]`, an object whose getter throws, and `[an object with no prototype, 10,000 characters]`.

## Item to test

| # | describe | Tests: inputs and expected results |
| --- | --- | --- |
| 1 | command | Prove phase: `npm run typecheck` exits 0. |
| 2 | `client-types.test.ts`: `item 2: the data types`, `item 2: the client types` | A value of each of `Label`, `Issue`, `PullRequest`, `Comment`, `Milestone`, `CheckState` built by hand with the fields of design.md; each survives a JSON round trip unchanged. `toEqualTypeOf` on each type against an object type with exactly design.md's fields, each `readonly` (so a missing, extra, wrong or mutable field fails typecheck). `IssueState`, `CloseReason`, `CiStatus` equal their unions. Key fields: `Issue['milestone']` is `number \| null`, `Issue['labels']` is `readonly string[]`, `PullRequest['mergeable']` is `boolean \| null`, `PullRequest['merged_at']` is `string \| null`, `CheckState['state']` is `CiStatus`. `Comment` extends `MarkerComment`, and a `Comment` value is assigned to a `MarkerComment` variable. `createClient` returns `GitHubClient`, takes `Pick<RepoConfig, 'repo'>` and `ClientOptions \| undefined`. `RestGitHubClient` extends `GitHubClient`; its `options` is `ClientOptions`; its constructor takes `[RepoRef, ClientOptions]`; a new one assigns to a `GitHubClient` variable. The input types `RepoRef`, `IssueListState`, `IssueQuery`, `NewIssue`, `IssueFields`, `UpdateIssueOptions` equal design.md. `ClientOptions` equals the five request options plus `login`, each optional and readonly, and has no `idempotent`. `GitHubClient['repo']` is `RepoRef`, and each of the 9 calls has design.md's parameters and result. The core barrel gives the same `Issue`, `PullRequest`, `Comment`, `Label`, `Milestone`, `CheckState`, `CiStatus`, `IssueState`, `CloseReason`, `GitHubClient` and `ClientOptions` (in scope: "re-exports `./github/types.js` and `./github/client.js`"). |
| 3 | `item 3: config` | Each refused with `createClient: config.repo must be owner/name`, and no spy called. Configs: `null`, `undefined`, an array, an array with an own `repo: 'o/r'`, the string `'o/r'`, `42`, `{}`, `{ repository: 'o/r' }`, an object whose `repo: 'o/r'` is inherited. Repos: `''`, `'a'`, `'a/b/c'`, `' a/b'`, `'a/b '`, `'a/b\nc'`, `'./b'`, `'../b'`, `'a/.'`, `'a/..'`, `42`, `null`, `undefined`, `['o/r']`, `{ owner, name }`, and marked ones: `'probe7'`, `'probe7/x/y'`, `' probe7/x'`, `'probe7/x '`, `'probe7/x\ny'`, `'../probe7'`, `'probe7/..'`, `'probe7 /x'`, `'probe7/\u00e9'`. Order: `(null, null)`, `({ repo: 'probe7' }, 'probe7')` and `({ repo: '' }, { login: '' })` all give the config message. Taken: a config with more keys (`base_branch`, `limits`), and a config with no prototype. |
| 4 | `item 4: options` | Refused with `createClient: options must be an object`, no spy called: `null`, `[]`, an array with an own `login`, `'probe7'`, `42`, `true`. Refused with `createClient: options.login must be a GitHub login`, no spy called: `''`, 101 `a`, `'probe7'` padded to 101, `'probe7 x'`, `' '`, `'probe7\tx'`, `'probe7\nx'`, `'probe7\rx'`, `'probe7\u00e9'`, `'probe7\u007f'`, `'probe7\u0000'`, `'probe7\u2028'`, `42`, `null`, `{ login: 'probe7' }`, `new String('probe7')`. Order: an array with `login: ''` gives the options message. Taken, and kept as `options.login`: `'a'`, 50 `!` then 50 `~` (100), the 94 visible ASCII characters, `'test-bot[bot]'`. Taken: no options, `undefined` and `{}` (each gives `options` equal to `{}`); an own `login: undefined` (no keys); an inherited `login: ''` (not checked, not kept); options with no prototype. |
| 5 | `item 5: the client it gives` | `createClient({ repo: 'o/r' })` is a `RestGitHubClient`; `repo` is `{ owner: 'o', name: 'r' }`, only those two keys, frozen. `my.org/re-po_1`, `My.Org/Re-Po_1`, `A/b`, `.a/..b`, `_/-` split at the `/`, case kept, frozen. Given the five spies, `login: 'test-bot'`, `idempotent: false` and `probe7: 'x'`: `options` is not the object given, is frozen, has exactly the keys `fetch`, `log`, `login`, `now`, `sleep`, `token`, each the value given (`toBe`), and no `idempotent` or `probe7`; no spy called. Given `sleep` and the other five as `undefined`: only `sleep`. Given an own `token` and an inherited `fetch` and `login`: only `token`. Changing the given object afterwards does not change the copy. With no options: a frozen copy with no keys. Two calls give two clients and two `repo` objects. |
| 6 | `item 6: no token, no fetch, no option` | Building with the spies (and `login`), and with no options: no spy, no global `fetch`, no `getToken` call. Each of the 9 calls with `TYPED_ARGS`, on a client with the spies: none called. The same with no options (the defaults would reach the global `fetch` and `getToken`): none called. Items 3, 4, 5 and 7 also check no spy is called after a refusal or a call. |
| 7 | `item 7: the empty real client` | The client has the 9 calls as functions. Each of the 9 (one `it.each`): with `TYPED_ARGS`, it does not throw, gives a `Promise` that rejects with `HydraError` `INTERNAL`, exit 22, message `GitHubClient.<call> is not built yet (<task>).`, with HL-306 for `listIssues`, `getIssue`, `createIssue`, `updateIssue`, `closeIssue` and HL-307 for `addLabels`, `removeLabel`, `listRepoLabels`, `ensureLabels`. Each of the 9 with every set in `ODD_ARGS`: the same, and no spy called. Each of the 9 on `new RestGitHubClient({ owner: 'o', name: 'r' }, {})`, with `TYPED_ARGS` and with none: the same. Through the typed calls: `await client.listIssues()` rejects as `new HydraError('INTERNAL', 'GitHubClient.listIssues is not built yet (HL-306).')`, `getIssue(1)` with a `HydraError`, `ensureLabels([])` with `code` `INTERNAL` and the HL-307 message. |
| 8 | `item 8: the core barrel` | `core.createClient` is a function, the same (`toBe`) as `createClient` in `client.ts`, and gives a `RestGitHubClient`. `'RestGitHubClient' in core` is false, it is not in `Object.keys(core)`, and the class is not among `Object.values(core)`. |
| 9 | command | Prove phase: `npm run lint`, `npm test`, `npm run build`, `cd planning && npm ci && npm run check`. |
| 10 | command | Prove phase: `grep -n` in `docs/architecture.md` for the "Core" line of `src/core/github/client.ts` and for "the GitHub calls and the fake (E3)". |
| 11 | command | Prove phase: after `npm run build`, a `node -e` that imports `dist/core/github/types.js` and prints its export names: none. |
| 12 | command | Prove phase: `git diff --name-only origin/main...HEAD`. |

## Failure before the build

On the branch before the code (no `types.ts`, `client.ts` or `rest-client.ts` in `src/core/github/`).

`npx vitest run test/core/github/client.test.ts test/core/github/client-types.test.ts`: exit 1.

~~~
 FAIL  test/core/github/client-types.test.ts [ test/core/github/client-types.test.ts ]
Error: Cannot find module '../../../src/core/github/client.js' imported from .../test/core/github/client-types.test.ts
 FAIL  test/core/github/client.test.ts [ test/core/github/client.test.ts ]
Error: Cannot find module '/src/core/github/client.js' imported from .../test/core/github/client.test.ts

 Test Files  2 failed (2)
      Tests  no tests
~~~

Both files fail to load, so no test runs. `npx vitest run` (all files): `Test Files  2 failed | 63 passed (65)`, `Tests  4299 passed (4299)`. The earlier tests still pass.

`npx tsc -p tsconfig.test.json`: 23 errors, all in the two new files and all from the missing modules: 8 TS2307 (cannot find `client.js`, `rest-client.js`, `types.js`), 11 TS2694 (the types missing on the core barrel), 3 TS2339 (`createClient` missing on the core), 1 TS2554 (an `expectTypeOf` check whose type is an error type).

`npx eslint test/core/github/client.test.ts test/core/github/client-types.test.ts`: 96 errors, all from the missing modules, so their types resolve to error types: 37 `no-unsafe-member-access`, 26 `no-unsafe-call`, 25 `no-unsafe-assignment`, 7 `no-unsafe-argument`, 1 `no-redundant-type-constituents`.

The tester also ran the tests against a throwaway build of the spec, in a copy of the repo outside the worktree (the worktree's `src/` was not touched). All 127 passed, the whole suite passed (`65 passed`, `4426 passed`), and the typecheck and `npx eslint` on both test files were clean. Of 26 one-change breaks of that build, each failed at least one test: `in` in place of `Object.hasOwn` for `repo`; no array check on `config`; no array check on `options`; U+0020 let into the login; a login of 101 or of 0 characters; an inherited `login` checked; inherited options kept; `undefined` options kept; every own key kept; `repo` not frozen; the copy not frozen; the object given kept as the copy; the repo lower-cased; `options` checked before `config`; the login or the repo echoed in the message; one call that throws at once; a wrong task ID; a call that reads the token, calls `fetch`, or logs; building that calls `token`; a call that resolves; `GITHUB_ERROR` in place of `INTERNAL`; the barrel exporting `rest-client.js`.

## Notes for the builder

- `_`-named parameters do not pass lint here: the throwaway build's `rest-client.ts` with `_query`, `_number` and so on gave 13 `@typescript-eslint/no-unused-vars` errors (the config has no `argsIgnorePattern`). Plan step 3 says "`_`-named, so lint passes", which is wrong. A method may leave out its parameters and still implement the interface.
- `ClientOptions` is checked with `toEqualTypeOf` against a flat object type. The design's `interface ClientOptions extends Pick<RequestOptions, ...>` passes; a type alias written as an intersection (`Pick<...> & { login?: string }`) fails that check.
