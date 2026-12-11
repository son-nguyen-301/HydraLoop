# Plan: HL-307 Label calls and ensureLabels

## Files

| File | Change |
| --- | --- |
| `src/core/github/labels.ts` | New. `HYDRALOOP_LABELS`: the 13 labels of the spec table, each frozen, in a frozen array. Imports the `Label` type only. |
| `src/core/github/rest-client.ts` | Build the 4 label calls, `toLabel`, `listLabels` (module function used by `listRepoLabels` and `ensureLabels`), `readLabelSet` (the `ensureLabels` checks). Drop `notBuilt`. Update the header comment. |
| `src/core/github/client.ts` | Interface comments: drop "(HL-307)"; keep the behaviour words. Header comment: the label calls are built. |
| `src/core/github/types.ts` | `Label` comments: drop "(HL-307)". |
| `src/core/index.ts` | `export * from './github/labels.js'`. |
| `test/core/github/labels.test.ts` | New (tester). Spec items 1 to 7. |
| `test/core/github/client.test.ts` | Tester drops the "not built yet" cases (spec item 8). |
| `docs/architecture.md` | The client line: the label calls work; the set is in `labels.ts`. No "HL-307". |
| `.hydraloop/specs/HL-307/decisions.md` | Two draft rows: the label calls; the label set. |

## Steps

1. **Tester** writes `tests.md`, `labels.test.ts` and the `client.test.ts` change, and runs them on the code as it is: the label call tests fail ("not built yet"), the set tests fail (no `labels.ts`). Recorded in `tests.md`.
2. `labels.ts`.
3. `rest-client.ts`:
   - `labelsPath(repo)`: `/repos/<owner>/<name>/labels`.
   - `toLabel(data, path)`: own keys through `field`, the misfit `GitHubApiError` with status 200 and `tries: 0`.
   - `listLabels(repo, options)`: `paginate<unknown>(path, {}, requestOptions(options))`, map each item.
   - `readLabelSet(value)`: one `try` around `Array.isArray`, the length and each index read and object check; per key, one `try` around `Object.hasOwn` and the read. Returns the checked `Label` list or throws the right `TypeError`.
   - `addLabels`: `checkNumber`, `readNames(value, false)`, empty: return; else `request('POST', ..., { labels }, { ...requestOptions(this.options), idempotent: true })`.
   - `removeLabel`: `checkNumber`, name check (`typeof`, length, not `.` / `..`, `encodeURIComponent` in a `try`), then `request('DELETE', ...)` in a `try`; a `GitHubApiError` with `status === 404` returns.
   - `listRepoLabels`: `listLabels(this.repo, this.options)`.
   - `ensureLabels`: `readLabelSet`, empty: return `[]`; `listLabels` once; a `Set` of folded names; loop and POST with `requestOptions(this.options)` (no `idempotent`).
4. Comments in `client.ts`, `types.ts`; the barrel line.
5. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`. Scan changed files for real control characters (memory `tooling/escape-line-separators.md`).
6. `docs/architecture.md` line, `decisions.md` rows.
7. Prove: spec items 1 to 13, each output in `evidence/<item>-<proof>.txt`.
8. Commit and push after each step.

## Tests to add

- `test/core/github/labels.test.ts`: spec items 1 to 7, with a fake `fetch` built from a list of answers (a fresh `Response` each) that records each URL, method, headers and body; a fake `sleep`; a fixed `now`; `token: () => Promise.resolve('test-token-1')` as a spy; a `log` with a spy `debug`. Clients made with `createClient({ repo: 'o/r' }, options)`.
- `test/core/github/client.test.ts`: spec item 8.

## Risks

- **The approved HL-305 tests.** Items 6 and 7 of `client.test.ts` lose their label-call cases. The spec names it (item 8); the tester makes the change, and the code reviewer sees it. Unused helpers in that file go too, or lint fails.
- **Dot segments.** `..` in a path would be dropped by the URL parser. The name check refuses `.` and `..`; `encodeURIComponent` leaves `.` as it is, so the check is on the raw name.
- **Case.** GitHub label names are unique without case. The A-Z fold covers ASCII names. A non-ASCII name GitHub folds and the fold does not would get a 422 on create, which rejects; the set is ASCII.
- **Lint.** No unused parameter; `notBuilt` goes away with its last caller.
