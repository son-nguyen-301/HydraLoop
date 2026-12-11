# Plan: HL-305 Define the GitHubClient interface and the Issue type

Self-checked (small depth). Builds [spec.md](spec.md) from [design.md](design.md).

## Files

| File | Change |
| --- | --- |
| `src/core/github/types.ts` | New. The data types, copied from design.md "The data", with their doc comments. |
| `src/core/github/client.ts` | New. The input types, `ClientOptions`, `GitHubClient`, and `createClient`. Imports `repoName` from `../config/kinds.js`, `RequestOptions` (type) from `./request.js`, `RepoConfig` (type) from `../config/schema.js`, and `RestGitHubClient` from `./rest-client.js`. |
| `src/core/github/rest-client.ts` | New. `RestGitHubClient`. Imports `HydraError` from `../errors.js` and only types from `./client.js` and `./types.js`. |
| `src/core/index.ts` | Add `export * from './github/types.js'` and `export * from './github/client.js'` after `request.js`. |
| `docs/architecture.md` | Add a "Core" line after the `request.ts` line. Edit the "Planned" line. |
| `test/core/github/client.test.ts` | New, by the tester: items 3 to 8. |
| `test/core/github/client-types.test.ts` | New, by the tester: item 2 (type-level checks with `expectTypeOf`, plus values built by hand). |

## Steps

1. The tester writes `tests.md` and the two test files from the spec, and runs them: they fail, since the modules do not exist.
2. Write `types.ts`.
3. Write `rest-client.ts`: a class with `readonly repo` and `readonly options`, a constructor that stores them, and 9 methods. Each method is not `async`-with-a-throw; it returns `Promise.reject(notBuilt('<call>', '<task>'))`, where `notBuilt` builds the `HydraError`. Methods leave out the parameters they do not use (the lint config has no `argsIgnorePattern`, so `_`-named ones fail `no-unused-vars`); a method with fewer parameters still implements the interface.
4. Write `client.ts` and `createClient`: the three checks in spec order with `Object.hasOwn`, `repoName.safeParse`, and a login regex `^[\x21-\x7E]{1,100}$`; then split `repo` at its one `/`, freeze `{ owner, name }`; copy the six own keys that are not `undefined` into a fresh object and freeze it.
5. Re-export from `src/core/index.ts`. Check no name clash (typecheck).
6. Edit `docs/architecture.md`.
7. Run `npm run format`, then `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`. Scan the new files for control characters (memory `tooling/escape-line-separators.md`).
8. Commit and push after each step that compiles.

## Tests to add

- `test/core/github/client.test.ts`: the `createClient` checks (items 3, 4), the result shape (item 5), no token, fetch or option call (item 6), each stub's rejection (item 7), and the barrel exports (item 8).
- `test/core/github/client-types.test.ts`: the type-level checks (item 2).

Tests use made-up values only (`test-token-1`), and spies for `fetch` and `token`. No real GitHub call.

## Risks

- A name in `types.ts` clashes with an export of the barrel: `export *` then fails typecheck. Checked in the design; typecheck proves it.
- An import loop between `client.ts` and `rest-client.ts`: `rest-client.ts` uses `import type` only, so there is no loop at run time.
- `exactOptionalPropertyTypes` or other strict flags may reject the options copy; build it as a mutable record, then freeze and cast once.
