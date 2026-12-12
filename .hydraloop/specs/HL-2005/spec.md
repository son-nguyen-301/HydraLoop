# HL-2005 spec

## Goal

Every issue form in `.github/ISSUE_TEMPLATE/` is valid YAML, and a test keeps it so.

## In scope

1. Quote the `description` value on line 40 of `.github/ISSUE_TEMPLATE/task.yml`. The text stays the same.
2. A new test, `test/docs/issue-templates.test.ts`, that parses every `.yml` and `.yaml` file in `.github/ISSUE_TEMPLATE/` with the `yaml` package and fails on any parse error or warning, naming the file.

## Out of scope

- No other change to the forms: same fields, labels and text.
- No full check against GitHub's issue form schema. GitHub has no public schema file to test against offline.
- No change to `.prettierignore` or `eslint.config.js` (D-021 stays).
- `epic.yml` and `story.yml` parse with no errors today, so they do not change.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | command | `node -e` with the `yaml` package's `parseDocument` on every file in `.github/ISSUE_TEMPLATE/` prints `ok` for each file and no error. |
| 2 | test | `test/docs/issue-templates.test.ts` passes. It finds at least the three forms, and for each one asserts that `parseDocument` gives no errors and no warnings, and that the result is a mapping with a string `name`, a string `description` and a non-empty `body` list. Run on the old `task.yml`, it fails and names `task.yml`. |
| 3 | command | `git show origin/main:.github/ISSUE_TEMPLATE/task.yml` and the new file parse to the same text for the line 40 `description`: `Each check names its proof type: test, command, run or live.` Shown with a `node -e` that prints the value from the new file. The diff of `task.yml` is one line. |
| 4 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` pass. |
| 5 | command | `git diff --name-only origin/main...HEAD` lists only `.github/ISSUE_TEMPLATE/task.yml`, `test/docs/issue-templates.test.ts`, files under `.hydraloop/specs/HL-2005/` and files under `.hydraloop/memory/` (not `archive/`). |
| 6 | live | Son opens "New issue" on GitHub and sees the Task form. |
