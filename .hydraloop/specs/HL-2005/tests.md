# HL-2005 tests

One acceptance item has a test. The rest are command or live proofs the builder runs.

## Map

| # | Proof | How it is proved |
| --- | --- | --- |
| 1 | command | Builder runs `node -e` with `parseDocument` from `yaml` on every file in `.github/ISSUE_TEMPLATE/`. Expected: `ok` for each of `epic.yml`, `story.yml`, `task.yml`, no error. |
| 2 | test | `test/docs/issue-templates.test.ts`, see below. |
| 3 | command | Builder prints the line 40 `description` value from the new `task.yml` with `node -e`. Expected: `Each check names its proof type: test, command, run or live.` `git diff origin/main -- .github/ISSUE_TEMPLATE/task.yml` shows one changed line. |
| 4 | command | Builder runs `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check`. Expected: all exit 0. |
| 5 | command | Builder runs `git diff --name-only origin/main...HEAD`. Expected: only `.github/ISSUE_TEMPLATE/task.yml`, `test/docs/issue-templates.test.ts`, files under `.hydraloop/specs/HL-2005/` and files under `.hydraloop/memory/` (not `archive/`). |
| 6 | live | Son opens "New issue" on GitHub and sees the Task form. |

## Item 2: `test/docs/issue-templates.test.ts`

Input: the files in `.github/ISSUE_TEMPLATE/` whose names end in `.yml` or `.yaml`, read from the repo. No network.

| Test | Checks | Expected |
| --- | --- | --- |
| `issue templates > holds at least the epic, story and task forms` | the file list | holds `epic.yml`, `story.yml` and `task.yml` |
| `issue templates > <file> is valid YAML with a name, a description and a body` (one per file) | `parseDocument` on the file text | `errors` is empty, `warnings` is empty |
| same | `doc.toJS()` | a mapping, `name` is a string, `description` is a string, `body` is a list with at least one item |

Each failure message starts with the file name, for example `task.yml: YAML errors`.

## Fails first

Run on the code as it is now (commit `dc8d00a`, `task.yml` not yet fixed):

~~~
npx vitest run test/docs/issue-templates.test.ts
~~~

Result: 1 failed, 3 passed (4 tests).

- Passed: `holds at least the epic, story and task forms`, `epic.yml is valid YAML ...`, `story.yml is valid YAML ...`.
- Failed: `task.yml is valid YAML with a name, a description and a body`.

Failure:

~~~
AssertionError: task.yml: YAML errors: expected [ Array(1) ] to deeply equal []
+   "Nested mappings are not allowed in compact mappings at line 40, column 20:

      description: Each check names its proof type: test, command, run or live.
                   ^
"
~~~

A check outside the test: the same `task.yml` text with line 40 quoted as the plan says parses with 0 errors, 0 warnings, a string `name`, a string `description` and 7 `body` items. So the fix in the plan makes the test pass.

## Approved test files

| File | git hash-object |
| --- | --- |
| `test/docs/issue-templates.test.ts` | `ad26a66b6309e32d919ee16c16e049dada8602ed` |
