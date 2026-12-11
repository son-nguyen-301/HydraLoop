# Plan: HL-312 Blocked-by calls

## Files

| File | Change |
| --- | --- |
| `src/core/github/dependencies.ts` | New. Header comment. `DependencyContext` type (`repo`, `options`, `toIssue`) and `AnswerPlace`. Message table `DEPENDENCY_MESSAGES`. Private helpers: `blockedByPath(repo, n)`, `checkNumber(message, value)`, `lookupId(ctx, blocker)`, `readBlockers(ctx, n)`, `has(ctx, n, id)`. Exported `listBlockedBy(ctx, number)`, `addBlockedBy(ctx, number, blocker)`, `removeBlockedBy(ctx, number, blocker)`, all `async`. Imports `request`, `paginate`, `GitHubApiError` and types from `request.ts`, `RepoRef` type from `client.ts`, `Issue` type from `types.ts`. |
| `src/core/github/rest-client.ts` | Header comment names the blocked-by calls. Import the 3 functions. A private method `dependencyContext()` gives `{ repo: this.repo, options: requestOptions(this.options), toIssue }`. The 3 methods call the functions. |
| `src/core/github/client.ts` | Header and `GitHubClient` comments: story 3.4's blocked-by calls are built; the CI call of story 3.3 and the milestone calls of story 3.4 come later. The 3 interface members with short doc comments (list: every page, GitHub's order, each with its state, a blocker in another repo has that repo's number; add and remove: look up the id, safe to repeat, how a repeat is told). |
| `docs/architecture.md` | Client line: name the blocked-by calls and the repeat rule. |
| `test/core/github/dependencies.test.ts` | New. The tester writes it. |
| `.hydraloop/specs/HL-312/decisions.md` | Draft rows. |

`client.ts` imports nothing new at run time (`RepoRef` is a type import in `dependencies.ts`), so there is no import cycle: `client.ts` imports `rest-client.ts`, which imports `dependencies.ts`, which imports only types from `client.ts`.

## Steps

1. Tester writes `dependencies.test.ts` from the spec; it fails on the code as it is (the calls do not exist).
2. `client.ts`: the 3 interface members and comments.
3. `dependencies.ts` and the `rest-client.ts` methods.
4. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. Scan new and changed files for real control characters.
5. `docs/architecture.md`, `decisions.md`.
6. Commit and push after each step that passes.

## Tests to add

All in `test/core/github/dependencies.test.ts`, written by the tester: one `describe` per acceptance item 1 to 4, in the style of `comments.test.ts` (fake fetch with a fresh `Response` per answer, fake sleep, fixed now, made-up token, spies on the global fetch and `getToken`).

## Risks

- A 422 for another reason while the link is there anyway (for example a race with another run that added it) resolves. That is the right end state.
- The read back costs one more list call only on a 422 or a 404.
- `client.test.ts` lists the first 9 calls by name; adding calls does not break it. No approved test is changed.
