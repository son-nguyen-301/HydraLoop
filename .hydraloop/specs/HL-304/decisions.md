# Draft decisions: HL-304

- `test/core/github/no-graphql.test.ts` scans every file under `src/` with `scanTree` from `test/support/no-graphql.ts` and fails on any line that holds `graphql` (any case) or a `gh issue` or `gh pr` command, unless the line is a comment that starts with `no graphql:`. It is a guard against mistakes and does not see calls built from parts. Hard rule 2 and D-003 get checked by a tool, not only by the reviewer. From HL-304 (PR #469).
