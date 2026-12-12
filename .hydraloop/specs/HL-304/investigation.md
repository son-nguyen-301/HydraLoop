# Investigation: HL-304 Add a test that bans GraphQL

Issue #49. Story 3.1 (#45), epic E3 (#44), Sprint 2. Labels `size:small`, `P1`, `area:github`. Needs #47 (HL-302, closed).

## What exists today

- Hard rule 2 and D-003: GitHub access in `src/` uses REST only, never GraphQL, because cloud sessions block it. Today only reviewers check it.
- `src/` holds only `.ts` files (`find src -type f ! -name '*.ts'` prints nothing).
- A search of `src/` for `graphql` (any case), `gh issue` and `gh pr` finds three lines, all comments in `src/core/never/check.ts`:
  - line 20: `// - gh api graphql, and an --input body beyond the checks that count it;` (in the "It does not see" list);
  - line 639: `/** The issue numbers gh issue edit names: whole numbers or github.com issue URLs. */`;
  - line 645: `// Every gh issue edit option takes a value, except --remove-milestone. A joined value`.
  None is a GraphQL call. The checker reads `gh issue edit` command lines to judge them; it never runs them.
- `test/docs/agent-files.test.ts` reads repo files from a `ROOT` made with `fileURLToPath(new URL('../../', import.meta.url))`. The new test can do the same.
- `test/support/fake-github.ts` is the one support module today. `vitest.config.ts` runs `test/**/*.test.ts`.
- `docs/architecture.md` line 38 says the core uses REST only, never GraphQL (hard rule 2, D-003).

## What the issue asks

A test, `test/core/github/no-graphql.test.ts`, that reads every `.ts` file under `src/` and fails when one has `/graphql`, `gh api graphql`, or a `gh issue` or `gh pr` command. The word is allowed only in comments that start with `no graphql:`. Proof: the test passes on the clean tree and fails when a fake `/graphql` string is added.

## Depth

small. The `size:small` label sets it. One test and a small support module, three comment edits, no new command or file format, no decision change. One draft decision records the scan rule.

## Choices made here

- The scanner lives in `test/support/no-graphql.ts` (`scanText`, `scanTree`). The guard test and its cases sit in `test/core/github/no-graphql.test.ts`. This lets a separate tester write the test file before the build, as LOOP.md section 9 asks; the scanner is the product code.
- What counts, case-insensitive: the text `graphql` anywhere (this covers `/graphql`, `gh api graphql` and any GraphQL name), and `gh` then spaces then `issue` or `pr` as whole words. Comments are scanned too, as the issue asks.
- What is allowed: a line that is a comment line starting `no graphql:` (after `//`, `/*`, `/**` or `*`). Code before the comment on the same line is not allowed.
- The scan reads every file under `src/`, not only `.ts`, so a `.js` or `.json` file added later is covered too. Today that is the same set.
- The three comments in `src/core/never/check.ts` get the `no graphql:` start. They explain the checker, so they stay. `src/core/never/` is a guard path: a second, security-only reviewer.
- `docs/architecture.md` line 38 names the test, so the rule points to its check.
- What the scan does not see: a call built from parts (`'gh' + ' pr'`, `['gh', 'pr']`), a URL built from parts, and a package that uses GraphQL inside. It is a guard against mistakes, not a proof.

## Open questions

None that block.
