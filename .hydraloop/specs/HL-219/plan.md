# Plan: HL-219

## Files

- `src/core/next-id.ts` (new): `nextFreeId`, its fixed messages, and a private argument check.
- `src/core/index.ts`: add `export * from './next-id.js'` after the `ids.js` line.
- `test/core/next-id.test.ts` (new): the tester writes it, items 1 to 10. It uses `FakeGitHub` from `test/support/fake-github.ts`, and small stub clients for call order, errors and odd answers.
- `docs/architecture.md`: a `next-id.ts` line after the `ids.ts` line; drop "the next free task ID (E2), " from the "Planned" line.
- `.hydraloop/specs/HL-219/`: investigation, rules pack, spec, plan, tests, decisions, evidence.

## Steps

1. The tester writes `tests.md` and `test/core/next-id.test.ts` from the spec. They fail (no module).
2. `next-id.ts`:
   - `export async function nextFreeId(gh: Pick<GitHubClient, 'listIssues' | 'listPullRequests'>, config: { readonly id: string }): Promise<string>`. `async`, so every throw is a rejection.
   - Check `gh` in one `try`: `typeof gh === 'object' && gh !== null`, then `typeof gh.listIssues === 'function'` and the same for `listPullRequests`. Keep the two functions read here. Any throw or a false check gives the `gh` message.
   - Check `config` in one `try`: object and not `null`, then read `config.id`. Any throw gives the `config` message. Then `^[A-Z]{2,5}$` on the id.
   - `const issues = await listIssues.call(gh, { state: 'all' })`; `Array.isArray` or the list message. Then the same for `listPullRequests`.
   - One loop per list: skip a non-object or a non-string `title`; `parseTaskId(title, prefix)`; on an ID, `Number(id.slice(prefix.length + 1))`; keep the max.
   - No ID: `formatTaskId(prefix, 1)`. `max === Number.MAX_SAFE_INTEGER`: the `RangeError`. Else `formatTaskId(prefix, max + 1)`.
3. Barrel line and docs lines.
4. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, planning check. Commit and push after each step.
5. Run the proofs and save the evidence.

## Tests to add

`test/core/next-id.test.ts`: items 1 to 10.

## Risks

- Reading the two functions once in the check and calling them with `.call(gh, ...)` keeps `this` right and avoids a second getter read.
- `parseTaskId` is linear, so the loop is linear in all title text.
- `formatTaskId(prefix, 1)` gives `HR-001` through the one formatter, so the padding has one source.
