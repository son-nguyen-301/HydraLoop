# Plan: HL-309 PR calls

## Files

| File | Change |
| --- | --- |
| `src/core/github/client.ts` | Add `PullRequestListState`, `MergeMethod`, `NewPullRequest`, `PullRequestQuery`, `MergeOptions`, and the 5 calls on `GitHubClient`, each with a short doc comment (`openPullRequest`: not retried; recover with `listPullRequests({ head })`; `markReady`: rejects while GitHub leaves the PR a draft; `mergePullRequest`: not retried, 405 and 409 say "did not merge"). Header and interface comments: the PR calls are built; the comment and CI calls of story 3.3 and the calls of story 3.4 come later. Imports `PullRequest` and `MergeResult` types. |
| `src/core/github/types.ts` | Add `MergeResult { readonly sha: string }`. Drop "HL-309" from the `PullRequest` comments, keeping what they say. |
| `src/core/github/rest-client.ts` | Header comment. New helpers: `readObject` (the safe object check), `isBranch`, `SHA`, `pullsPath`, `readLabelNames` (the labels loop of `toIssue`, moved out so both mappings share it), `toPullRequest`, `pullMisfit`, `mergeMisfit`. The issue `misfit` keeps its text byte for byte. Message tables `OPEN`, `LIST_PULLS`, `MERGE`, plus `MARK_DRAFT`. The 5 methods. |
| `test/core/github/pulls.test.ts` | New (tester). Spec items 1 to 8. |
| `docs/architecture.md` | The client line names the PR calls and the mark ready refusal. No "HL-309". |
| `.hydraloop/specs/HL-309/decisions.md` | Two draft rows: the PR calls and mapping; the markReady refusal and the merge errors. |

No change to `src/core/index.ts`: it already exports `client.js` and `types.js`.

## Steps

1. **Tester** writes `tests.md` and `pulls.test.ts`, and runs them on the code as it is. They fail: the calls do not exist (`client.openPullRequest is not a function`), and the types test fails typecheck. Recorded in `tests.md`.
2. `types.ts`: `MergeResult`, comment edits.
3. `client.ts`: types and interface. `RestGitHubClient` must implement the new members, so steps 3 and 4 land in one commit to keep typecheck green.
4. `rest-client.ts`:
   - `readObject(value)`: `try { return typeof value === 'object' && value !== null && !Array.isArray(value) } catch { return false }`.
   - `readOwn` already puts `Object.hasOwn` and the read in one `try`.
   - `isBranch(value)`: a string, length 1 or more, no `:`, no `\s`, no U+0000 to U+001F or U+007F (`/^[^:\s\x00-\x1f\x7f]+$/`).
   - `SHA = /^[0-9a-f]{40}$/`.
   - `pullsPath(repo)`: `/repos/<owner>/<name>/pulls`.
   - `toPullRequest(data, where)`: own keys through `field`; `head` and `base` read with `field` too; labels as in `toIssue`; `pullMisfit` gives `GitHub sent a pull request HydraLoop cannot read for <METHOD> <path>.` with `tries: 0`.
   - `openPullRequest`: the 6 checks in order, then POST with the body in key order, map.
   - `getPullRequest`: `checkNumber`, GET, map.
   - `listPullRequests`: the 3 checks, `paginate` with `{ state }` plus `head: `${repo.owner}:${head}`` when given, map each item with status 200.
   - `markReady`: `checkNumber`, PATCH `{ draft: false }`, map, draft true: throw the fixed error.
   - `mergePullRequest`: the 5 checks, PUT with `idempotent: false` in a `try`; catch a `GitHubApiError` with status 405 or 409 and throw the new one; read the 2xx answer in the spec's order; give `Object.freeze({ sha })`.
5. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`. Scan the changed files for real control characters (memory `tooling/escape-line-separators.md`).
6. `docs/architecture.md` line, `decisions.md` rows.
7. Prove: spec items 1 to 13, each output in `evidence/<item>-<proof>.txt`.
8. Commit and push after each step; steps 3 and 4 are one commit.

## Tests to add

- `test/core/github/pulls.test.ts`: spec items 1 to 8, with a fake `fetch` built from a list of answers (a fresh `Response` each, or a rejection for a network error) that records each URL, method, headers and body; a fake `sleep`; a fixed `now`; `token: () => Promise.resolve('test-token-1')` as a spy; the default `getToken` wrapped in a spy (as `labels.test.ts` does) so a token read before the checks shows; a `log` with a spy `debug`. A full PR answer fixture with every field plus extra keys.

## Risks

- **Circular import.** `client.ts` imports `RestGitHubClient`, and `rest-client.ts` imports only types from `client.ts`. Keep it that way: no value import from `client.ts` in `rest-client.ts`.
- **The query encoding of `head`.** `paginate` sets params with `URLSearchParams`, which encodes `:` and `/`. The tests read the params back with `URLSearchParams`, so the encoding does not matter.
- **A 405 after a retry.** The merge PUT has `idempotent: false`, so a 405 never follows a 5xx in the same call. A 405 can still follow a rate-limit wait (a rate limit is waited out for every method); the message is then right, since GitHub did not merge on a 429.
- **Lint.** `@typescript-eslint` rules on `unknown`: every read goes through `field` and type guards.
- **Typecheck of the tests before the build.** `pulls.test.ts` uses the new types, so `npm run typecheck` fails until steps 3 and 4 land. That is the expected red state.
