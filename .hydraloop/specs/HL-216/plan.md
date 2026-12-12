# Plan: HL-216

## Files

- `src/core/never/secrets.ts` (new): the types, the shape table, the placeholder rule, `scanSecrets`, `addedLines`.
- `src/core/index.ts`: `export * from './never/secrets.js'` after `check.js`.
- `src/cli/commands/push.ts`: a `scanBranch(git, dir, branch, base)` step after `checkCommand`, before the push loop. Update the module comment.
- `docs/architecture.md`: the secrets line and the push sentence.
- Tests (by the tester): `test/core/never/secrets.test.ts` (items 1 to 7, 10), `test/cli/push-secrets.test.ts` (items 8, 9), and the listed changes in `test/cli/push.test.ts` (item 11).

## Steps

1. Tester writes the tests; they fail (no module, no scan step).
2. Write `secrets.ts`. Shapes 1 to 5 are global regexes with a lookbehind `(?<![A-Za-z0-9])` and a run with no upper bound; a match takes the whole run, so the next search starts after it and the scan stays linear. Extra rules (digit, letter) and the placeholder rule run on the body. Shape 6 finds hex runs with a global regex, then tests a fixed name regex anchored at the end of the 64 characters before the run, so each look-back is bounded.
3. Per line, collect hits from all shapes, keep the one whose shape comes first in the table. Freeze.
4. `addedLines`: one pass over `diff.split('\n')` with the hunk counters.
5. Wrong-call checks inside one `try`, rethrown as the fixed `TypeError`.
6. Push: the three git calls and the refusals. Base: `config.base` unless `default-branch`, else `main`.
7. Docs. `npm run format`, lint, typecheck, test, build. Proofs.

## Risks

- A false positive refuses a real push. The trial scan of this repo found none; item 13 proves it on the build.
- The scan of a new repo (no `origin/<base>`) reads the whole tree; a very large repo can pass the 10 MB runner limit. Listed under "Does not see".
- Writing a token shape in a test file makes this PR's own push refused by a later `hydraloop push`. Tests build tokens at run time.
