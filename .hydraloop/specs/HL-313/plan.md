# Plan: HL-313

## Files

- `src/core/github/types.ts`: add `total_blocked_by: number | null` to `Issue`, last, with the doc comment from the spec.
- `src/core/github/rest-client.ts`: in `toIssue`, read `issue_dependencies_summary` with `field`; map as the spec says; misfit on anything else. Add `freshBlockers` to the class, calling `dependencies.ts` with `dependencyContext()`. Update the header comment.
- `src/core/github/dependencies.ts`: add `freshBlocker` message `freshBlockers: number must be a whole number of 1 or more` and `export async function freshBlockers(ctx, number)`: check, `readBlockers`, filter `state === 'open'`. Update the header comment.
- `src/core/github/client.ts`: `freshBlockers(number: number): Promise<Issue[]>` on `GitHubClient`, with the doc comment.
- `test/support/fake-github.ts`: `toIssue` adds `total_blocked_by` (link count for an issue item, `null` for a PR item); add `freshBlockers` as a read.
- `docs/architecture.md`: the client line.

## Steps

1. Tester writes the acceptance tests and updates the old tests' expected `Issue` values (new key). Run them: the new ones fail.
2. Types, then `toIssue`, then `freshBlockers` in `dependencies.ts`, the client and the fake.
3. Docs line.
4. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`.

## Tests to add

- `test/core/github/dependencies.test.ts`: items 1 and 2 with a fake `fetch`; item 3 with `FakeGitHub`; item 4 type checks next to the ones there.
- Old tests: add `total_blocked_by` to expected `Issue` values in `issues.test.ts`, `dependencies.test.ts`, `fake-github.test.ts`, and to the key type tests in `client-types.test.ts` and `dependencies.test.ts`. Their REST fixtures with no summary expect `null`; fixtures that have a summary expect its number.

## Draft decisions

- `Issue.total_blocked_by` is `null` when the answer has no summary (a PR); a summary that does not fit is a misfit.
- `freshBlockers` gives only open blockers, from the list every time.

## Risks

- A `toEqual` on a whole `Issue` in a test this plan missed: the full test run finds it.
- The `issue_dependencies_summary` of a REST fixture in an old test may hold a count other than 0: the expected value follows the fixture.
