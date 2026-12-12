# Plan: HL-304

## Files

- `test/support/no-graphql.ts` (new): `GraphqlHit`, `scanText`, `scanTree`, and the module comment with the "does not see" list.
- `test/core/github/no-graphql.test.ts` (new): the tester writes it, items 1 to 5. It imports from `../../support/no-graphql.js`. Items 2 and 5 build temp folders with `mkdtempSync(join(tmpdir(), ...))` and remove them in `afterEach`.
- `src/core/never/check.ts`: lines 20, 639 and 645 start with `no graphql:`. Comment text only.
- `docs/architecture.md`: line 38 names the test.
- `.hydraloop/specs/HL-304/`: investigation, rules pack, spec, plan, tests, decisions, evidence.

## Steps

1. The tester writes `tests.md` and the test file from the spec. They fail (no module; and the real `src/` scan finds the three comments).
2. `no-graphql.ts`:
   - `BANNED = [/graphql/i, /\bgh[ \t]+(?:issue|pr)\b/i]`, `ALLOWED = /^[ \t]*(?:\/\/|\/\*\*?|\*)[ \t]*no graphql:/`.
   - `scanText`: `text.split('\n')`, for each line drop a trailing `\r`; banned and not allowed gives a hit with `line: i + 1` and the trimmed text.
   - `scanTree`: a walk with `readdirSync(dir, { withFileTypes: true })`; folders go in, plain files are read; a symbolic link is neither, so it is skipped. Collect relative paths with `/`, sort, then scan each.
3. Comment edits in `check.ts`. Line 20 leaves the list item text the same after the prefix: `// no graphql: - gh api graphql, ...` reads badly, so it becomes its own line after the list, `// no graphql: it does not see gh api graphql either.`, and the list item is cut to `an --input body beyond the checks that count it`.
4. The docs line.
5. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, the planning check. Commit and push after each step.
6. Run the proofs and save the evidence.

## Tests to add

`test/core/github/no-graphql.test.ts`: items 1 to 5.

## Risks

- A symbolic link test needs `symlinkSync`; it works on Linux and macOS, the CI runners.
- The real-tree test reads the repo from the test file's own path (`new URL('../../../src/', import.meta.url)`), so the working folder does not matter.
- The ban on `graphql` in comments means a future comment that explains the rule must use the `no graphql:` start. That is what the issue asks.
