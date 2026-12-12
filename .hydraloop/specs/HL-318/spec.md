# HL-318 spec

## Goal

Save real GitHub answers as test fixtures, with personal data replaced, and test the client's mappers on them. When GitHub renames a field, a test fails, not a run.

## In scope

1. `scripts/smoke-github.ts` gets three flags: `--record`, `--issue <n>` and `--pull <n>`.
2. A pure function `scrubAnswers` that replaces logins, emails and repo names with fixed fake values.
3. Six fixture files in `test/fixtures/github/`, recorded from `son-nguyen-301/HydraLoop` (issue #67, PR #483).
4. `test/core/github/mappers.test.ts`: the client maps every fixture, and every field a mapper reads is in the fixture.
5. The `smoke:github` row in `CONTRIBUTING.md` names the new flags.

## Out of scope

- No change under `src/`. The mappers stay private; the test reaches them through `createClient` with a fake fetch.
- No fixtures for labels, milestones, `/user` or the issue and PR lists (the issue names six answers).
- User ids, node ids and avatar URLs stay as GitHub sent them. The issue asks to replace logins, emails and repo names.
- No CI job records fixtures. Recording is a hand step.

## Interface (scripts/smoke-github.ts)

- `SMOKE_USAGE` becomes `usage: npm run smoke:github -- --repo <owner/name> [--issue <n>] [--pull <n>] [--record]`. The `USAGE` constant in `test/scripts/smoke-github.test.ts` (HL-315) changes to match. One more line there changes: the bad-argument case `['an unknown option', ['--repo', REPO, '--record']]` uses `--recorder`, because `--record` is now a real flag. Nothing else in that file changes.
- New exports: `FIXTURE_DIR = 'test/fixtures/github'`; `FIXTURE_FILES`, frozen, in this order: `issue.json`, `pull.json`, `comments.json`, `check-runs.json`, `status.json`, `blocked-by.json`; `scrubAnswers`.
- `SmokeDeps` gets two optional members: `fetch?: Fetch` (the type from `src/core/github/request.ts`) and `writeFile?: (file: string, text: string) => void`. `makeClient` becomes `makeClient(repo: string, fetch?: Fetch): GitHubClient`. Without `--record`, `main` calls `makeClient(repo)` with one argument, as today. With `--record`, it calls `makeClient(repo, recorder)`, where the recorder wraps `deps.fetch` (default: the global `fetch`). The entry passes the fetch on to `createClient({ repo }, { fetch })`. `writeFile` defaults to a write relative to the working folder that first makes the folder.
- `runSmoke(client, out, pick?)` takes an optional `{ issue?: number; pull?: number }`.
  - With `pick.issue`, `getIssue`, `listComments`, `listBlockedBy` and `freshBlockers` use that number. `listIssues` still runs first; neither its failure nor an empty list skips them.
  - With `pick.pull`, `getPullRequest(pick.pull)` runs, and `getCiState` uses the `head_sha` of its answer. `listPullRequests` still runs first; neither its failure nor an empty list skips them. When `getPullRequest` fails, `getCiState` prints `skip getCiState: needs getPullRequest`.
  - With no pick, it works as today (D-092).

## Argument rules

- `--issue` and `--pull` take a value of decimal digits with no leading zero, 1 or more, at most `Number.MAX_SAFE_INTEGER`. Else exit 2 with `smoke-github: --issue must be a whole number of 1 or more` (or `--pull ...`), then the usage line, and no GitHub call. The `--repo` check runs first, then `--issue`, then `--pull`: when both are bad, the `--issue` line shows.
- `--record` takes no value. `parseArgs` still runs in strict mode, so an unknown flag or a value given to `--record` is exit 2 as today.

## The recorder

- It passes every call to the wrapped fetch and gives back the same answer. For a `GET` whose answer has status 200, it reads a clone of the answer as JSON and keeps it under the URL's path (no query). A body that is not JSON is not kept and does not fail the call. Only the first answer per path is kept (page 1).
- After the count line, `main` writes one file per name in `FIXTURE_FILES` order. The answer for each, where `<o>/<n>` is the `--repo` value and `<d>` is digits:
  - `issue.json`: path `/repos/<o>/<n>/issues/<d>`
  - `pull.json`: `/repos/<o>/<n>/pulls/<d>`
  - `comments.json`: `/repos/<o>/<n>/issues/<d>/comments`
  - `check-runs.json`: `/repos/<o>/<n>/commits/<40 hex>/check-runs`
  - `status.json`: `/repos/<o>/<n>/commits/<40 hex>/status`
  - `blocked-by.json`: `/repos/<o>/<n>/issues/<d>/dependencies/blocked_by`
  The first kept path that matches wins.
- All six answers go through one `scrubAnswers` call, in `FIXTURE_FILES` order, so a login gets the same fake value in every file. Each file is `JSON.stringify(value, null, 2)` plus a newline, written with `writeFile('test/fixtures/github/<name>', text)`, and prints `recorded test/fixtures/github/<name>`.
- A name with no answer prints `fail record <name>: no answer` and writes nothing. A write that throws prints `fail record <name>: <message on one line>`. The other files are still written.
- Exit code: 0 when no call and no record failed; else 1.

## scrubAnswers(answers, repo)

`answers` is a list of JSON values; `repo` is `owner/name`. It gives a new list of new values in the same order and never changes its input. Object keys, numbers, booleans and null stay as they are. Only string values change.

1. **Logins.** Walk every answer in list order, depth first, array items by index, object keys in own key order. Each string value of a key named `login` is a login. Logins equal when A-Z is folded are one login. The owner always becomes `fake-owner`, even when no `login` key holds it. A login that is `github` (A-Z folded) or ends in `[bot]` is not personal: it keeps its value and gets no number. The other logins become `fake-user-1`, `fake-user-2` and so on, in the order first seen. A fake value is never replaced again.
2. In every string value, in this order:
   1. `owner/name` (A-Z folded) becomes `fake-owner/fake-repo`.
   2. A string whose whole value is `name` (A-Z folded) becomes `fake-repo`.
   3. Each login becomes its fake value where it is not next to a letter, a digit or `-` on either side (A-Z folded), longest login first.
   4. Each email (`[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+`) becomes `user@example.com`, except `git@github.com`, which stays.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/github/mappers.test.ts` maps every fixture with no missing field. For each of the six files: `createClient` with a fake fetch that answers 200 with the fixture maps it with no error (`getIssue`, `getPullRequest`, `listComments`, `getCiState` with `check-runs.json` and `status.json`, `listBlockedBy`); each mapped field equals the fixture's value; and each REST field the mapper reads is an own key of the fixture (null allowed where GitHub sends null). Fields: issue and each blocker: `id`, `number`, `title`, `body`, `state`, `user.login`, `labels` (and each label's `name`), `milestone` (and its `number` when not null), `issue_dependencies_summary.total_blocked_by`; PR: `number`, `title`, `state`, `draft`, `merged_at`, `head.ref`, `head.sha`, `base.ref`, `labels`, `mergeable`, `mergeable_state`; each comment: `id`, `user.login`, `body`, `created_at`, `updated_at`; check runs: `total_count`, `check_runs`, and each run's `name`, `status`, `conclusion`; status: `total_count`, `statuses`, and each status's `context`, `state`. The comment, blocker and check run lists are not empty. |
| 2 | test | `--record` with a fake fetch writes the six files through `writeFile` with the exact paths, the scrubbed JSON and the `recorded` lines, in `FIXTURE_FILES` order, after the count line; exit 0. A missing answer gives `fail record <name>: no answer` and exit 1; a `writeFile` that throws gives the fail line, the others are still written, exit 1. Without `--record`, `makeClient` gets one argument and `writeFile` is never called. Only `GET` answers with status 200 are kept; the first page wins. |
| 3 | test | `scrubAnswers` follows the rules above: owner and other logins with their fake values in first-seen order across answers, A-Z folded; the owner replaced when no `login` key holds it; `github` and `[bot]` logins kept, so `https://api.github.com/...` and `git@github.com` stay; the `owner/name` pair and a whole-value repo name in any case; a login not replaced inside a longer word; emails replaced, `git@github.com` kept; keys and non-strings unchanged; the input not changed. |
| 4 | test | `--issue` and `--pull` pick the issue and PR as the interface says, with the skip line when `getPullRequest` fails; bad values (`0`, `-1`, `01`, `1.5`, `abc`, empty, too big) give exit 2 with the fixed line and the usage line, and no client is made. |
| 5 | run | `NODE_USE_ENV_PROXY=1 npm run smoke:github -- --repo son-nguyen-301/HydraLoop --issue 67 --pull 483 --record` prints 12 `ok` lines, `12 ok, 0 failed, 0 skipped` and six `recorded` lines, exit 0. The six files are committed as written. |
| 6 | command | `grep -rniE 'son-nguyen-301|son-nguyen-301/hydraloop' test/fixtures/github` prints nothing, and `grep -rnoE '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+' test/fixtures/github | grep -v -e 'user@example.com' -e 'git@github.com'` prints nothing. |
| 7 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` pass. `git diff origin/main -- test/scripts/smoke-github.test.ts` changes only the `USAGE` line and the `--record` unknown-option case. |
| 8 | command | `git diff --name-only origin/main...HEAD` lists only `scripts/smoke-github.ts`, `CONTRIBUTING.md`, files under `test/scripts/`, `test/core/github/mappers.test.ts`, `test/fixtures/github/`, `.hydraloop/specs/HL-318/` and `.hydraloop/memory/` (not `archive/`). |
