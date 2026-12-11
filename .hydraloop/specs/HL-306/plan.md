# Plan: HL-306 Issue calls - list, get, create, update, close

## Files

| File | Change |
| --- | --- |
| `src/core/github/rest-client.ts` | Build the 5 issue calls, the argument checks, the mapping function `toIssue` and the guard. The 4 label calls stay stubs with no parameters (memory `tooling/stub-params-left-out.md`). |
| `src/core/github/client.ts` | `createClient`: type checks for `fetch`, `sleep`, `now`, `token` and `log`; every read of `config.repo`, an option and `log.debug` in a `try`, a throw giving that key's fixed `TypeError`. Doc comments on the interface: drop "(HL-306)" where the call is now built; keep the behaviour words. |
| `test/core/github/issues.test.ts` | New (tester). Spec items 1 to 8. |
| `test/core/github/client-options.test.ts` | New (tester). Spec item 9. |
| `test/core/github/client.test.ts` | Tester changes items 6 and 7 so they cover only the 4 label calls (spec item 10). |
| `docs/architecture.md` | The client line (line 54): the issue calls work; the label calls reject with `INTERNAL` until HL-307. No "HL-306" left. |
| `.hydraloop/specs/HL-306/decisions.md` | Two draft rows: the issue calls (paths, params, PR drop, mapping, errors, the guard and its `USAGE` code); the `createClient` option checks, which add to D-056. |
| `.hydraloop/specs/HL-306/tests.md`, `evidence/` | Tester's test spec; the proofs. |

No change to `types.ts`, `request.ts`, `src/core/index.ts` or the markers module.

## Steps

1. **Tester** writes `tests.md`, `issues.test.ts`, `client-options.test.ts` and the `client.test.ts` change, and runs them on the code as it is: the new issue tests fail (calls reject "not built yet"), the option tests fail on the cases that need the new checks. Recorded in `tests.md`.
2. **`rest-client.ts` helpers** (module level, not exported):
   - `isObject(v)`: an object, not `null`, not an array.
   - `readOwn(obj, key)`: `{ given: boolean, value, threw: boolean }`. Own key only (`Object.hasOwn`), `undefined` counts as not given, a getter that throws gives `threw`. Each call turns `threw` into its key's fixed message.
   - `isNumber(v)`: `Number.isSafeInteger(v) && v >= 1`.
   - `readNames(value, noComma)`: `Array.isArray`, then a read by index `0` to `length - 1` into a new array; each item a string of length 1 or more (and no `,` when `noComma`); a read that throws fails. Gives the new array or `null`.
   - `foldAscii(s)`: `s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32))`. One pass, A-Z only (D-039).
   - `misfit(where)`: a `GitHubApiError` with `GitHub sent an issue HydraLoop cannot read for <METHOD> <path>.`, the place's `status`, `method`, `path` and `tries: 0`.
   - `toIssue(data, where)`: the mapping table of the spec, through own-key reads, `Object.freeze` on the labels array and on the result. Keys in type order.
   - `requestOptions(options)`: a new object with only the given `fetch`, `sleep`, `now`, `token`, `log` of the client options (never `login`, never `idempotent`).
   - `issuesPath(repo)`: `/repos/<owner>/<name>/issues`.
3. **The calls**, each `async`, each first running its checks in spec order, then:
   - `listIssues`: `paginate<unknown>(path, params, opts)`, drop items with an own `pull_request` key, map the rest with `{ status: 200, method: 'GET', path }`.
   - `getIssue`: `request<unknown>('GET', path/n, undefined, opts)`, map with the answer's status.
   - `createIssue`: build the body, `request('POST', path, body, opts)`, map.
   - `updateIssue`: checks, the guard (no login: `USAGE` at once; else the internal get, fold and compare), then `request('PATCH', ...)`, map. The guard's get calls the same internal get as `getIssue`, not `this.getIssue`, so a caller who replaces the method on the object cannot skip it.
   - `closeIssue`: `request('PATCH', path/n, { state: 'closed', state_reason }, opts)`, map.
   The issue calls read `this.repo` (and build the path from it) before `requestOptions(this.options)`. Rewrite the header comment of `rest-client.ts`: drop "It is empty for now", "no call reads `this`" and the note on left-out parameters; say the issue calls read `this.repo` and `this.options`; keep the note that the label calls reject until HL-307 and leave out their parameters.
4. **`client.ts`**: per key in `CLIENT_OPTION_KEYS`, read inside `try`; check by key; for `log`, first check it is an object or a function and not `null`, then read `log.debug` inside `try` and check it is a function. Wrap the `config.repo` read the same way. Keep the copy and freeze as now. Update the interface comments.
5. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`. Scan the changed files for real control characters (memory `tooling/escape-line-separators.md`).
6. `docs/architecture.md` line, `decisions.md` rows.
7. Prove: run spec items 1 to 15 (the tests, item 11's checks, and the command proofs of items 12 to 15 after step 6) and save each output in `evidence/<item>-<proof>.txt`.
8. Commit and push after each step.

## Tests to add

- `test/core/github/issues.test.ts`: spec items 1 to 8. A fake `fetch` built from a list of answers (fresh `Response` each), records each URL, method, headers and body; a fake `sleep` that records waits; a fixed `now`; `token: () => Promise.resolve('test-token-1')`; a `log` with a spy `debug`. Clients made with `createClient({ repo: 'o/r' }, options)`.
- `test/core/github/client-options.test.ts`: spec item 9.
- `test/core/github/client.test.ts`: spec item 10, as above.

## Risks

- **The approved HL-305 tests.** Items 6 and 7 of `client.test.ts` change. The spec names it (item 10); the tester makes the change, and the code reviewer sees it.
- **List status.** A list misfit says status 200 because `paginate` keeps no status. The spec says so.
- **Type of `request` data.** `request<unknown>` keeps the answer `unknown`, so every field read goes through a check; no cast of GitHub's answer to `Issue`.
- **Lint on stubs.** The label stubs keep no parameters; lint has no `argsIgnorePattern`.
- **`this`.** A call detached from its client rejects (reading `this.repo` on `undefined` throws inside the async call). The spec does not pin it, and the changed `client.test.ts` keeps its detached cases only for the label calls.
