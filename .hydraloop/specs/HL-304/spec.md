# Spec: HL-304 Add a test that bans GraphQL

## Goal

Cloud sessions block GraphQL (hard rule 2, D-003). Story 3.1: no file under `src/` contains the string `/graphql`. This task adds a test that fails when a file under `src/` names GraphQL or a `gh issue` or `gh pr` command, so a tool checks the rule, not the reviewer.

## In scope

**The scanner**, `test/support/no-graphql.ts` (new):

- `export interface GraphqlHit { readonly path: string; readonly line: number; readonly text: string }`. `line` counts from 1. `text` is the line with spaces and tabs at both ends trimmed and a trailing `\r` dropped.
- `export function scanText(path: string, text: string): GraphqlHit[]`. It splits `text` on `\n` and gives one hit per *banned* line, in line order, each with the given `path`. A file with no banned line gives `[]`.
- `export function scanTree(root: string): GraphqlHit[]`. It reads every file under the folder `root`, in every subfolder, whatever its extension, as UTF-8, and gives the hits of all of them. `path` is the file's path from `root`, with `/` between parts (`core/x.ts`). Files go in path order (plain string sort). It follows no symbolic link and skips anything that is not a plain file or a folder. A missing `root` throws (the error from `node:fs`).

**A banned line** is a line that matches, ignoring case, at least one of:

1. the text `graphql` anywhere (so `/graphql`, `gh api graphql`, `GraphQL`, `graphqlUrl` all match);
2. the word `gh`, then one or more spaces or tabs, then the word `issue` or `pr` (whole words: `gh issue list`, `gh pr merge`, `GH PR`; not `gh prs`, `high issue`, `gh-pr`, `ghpr`);

and is not an allowed line.

**An allowed line** is a comment line whose comment starts with `no graphql:`. Exactly: the line, after leading spaces and tabs, starts with `//`, `/*`, `/**` or `*`, then optional spaces and tabs, then `no graphql:` in lower case. So:

- allowed: `// no graphql: why`, `  /* no graphql: why */`, `/** no graphql: why */`, ` * no graphql: why`, `//no graphql: why`;
- not allowed: `fetch('/graphql') // no graphql: why` (code first), `// No GraphQL: why` (case), `// see no graphql: why` (other words first), `// no graphql why` (no colon), `// graphql`.

Comments that do not start that way are scanned like code.

**The guard test**, `test/core/github/no-graphql.test.ts` (new): `scanTree` on the repo's `src/` gives `[]`. On a failure the message lists each hit as `src/<path>:<line>: <text>`, one per line.

**The source comments.** The three comment lines in `src/core/never/check.ts` that name `gh api graphql` and `gh issue edit` start with `no graphql:` and keep their meaning. No code in `src/` changes.

**Docs.** `docs/architecture.md`, the REST-only sentence (line 38): add that `test/core/github/no-graphql.test.ts` fails when a file under `src/` names GraphQL, `gh issue` or `gh pr`.

**What the scan does not see.** A call built from parts (`'gh' + ' pr'`, `['gh', 'pr']`, `'/graph' + 'ql'`), a word split across lines, text in another encoding, a package that uses GraphQL inside, text after a block comment that starts with `no graphql:` on the same line (`/* no graphql: x */ code`), and a line in a template string that looks like such a comment. It is a guard against mistakes, not a proof. This list goes in the module comment.

Draft decision in `decisions.md`.

## Out of scope

- Files outside `src/` (`planning/scripts/project.mjs` is Son's GraphQL tool, hard rule 2; tests and docs may name GraphQL).
- Any change to how `src/core/never/check.ts` reads commands.
- A lint rule instead of a test.

## Acceptance items

| # | Proof | Item |
| --- | --- | --- |
| 1 | test | The issue's check, clean side: `scanTree` on the repo's `src/` gives `[]`. |
| 2 | test | The issue's check, fail side: a temp folder with a nested file holding `const u = '/graphql'` gives exactly one hit with its path (`a/b/fake.ts`), line and text. The same folder without the file gives `[]`. |
| 3 | test | `scanText` flags each banned form, one hit per line, in line order, with the right line number and trimmed text: `/graphql`, `gh api graphql`, `GraphQL`, `GRAPHQL`, `graphqlUrl`, `gh issue list`, `gh pr merge 5`, `GH PR`, `gh\tpr`, `gh   issue`, and the banned text inside a string, a template, a plain `//` comment and a block comment line. A line with two banned forms gives one hit. |
| 4 | test | `scanText` does not flag: `gh prs`, `high issue`, `gh-pr`, `ghpr`, `gh api repos/x`, `graph ql`, an empty text, and the allowed lines listed in the spec. It flags the not-allowed lines listed in the spec. |
| 5 | test | `scanTree` reads every file whatever its extension (`.ts`, `.js`, `.json`, `.md`, no extension), in every subfolder, gives paths with `/` in plain sort order, handles `\r\n` line ends (no `\r` in `text`), and does not follow a symbolic link to a folder outside `root` that holds a banned file. A missing `root` throws. |
| 6 | command | With a file `src/fake-graphql.ts` holding `export const u = '/graphql'` added, `npx vitest run test/core/github/no-graphql.test.ts` fails and names `src/fake-graphql.ts:1`. With the file removed it passes. |
| 7 | command | `grep -n -i 'graphql\|gh issue\|gh pr' src/core/never/check.ts` prints only lines that start (after spaces) with `// no graphql:` or `/** no graphql:`, three lines. `git diff origin/main -- src/` changes only comment lines. |
| 8 | command | `grep -n 'test/core/github/no-graphql.test.ts' docs/architecture.md` prints the REST-only line. |
| 9 | command | The checks pass: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `cd planning && npm ci && npm run check`. |
| 10 | command | The diff touches only `test/support/no-graphql.ts` (new), `test/core/github/no-graphql.test.ts` (new), `src/core/never/check.ts`, `docs/architecture.md`, `.hydraloop/specs/HL-304/` and `.hydraloop/memory/` (not `archive/`). `package.json` and `package-lock.json` do not change. |
