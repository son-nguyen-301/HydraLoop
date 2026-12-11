# Plan: HL-310 Comment calls - list, create, update

## Files

| File | Change |
| --- | --- |
| `src/core/github/client.ts` | Header comment: the PR and comment calls of story 3.3; the CI call (HL-311) and story 3.4 come later. Add `UpdateCommentOptions`. Add the 3 calls to `GitHubClient`, each with a short doc comment (list: issues and PRs, every page, oldest first; create: not retried on a 5xx, read the comments back before you try again; update: the guard, `force`). Update the `GitHubClient` doc comment the same way as the header. Import `Comment`. |
| `src/core/github/types.ts` | `Comment` field comments: drop "(HL-310)" and "HL-310 returns it."; say what each field is for. No type change. |
| `src/core/github/rest-client.ts` | Header comment names the comment calls and `toComment`. Add `commentMisfit`, `isTime`, `toComment`, `readComment` (module function, like `readIssue`, so a replaced method cannot skip the guard's read), the message tables `COMMENT`, and the 3 methods. Import `Comment` and `UpdateCommentOptions`. |
| `docs/architecture.md` | Client line: name the comment calls, oldest first, and the guard. |
| `test/core/github/comments.test.ts` | New. The tester writes it. |
| `.hydraloop/specs/HL-310/decisions.md` | Two draft rows: the comment calls, and the `updateComment` guard. |

## Steps

1. Tester writes `comments.test.ts` from the spec; it fails on the code as it is (the calls do not exist).
2. `client.ts`: the type and the 3 interface members. Run `npm run typecheck` (only the test file errors on missing behaviour should be left: none, once step 3 is done).
3. `rest-client.ts`:
   - `isTime(value)`: a string and `Number.isFinite(Date.parse(value))`.
   - `toComment(data, where)`: own keys through `field`, the table in the spec, `Object.freeze` of `{ id, author, body, created_at, updated_at }`.
   - `commentsPath(repo, n)` = `${issuesPath(repo)}/${n}/comments`; `commentPath(repo, id)` = `${issuesPath(repo)}/comments/${id}`.
   - `readComment(repo, options, id)`: one GET, mapped.
   - `listComments`: `checkNumber`, `paginate(path, {}, requestOptions(...))`, map with status 200, then `items.map((c, i) => [Date.parse(c.created_at), i, c])` sorted by time then index, so the order holds on every engine. Return a new array.
   - `createComment`: `checkNumber`, body check with `isTitle`, POST `{ body }`, map.
   - `updateComment`: id and body checks; options with `readObject` and `readOwn` (all in a `try`); the guard as in `updateIssue`, but reading the comment through `readComment`; PATCH `{ body }`, map.
4. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. Scan new and changed files for real control characters.
5. `docs/architecture.md`, `decisions.md`.
6. Commit and push after each step that passes.

## Tests to add

All in `test/core/github/comments.test.ts`, written by the tester: one `describe` per acceptance item 1 to 5, in the style of `pulls.test.ts` (fake fetch with a fresh `Response` per answer, fake sleep, fixed now, made-up token, spies on the global fetch and `getToken`).

## Risks

- Sort stability: `Array.prototype.sort` is stable in Node 20, but the index tie-break makes the order explicit.
- The guard reads the comment and then patches it; another user could edit between the two. The author of a comment never changes, so the check holds.
- A large comment list: `paginate` caps at 1000 pages (D-055).
- `client.test.ts` lists the first 9 calls by name; adding calls does not break it. No approved test is changed.
