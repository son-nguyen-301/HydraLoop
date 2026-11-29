# Tests: HL-110

One test file proves item 6: `test/docs/agent-files.test.ts`. It also covers part of items 4 and 5. Items 1, 2, 3, 4, 5, 7, 8 and 9 are command proofs the builder scripts in `proofs.sh`. Item 10 is live: Son checks it.

Run it:

~~~
npx --no --offline vitest run test/docs/agent-files.test.ts
~~~

It also runs in `npm test` and CI, since Vitest picks up every `test/**/*.test.ts` file.

## How the test reads a section

- The repo root comes from `import.meta.url` (`../../` from the test file). The test reads only `CLAUDE.md` and `AGENTS.md` there. No network, no git, no other service.
- A section starts at the first line that is exactly its heading: `## Hard rules` or `## Who may merge`. The match is on the whole line, case-sensitive. So `## Hard rules for X`, `### Hard rules`, `## Hard Rules`, ` ## Hard rules` and `## Hard rules ` (trailing space) do not count.
- It ends before the next line that starts with `## `, or at the end of the file. A `### ` line inside stays in the section.
- Lines split on `\n` only. Blank lines and trailing spaces are part of the section. The compare is exact, byte for byte.
- The reader (`readSection`) is in the test file and is tested on inline strings.

A note for the builder: whatever follows the last copied section in `AGENTS.md` is part of that section until a `## ` line. So a pointer paragraph after "Who may merge" needs its own `## ` heading, or the section differs from `CLAUDE.md`. The blank line before the next heading must match too: `CLAUDE.md` has one blank line after the "Who may merge" text, then `## Build and test`.

## Items

| Item | Test | Inputs | Expected |
| --- | --- | --- | --- |
| 6 | `the section reader > reads a section in the middle, up to the next ## line` | An inline doc with `## Hard rules`, a `### ` line, then `## Who may merge`. | The section runs from `## Hard rules` up to, not including, `## Who may merge`, with the `### ` line and the blank line before the next heading. |
| 6 | `the section reader > reads a section at the end of the file, to the end` | The same doc. | The last section runs to the end of the file, its trailing newline included. |
| 6 | `the section reader > reads a last section with no newline at the end` | A doc whose last line has no newline. | The section ends at the last character. |
| 6 | `the section reader > gives null for a missing section` | A doc with only `## Build and test`, and an empty string. | `null`. |
| 6 | `the section reader > makes the sections differ when one line changes` | The doc with `2. Rule two.` changed to `2. Rule 2.`. | The "Hard rules" sections differ. The "Who may merge" sections stay the same. |
| 6 | `the section reader > makes the sections differ when a line is added at the end of a section` | The doc with a line added after `Son merges.`. | The "Who may merge" sections differ. |
| 6 | `the section reader > does not match <look-alike>` (8 cases) | A doc whose only heading is `## Hard rules for X`, `### Hard rules`, `# Hard rules`, `## Hard Rules`, `## hard rules`, ` ## Hard rules`, `## Hard rules ` or `See ## Hard rules below.`. | No section, and no heading line found. |
| 6 | `the section reader > skips a look-alike heading and reads the real one` | `## Hard rules for X` before `## Hard rules`. | The section starts at the real heading. |
| 6 | `the section reader > ends a section at a look-alike ## heading too` | `## Hard rules for X` after `## Hard rules`. | The section ends there, as the rule says: any line that starts with `## `. |
| 6 | `the section reader > tells a section with a body from an empty one` | A section with a rule, one with blank lines only, one with only the heading. | `true`, `false`, `false`. |
| 6 | `AGENTS.md copies CLAUDE.md > CLAUDE.md exists` | `CLAUDE.md`. | It exists. |
| 6 | `AGENTS.md copies CLAUDE.md > AGENTS.md exists` | `AGENTS.md`. | It exists. |
| 6 | `section ## Hard rules > is in CLAUDE.md once and is not empty`, and the same for `## Who may merge` | `CLAUDE.md`. | Exactly one line is the heading, and the section has a non-blank line after it. So an empty-vs-empty match cannot pass. |
| 4, 6 | `section ## Hard rules > is in AGENTS.md once`, and the same for `## Who may merge` | `AGENTS.md`. | Exactly one line is the heading. A second copy cannot hide a stale one. |
| 4, 6 | `section ## Hard rules > is the same in AGENTS.md as in CLAUDE.md, word for word`, and the same for `## Who may merge` | Both files. | Both sections exist and are equal, byte for byte. A changed, added or missing line fails. A missing section fails. |
| 5, 6 | `AGENTS.md copies CLAUDE.md > names \`CLAUDE.md\` as the source on a line before the first copied section` | `AGENTS.md`. | At least one copied heading is in the file. A line above the first one holds `` `CLAUDE.md` `` in backticks and the word `source`, as the plan's line does: "`CLAUDE.md` is the source. ...". |

Item 4 is still a command proof in `proofs.sh` (the diff of the two sections, by `awk` or the like). The test covers the same check, so `npm test` and CI catch drift after this task. Item 5's emoji check is not in the test: `proofs.sh` does it.

## The other items

| Item | Proof | Who |
| --- | --- | --- |
| 1, 2, 3, 4, 5, 7, 8, 9 | command | The builder scripts them in `proofs.sh`. Items 1, 2 and 7 run after Land. |
| 10 | live | Son compares rows D-023 to D-034 with the design doc's "Decisions from the owner" section. |

## Fail first

Run on commit 85255bb plus this test, before `AGENTS.md` exists, with `npx --no --offline vitest run test/docs/agent-files.test.ts`. It fails, as it must. The 20 reader and `CLAUDE.md` checks pass. The 6 checks that read `AGENTS.md` fail:

~~~
 FAIL  test/docs/agent-files.test.ts > AGENTS.md copies CLAUDE.md > AGENTS.md exists
 FAIL  test/docs/agent-files.test.ts > AGENTS.md copies CLAUDE.md > section ## Hard rules > is in AGENTS.md once
 FAIL  test/docs/agent-files.test.ts > AGENTS.md copies CLAUDE.md > section ## Hard rules > is the same in AGENTS.md as in CLAUDE.md, word for word
 FAIL  test/docs/agent-files.test.ts > AGENTS.md copies CLAUDE.md > section ## Who may merge > is in AGENTS.md once
 FAIL  test/docs/agent-files.test.ts > AGENTS.md copies CLAUDE.md > section ## Who may merge > is the same in AGENTS.md as in CLAUDE.md, word for word
 FAIL  test/docs/agent-files.test.ts > AGENTS.md copies CLAUDE.md > names `CLAUDE.md` as the source on a line before the first copied section

 Test Files  1 failed (1)
      Tests  6 failed | 20 passed (26)
~~~

The first one says `AGENTS.md is missing: expected null not to be null`.

## Can pass, can fail

A check in a scratch folder outside the worktree, with a copy of `CLAUDE.md`, the test file and a hand-made `AGENTS.md`. The good `AGENTS.md` is an intro, the line "`CLAUDE.md` is the source. ...", the two sections copied with `awk`, then `## More` with a pointer.

| `AGENTS.md` | Result |
| --- | --- |
| good | 26 passed |
| `Son merges.` changed to `Anyone merges.` | 1 failed (Who may merge, word for word) |
| "Who may merge" removed | 2 failed |
| the source line removed | 1 failed |
| the `## More` heading dropped, so its pointer runs into "Who may merge" | 1 failed |
| `## Hard rules` written as `## Hard Rules` | 2 failed |

`npm run lint` and `npm run typecheck` pass with the test file in.

## Approved test files

Small depth: the code reviewer checks the test spec in review (LOOP.md section 8).

| File | git hash-object |
| --- | --- |
| `test/docs/agent-files.test.ts` | `e27eefee0a13781775514f9fbe2420d03a4cdd81` |
