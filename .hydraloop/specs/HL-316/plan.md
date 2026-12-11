# Plan: HL-316 Write FakeGitHub

## Files

| File | Change |
| --- | --- |
| `test/support/fake-github.ts` | New. `FakeGitHub` and its types. |
| `test/support/fake-github.test.ts` | New. The acceptance tests (the tester writes them first). |
| `CONTRIBUTING.md` | The Tests line about the fake GitHub: it exists, in `test/support/fake-github.ts`. |
| `.hydraloop/specs/HL-316/` | Stage files, `decisions.md`, evidence. |

No file under `src/` changes. `vitest.config.ts` already runs `test/**/*.test.ts`; `tsconfig.test.json` already type-checks `test/`; `eslint.config.js` already lints it. None changes.

## Steps

1. The tester writes `tests.md` and `test/support/fake-github.test.ts` from the spec. They fail first: the module does not exist, so the file fails to load. Recorded in `tests.md`.
2. Write `test/support/fake-github.ts`:
   - Imports, with `.js` endings: `GitHubClient` and its input types from `../../src/core/github/client.js`; the data types from `../../src/core/github/types.js`; `GitHubApiError` from `../../src/core/github/request.js`; `HydraError` from `../../src/core/errors.js`.
   - Private state: one `Map<number, Item>` for issues and PRs (an `Item` has `kind: 'issue' | 'pr'` and the stored fields, mutable inside the fake), a `Map<number, StoredComment>`, an array of repo labels, a `Map<number, number[]>` of blocked-by links (issue to blocker numbers, in link order), the next number, the next comment id, the sha counter, the clock in ms, and the write log.
   - Helpers: `fold(name)` (A-Z only), `iso(ms)` (`toISOString` with `.\d{3}Z` cut to `Z`), `madeUpSha()`, `notFound(method, path)` and `invalid(method, path)` (a `GitHubApiError` with `tries` 1), `checkNumber(call, value, what = 'number')`, `toIssue(item)`, `toPullRequest(item, fromList)`, `toComment(stored)` (each builds a new frozen object with exactly the type's keys and frozen arrays), `labelName(name)` (finds the repo label folded or adds it with `ededed`), `addItemLabels(item, names)`.
   - `log(call, args)`: drops trailing `undefined`, `structuredClone`s the rest, deep-freezes, pushes `{ call, args }`. Each write method calls it first, before any check.
   - Each method gives a promise and never throws: see the first risk.
   - The calls, in the spec's order and with its paths and messages. The guard messages and the `markReady` and merge messages are copied from `rest-client.ts` word for word.
   - `writes` is a getter that gives a frozen copy of the log.
3. Run the tests until all pass. Then `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`.
4. Scan both new files for real control characters (memory `tooling/escape-line-separators.md`).
5. Change the `CONTRIBUTING.md` line to: "Tests never call a real outside service: GitHub, npm or a model. Pass in a fake instead, as the fake stdout above. For GitHub, use `FakeGitHub` from `test/support/fake-github.ts`, and never a real token."
6. Write the draft decision in `decisions.md`.
7. Post a note on #61 (HL-313) with the `issue_dependencies_summary` fact, as a `note` marker comment. It does not edit the issue text.

## Tests to add

`test/support/fake-github.test.ts`, one `describe` per acceptance item 2 to 10 of the spec. Item 1 is a typed assignment in the same file, proved by `npm run typecheck`. Items 11 to 13 are commands.

## Risks

- **Lint on an `async` method with no `await`.** `@typescript-eslint/require-await` is in `recommendedTypeChecked`, and a file-wide turn-off is not allowed (CONTRIBUTING). So the methods are not `async`. Each write method returns `this.write(name, args, () => body)`: `write` logs at once, then returns `new Promise((resolve) => resolve(body()))`, so a throw in the body becomes a rejection. Reads return `this.read(() => body)`, the same without the log. Step 2's "each method is `async`" means this: each gives a promise and never throws.
- **`structuredClone` of a value it cannot copy** (a function, a Proxy). The log then throws. Steps pass plain data, so this is not handled; the call rejects with the clone error, which the spec does not promise against.
- **A stale copy.** Every given value is built fresh from the stored item, so a later change does not reach it.
- **Unused parameters.** None: every method uses its parameters (memory `tooling/stub-params-left-out.md`).
