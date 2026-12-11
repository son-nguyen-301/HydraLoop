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
   - The parts that are not `GitHubClient` calls: the constructor and its `TypeError`s (a bad `repo` or `start`); `repo` and the private `login`; `now` as an arrow field and `advance(ms)`; the five seed calls (`seedIssue`, `seedPullRequest`, `seedComment`, `seedLabel`, `seedBlockedBy`), each adding an `ededed` repo label for a name the repo lacks; `blockedBySummary`; the id rule (`1000000 + number`), the comment id sequence from 2000001 and the made-up sha counter.
   - The 404 paths of `listComments`, `listBlockedBy` and the `removeBlockedBy` read back end with `?per_page=100`, as `paginate` sends them.
   - The calls, in the spec's order and with its paths and messages. The guard messages and the `markReady` and merge messages are copied from `rest-client.ts` word for word.
   - `writes` is a getter that gives a frozen copy of the log.
3. Run the tests until all pass. Then `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`.
4. Scan both new files for real control characters (memory `tooling/escape-line-separators.md`).
5. Change the `CONTRIBUTING.md` line to: "Tests never call a real outside service: GitHub, npm or a model. Pass in a fake instead, as the fake stdout above. For GitHub, use `FakeGitHub` from `test/support/fake-github.ts`, and never a real token."
6. Write two draft decisions in `decisions.md`, stating only what the code does: (a) `FakeGitHub` in `test/support/fake-github.ts` copies the GitHub and client rules the core leans on, with the real error classes and messages, checks only numbers and closed sets, logs the 13 write calls in `writes` while seed calls log nothing, and has a clock moved only by `advance`, writing ISO UTC times with no milliseconds; (b) `blockedBySummary(n)` gives `blocked_by` (open blockers) and `total_blocked_by` (all), as GitHub does.
7. Post a note on #61 (HL-313) with the `issue_dependencies_summary` fact, as a `note` marker comment. It does not edit the issue text. A run step, not part of the diff. Done this run.

## Tests to add

`test/support/fake-github.test.ts`, one `describe` per test item of the spec (2 to 10, 14, 15). Item 1 is a typed assignment in the same file, proved by `npm run typecheck`. Items 11 to 13 and 16 are commands.

## Risks

- **Lint on an `async` method with no `await`.** `@typescript-eslint/require-await` is in `recommendedTypeChecked`, and a file-wide turn-off is not allowed (CONTRIBUTING). So the methods are not `async`. Each write method returns `this.write(name, args, () => body)`: `write` returns `new Promise((resolve) => { log(); resolve(body()) })`: the executor runs at once, so the entry is logged when the call starts, and a throw in the copy or the body becomes a rejection. Reads return `this.read(() => body)`, the same without the log. The spec's "What every call gives" asks for this: each call gives a promise and never throws synchronously.
- **`structuredClone` of a value it cannot copy** (a function, a Proxy). The copy runs inside the promise, so the call rejects with the clone error and nothing is logged. Steps pass plain data, so this is not handled further.
- **A stale copy.** Every given value is built fresh from the stored item, so a later change does not reach it.
- **Unused parameters.** None: every method uses its parameters (memory `tooling/stub-params-left-out.md`).
