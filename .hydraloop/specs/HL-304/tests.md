# Tests: HL-304 Add a test that bans GraphQL

Which test proves which acceptance item of `spec.md`. One new file, `test/core/github/no-graphql.test.ts`, 47 tests, for items 1 to 5. Items 6 to 10 are command proofs. The file imports `scanText`, `scanTree` and the type `GraphqlHit` from `test/support/no-graphql.ts`, so it fails until the build adds that module.

How the file works:

- `SRC` is `src/`, found from the test file's own path (`new URL('../../../src/', import.meta.url)`), so the working folder does not matter.
- `tempDir()` makes a folder with `mkdtempSync(join(tmpdir(), 'hl-304-'))`. `afterEach` removes every folder it made. No test writes under `src/`. No network.
- `put(root, path, text)` writes a file at a `/` path under `root` and makes its folders.
- `listHits(hits)` gives one line per hit, `src/<path>:<line>: <text>`. Item 1 puts it in the assertion message.
- `oneHit(text)` is `[{ path: 'x.ts', line: 1, text }]`.

## Tests

| Item | Test (describe: it) | Input | Expected |
| --- | --- | --- | --- |
| 1 | item 1: the real src/ folder: has no line that names GraphQL, gh issue or gh pr | `scanTree(SRC)` | `[]`. On a failure the message is `Banned lines in src/:` then one `src/<path>:<line>: <text>` per hit. |
| 2 | item 2: a fake banned file: gives one hit with its path, line and text, and none once it is gone | temp folder with `clean.ts` and `a/b/fake.ts` = `// a fake file` / `const u = '/graphql'`; then `fake.ts` removed (folders kept) | `[{ path: 'a/b/fake.ts', line: 2, text: "const u = '/graphql'" }]`, then `[]` |
| 3 | item 3: scanText flags each banned form: flags `<line>` (10 tests) | ``fetch('/graphql')``, `gh api graphql`, `GraphQL`, `GRAPHQL`, `graphqlUrl`, `gh issue list`, `gh pr merge 5`, `GH PR`, `gh<tab>pr`, `gh   issue` | one hit, path `x.ts`, line 1, text the line |
| 3 | item 3: flags the banned text inside `<where>` (5 tests) | a string `const cmd = 'gh pr merge 5'`; a template ``const url = `${base}/graphql` ``; a `//` comment `// this calls gh issue list`; a block comment line ` * Sends a GraphQL query.`; `/* gh api graphql */` | one hit, line 1, text trimmed (`* Sends a GraphQL query.`) |
| 3 | item 3: gives one hit for a line with two banned forms | `gh api graphql && gh pr merge 5` | one hit |
| 3 | item 3: gives the hits in line order, with line numbers from 1 and trimmed text | 7 lines at path `core/x.ts`: clean, `  const u = '/graphql'  `, empty, `<tab>gh issue list<tab>`, clean, `    // GraphQL here`, `gh pr merge 5` | hits at lines 2, 4, 6, 7, in that order, path `core/x.ts`, text trimmed |
| 3 | item 3: drops a trailing \r from the text | `ok\r\ngh pr list\r\n` | `[{ path: 'x.ts', line: 2, text: 'gh pr list' }]` |
| 4 | item 4: scanText does not flag: does not flag `<line>` (6 tests) | `gh prs`, `high issue`, `gh-pr`, `ghpr`, `gh api repos/x`, `graph ql` | `[]` |
| 4 | item 4: gives [] for an empty text | `''` | `[]` |
| 4 | item 4: does not flag the allowed line `<line>` (8 tests) | `// no graphql: why`, `  /* no graphql: why */`, `/** no graphql: why */`, ` * no graphql: why`, `//no graphql: why`, `//   no graphql: why`, `<tab>//<tab>no graphql: why`, `// no graphql: gh issue edit takes a value` | `[]` |
| 4 | item 4: flags the not-allowed line `<line>` (6 tests) | `fetch('/graphql') // no graphql: why`, `// No GraphQL: why`, `// see no graphql: why`, `// no graphql why`, `// graphql`, `# no graphql: why` | one hit, line 1, text the line |
| 4 | item 4: allows only the comment line, not the banned lines around it | `// no graphql: the next line is code` / `const u = '/graphql'` | one hit at line 2 |
| 5 | item 5: scanTree: reads every file whatever its extension, in every subfolder, in plain sort order | `sub/deeper/e.ts`, `noext`, `d.md`, `c.json`, `b.js`, `a/b.ts`, `a-b.ts`, `Z.ts` (each one banned line), `clean.ts` | 8 hits in the order `Z.ts`, `a-b.ts`, `a/b.ts`, `b.js`, `c.json`, `d.md`, `noext`, `sub/deeper/e.ts` |
| 5 | item 5: handles \r\n line ends, with no \r in the text | `win.ts` = `const a = 1\r\nconst u = '/graphql'\r\n// no graphql: why\r\n` | `[{ path: 'win.ts', line: 2, text: "const u = '/graphql'" }]` |
| 5 | item 5: does not follow a symbolic link to a folder or a file outside root | root with `clean.ts`, `linked-dir` (link to an outside folder holding a banned `fake.ts`) and `linked-file.ts` (link to that file) | `[]` |
| 5 | item 5: gives [] for an empty folder | empty temp folder | `[]` |
| 5 | item 5: throws the node:fs error when root is missing | a path in a temp folder that does not exist | throws, `code` is `ENOENT` |

The `a-b.ts` and `a/b.ts` pair checks the plain string sort: `-` sorts before `/`, so a walk that sorts each folder on its own gives the wrong order. `Z.ts` checks that upper case sorts first.

## Failing before the build

On the branch with no `test/support/no-graphql.ts`:

- `npx vitest run test/core/github/no-graphql.test.ts`: exit 1, `Test Files 1 failed (1)`, `Tests no tests`, `Error: Cannot find module '../../support/no-graphql.js' imported from .../test/core/github/no-graphql.test.ts`.
- `npx eslint test/core/github/no-graphql.test.ts`: 25 errors, all `no-unsafe-*` from the type that cannot be resolved.
- `npm run typecheck`: 2 errors, both `TS2307: Cannot find module '../../support/no-graphql.js'` (lines 12 and 13).
- `npx prettier --check test/core/github/no-graphql.test.ts`: clean.

A throwaway build of the plan's scanner, in a copy outside the worktree and never committed, gave:

- with the three comments in `src/core/never/check.ts` unchanged: 46 pass, item 1 fails and lists `src/core/never/check.ts:20`, `:639` and `:645`;
- with `no graphql:` added to those three lines: 47 pass, and lint and typecheck are clean;
- with `src/fake-graphql.ts` holding `export const u = '/graphql'`: item 1 fails and names `src/fake-graphql.ts:1: export const u = '/graphql'` (item 6).

Broken builds, each caught by at least one test: case-sensitive `graphql`; case-sensitive `gh pr`; no allowed-line rule; allowed line anywhere on the line; allowed line in any case; no colon needed; one space at most after the comment mark; `#` taken as a comment mark; no plain-file check; following symbolic links; no `\r` drop; no sort; `\` in paths; lines from 0; no trim; no `\b` at either end of the `gh` rule; spaces only between `gh` and `pr`; a missing root that gives `[]`.

## Notes for the builder

- Spec "A banned line", rule 1, and the "allowed line" rule: an allowed line may hold any banned text after `no graphql:`, including `gh issue edit`. The tests check that. A line is allowed or not as a whole, so a banned line right after an allowed comment is still a hit.
- Spec "An allowed line": `///` (three slashes) is not in the list. With the plan's regex `/// no graphql: why` is not allowed, because the third `/` is not a space. No test checks it. Do not write such a comment in `check.ts`.
- Spec "`text` is the line with spaces and tabs at both ends trimmed": this is not `String.prototype.trim`, which also drops ` `, `\f` and other spaces. The tests use only spaces and tabs, so both pass. Follow the spec and trim spaces and tabs only.
- Spec item 2 says "line". The test puts the banned line on line 2 so a build that counts from 0 fails.
- Spec item 5 names only a link to a folder. The spec's "It follows no symbolic link" covers files too, so the test also adds a link to a file outside root and expects no hit.
- Spec "A missing `root` throws (the error from `node:fs`)": the test checks `code === 'ENOENT'`. Do not wrap the error.
- Item 1's message: vitest adds `: expected [...] to deeply equal []` after the last hit line. The hit lines come first, one per line.

## Approved test files

| File | git hash-object |
| --- | --- |
| `test/core/github/no-graphql.test.ts` | `79d94311a641c4a02e98fa24a293e9211e46fdc0` |
