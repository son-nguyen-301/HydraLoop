# Plan: HL-314

## Files

- `src/core/github/milestones.ts` (new): `MilestoneContext`, the fixed messages, `toMilestone`, `pickCurrentMilestone`, `listMilestones`, `currentMilestone`, `closeMilestone`. Header comment in the style of `dependencies.ts`.
- `src/core/github/client.ts`: `MilestoneQuery`, `CurrentMilestoneOptions`, the three calls on `GitHubClient` with doc comments; header comment.
- `src/core/github/rest-client.ts`: a `milestoneContext()` helper and the three methods; header comment.
- `src/core/github/types.ts`: the `Milestone` doc comments name the rule (no key change).
- `src/core/config/kinds.ts`: `export function isTimeZone`.
- `test/support/fake-github.ts`: milestone store, `seedMilestone`, the three calls, `'closeMilestone'` in `WriteCall` (the comment says 14 write calls).
- `docs/architecture.md`: the client line.

## Steps

1. Tester writes the acceptance tests in `test/core/github/milestones.test.ts` (items 1 to 3, 5) and the fake tests (item 4). Run them: they fail.
2. `kinds.ts` export, then `milestones.ts`, then the client interface, `RestGitHubClient` and the fake.
3. Docs line and header comments.
4. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`.

## Tests to add

- `test/core/github/milestones.test.ts`: fake `fetch` answers as in `dependencies.test.ts`; a fixed `now`; type checks with `expectTypeOf` as the other client type tests do.
- `test/support/fake-github.test.ts` (or the new file): the fake's milestone calls.
- Old tests that list the client's methods or the 13 write calls (for example `client-types.test.ts`, `fake-github.test.ts`): add the new names.

## Draft decisions

In `decisions.md`: where the calls live and how they read answers; the current-sprint rule.

## Risks

- `Intl` time zone data differs by Node build. The tests use zones far from UTC (`Pacific/Kiritimati` +14, `Pacific/Pago_Pago` -11) that every ICU build has.
- A test that checks the exact key list of `GitHubClient` or `WriteCall`: the full run finds it.
