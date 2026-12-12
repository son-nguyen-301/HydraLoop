# HL-2005 investigation

## What exists today

- `.github/ISSUE_TEMPLATE/` holds three issue forms: `epic.yml`, `story.yml` and `task.yml`. There is no `config.yml`.
- `task.yml` line 40 is `      description: Each check names its proof type: test, command, run or live.` The value is not quoted and holds `: `, so YAML reads it as a nested mapping. The `yaml` package (2.9, a dev dependency) gives: `Nested mappings are not allowed in compact mappings at line 40, column 20`. Checked in this run with `parseDocument` on all three files: `epic.yml` and `story.yml` parse with no errors; only `task.yml` fails.
- No other value in the three files holds `: ` or starts with a YAML indicator without quotes.
- D-021: Prettier and ESLint skip `.github/`. No test reads the issue forms. So nothing in `npm run lint`, `npm test` or CI catches a broken form today.
- `test/docs/agent-files.test.ts` (D-035) is the pattern for a test that reads repo files with no network.

## What the issue asks

Quote the value on line 40, check `epic.yml` and `story.yml` for the same fault, and prove every file in `.github/ISSUE_TEMPLATE/` parses with the `yaml` package. Item 2 (the form shows in "New issue") is a live check for Son.

## Depth

small. The `size:small` label sets it. One area, no new command, module or file format, no decision change.

The fix touches `.github/`, a guard path, so review gets a second, security-only reviewer. `.github/ISSUE_TEMPLATE/` is not an owner path, so the run may merge.

## Open questions

None. A regression test in `test/docs/` makes the command proof run in `npm test` and CI, since no tool checks `.github/` (D-021). It is small and in scope: the issue's suggested fix notes nothing else catches this.
