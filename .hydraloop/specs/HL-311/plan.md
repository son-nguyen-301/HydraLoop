# Plan: HL-311

## Files

| File | Change |
| --- | --- |
| `src/core/github/ci.ts` | New. `CiCheckRun`, `CiCommitStatus`, `CiContext`, `ciStateOf`, `getCiState`, the fixed messages, the page loop and the two answer readers. Imports `request` and `GitHubApiError` from `request.js`, types from `types.js` and `RepoRef` (type only) from `client.js`. Never imports `rest-client.ts`. |
| `src/core/github/client.ts` | Add `getCiState(sha: string): Promise<CheckState>` to `GitHubClient`, with a doc comment. Fix the file and interface comments that say the CI call comes later. |
| `src/core/github/rest-client.ts` | `getCiState(sha)` calls `ci.getCiState` with `{ repo: this.repo, options: <the same request options the blocked-by context gets> }`. Update the file comment. |
| `test/support/fake-github.ts` | `seedCi` and `getCiState`, a `Map` from sha to frozen lists, through `ciStateOf`. Update the file comment. |
| `test/core/github/ci.test.ts` | New, by the tester: items 1 to 6. |
| `test/support/fake-github-ci.test.ts` | New, by the tester: item 7. |
| `docs/architecture.md` | The client line names the CI call and `ci.ts`. |

## Steps

1. The tester writes `tests.md` and the two test files; they fail (no `ci.ts`, no `getCiState`).
2. Write `ci.ts`: the sha check first (sync, inside the async function so it rejects), then the check runs loop, then the status loop, each page read by its reader, then `ciStateOf`.
3. Wire `RestGitHubClient` and the interface.
4. Add the fake calls.
5. Update the comments and `docs/architecture.md`.
6. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`; scan the new files for raw U+2028, U+2029 and control characters.

## Tests to add

Listed in spec items 1 to 7. Fake `fetch`, fake `sleep`, fixed `now`, made-up token, as `dependencies.test.ts` does; the `getToken` spy shows no token read for a bad sha.

## Risks

- Lint on a stub parameter named `_` (memory `tooling/stub-params-left-out.md`): none planned.
- A page of exactly 100 items with a `total_count` that lies: covered by the cap and its test.
- The approved fake test lists the 22 client calls by name; adding one to the interface does not break it (it checks the listed names only).
