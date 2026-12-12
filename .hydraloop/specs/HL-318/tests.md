# HL-318 tests

Acceptance tests for the spec in `spec.md`. Items 1 to 4 are test proofs. Items 5 to 8 are run and command proofs; the builder gives them.

Files:

- `test/core/github/mappers.test.ts`: item 1 (6 tests).
- `test/scripts/smoke-github-record.test.ts`: items 2, 3 and 4 (88 tests).
- `test/scripts/smoke-github.test.ts`: the `USAGE` constant only (49 tests, from HL-315).

No test calls GitHub, the network or a real gh, and no test writes to disk. getToken is wrapped in a spy in both new files. The record tests stub the global fetch with a spy that rejects and check it is never called.

## Item 1: the client maps every fixture

Each test reads its fixture from `test/fixtures/github/` with `readFileSync`. A missing file throws, so the test fails; nothing is skipped. Every expected value is read from the fixture, so no real value is pinned. The client is `createClient({ repo: 'fake-owner/fake-repo' })` with a fake fetch that answers 200 with the fixture for one exact path and rejects any other request, a fake sleep, a fixed now and a made-up token.

| Test | Input | Expected |
| --- | --- | --- |
| issue.json | `getIssue(<fixture number>)` | Resolves. Own keys `id`, `number`, `title`, `body` (null allowed), `state`, `user.login`, `labels` with each `name`, `milestone` (null allowed) with `number` when not null, `issue_dependencies_summary.total_blocked_by`. The Issue equals the one built from those keys. |
| pull.json | `getPullRequest(<fixture number>)` | Resolves. Own keys `number`, `title`, `state`, `draft`, `merged_at` (null allowed), `head.ref`, `head.sha`, `base.ref`, `labels` with each `name`, `mergeable` (null allowed), `mergeable_state`. The PullRequest equals the one built from them; `merged` is `merged_at !== null`. |
| comments.json | `listComments(<issue.json number>)` | The list is not empty. Each item has own `id`, `user.login`, `body` (null allowed), `created_at`, `updated_at`. The list equals the mapped items sorted by `created_at`, ties in fixture order. |
| blocked-by.json | `listBlockedBy(<issue.json number>)` | The list is not empty. Each blocker passes the issue key checks above. The list equals the mapped blockers in order. |
| check-runs.json and status.json | `getCiState(<pull.json head.sha>)` | The sha is 40 hex digits. check-runs: own `total_count` (a whole number) and `check_runs` (not empty), each run with own `name`, `status`, `conclusion` (null allowed). status: own `total_count` and `statuses`, each with own `context` and `state` (an empty list is allowed). The CheckState equals `ciStateOf(runs, statuses)` from the fixture. |
| check-runs.json names | The same runs, each set to `completed` and `failure` | The state is `failure` and `failed` lists each run name once, so each name goes through the mapper. |

## Item 2: --record

The record tests run `main` with the real client and a fake fetch (`deps.fetch`) that serves a small REST scene for `test-owner/test-repo`. `makeClient(repo, fetch)` builds the client with the fetch it gets. `writeFile` is a fake that logs `[file, text]` and can throw for one file. In the scene, alice is the first login seen (issue.json) and bob the second (comments.json); the issue body mentions `@bob` and a comment holds an email and `git@github.com`. The comments list has two pages; the blocked-by list is read twice with two different answers.

| Test | Input | Expected |
| --- | --- | --- |
| FIXTURE_DIR | | `'test/fixtures/github'` |
| FIXTURE_FILES | | The six names in spec order, frozen. |
| SMOKE_USAGE | | The new usage line. |
| six files | `--repo test-owner/test-repo --record` | Exit 0, no stderr. Out: 12 ok lines, `12 ok, 0 failed, 0 skipped`, then the six `recorded test/fixtures/github/<name>` lines in order. Writes: the six paths in order, each `JSON.stringify(scrubbed, null, 2)` plus a newline, scrubbed as one call: alice is `fake-user-1` and bob `fake-user-2` in every file. |
| order | the same | Every write is after the count line, in order, and each `recorded` line is after its write. |
| no real data | the same | No file holds `test-owner`, `test-repo`, `alice`, `bob` or the email (any case). `user@example.com` and `git@github.com` are there. |
| makeClient args | the same | One call with two arguments: the repo and a function. All 14 requests reach `deps.fetch`; the global fetch is never called. |
| first page, first answer | the same | comments.json holds only page 1 (id 501). blocked-by.json holds the first answer (`task 3`), not the second. |
| 200 only | getIssue first answers 500, then 200 | Exit 0; issue.json is the 200 body. |
| GET only | Before getIssue, a PATCH of the same path through the recorder answers 200 | issue.json is the GET body, not the PATCH body. |
| not JSON | Before getIssue, a GET of the same path through the recorder answers 200 `not json` | The caller reads `not json` from the answer; the call does not fail; issue.json is the later JSON body; exit 0. |
| same answer | A GET through the recorder | The recorder gives back the very Response the wrapped fetch gave. |
| first match wins | Before getIssue, a GET of `/issues/99` | issue.json is issue 99, scrubbed. |
| missing answer | listComments resolves `[]` without a request | Exit 1. `fail record comments.json: no answer` in place of its recorded line; the other five are written and recorded. |
| write throws | writeFile throws `disk\nfull` for pull.json | Exit 1. `fail record pull.json: disk full`; all six writes were tried; the other five are recorded. |
| failed call | listMilestones answers 404 | Exit 1, and all six files are still written. |
| no --record | `--repo test-owner/test-repo` | Exit 0. makeClient gets exactly `[repo]`. writeFile is never called. Out is the 13 lines. |
| --record value | `--record=yes`; `--record yes` | Exit 2, the usage line, no client, no write. |

## Item 3: scrubAnswers

| Test | Input | Expected |
| --- | --- | --- |
| first-seen order | logins alice, test-owner, bob, carol across three answers | `fake-user-1`, `fake-owner`, `fake-user-2`, `fake-user-3` |
| walk order | `{ a: { b: [one, two] }, login: three, c: four }` | one, two, three, four get 1 to 4 |
| A-Z fold | `Alice`, `ALICE`, `Test-Owner`, `bob` | one login for Alice; the owner in any case; bob is `fake-user-2` |
| one mapping | logins and mentions across answers | the same fake value in every answer |
| login key only | `author`, `Login`, a number, null and `logins: [..]` | nothing changes |
| owner/name pair | in URLs and as a value, any case | `fake-owner/fake-repo` |
| pair before logins | owner login `test-owner` and `x/test-owner/test-repo/y` | `x/fake-owner/fake-repo/y` |
| whole-value name | `test-repo`, `TEST-Repo`, in a list; `the test-repo repo` | `fake-repo` for whole values; the text stays |
| dot in the name | repo `o/my.repo` | `o/my.repo` and `my.repo` change; `o/myxrepo` and `myxrepo` stay |
| boundaries | login bob in `@bob`, `BOB.`, `(Bob)`, `_bob_`, `bob/x`, `bob bob` | replaced |
| boundaries | `bobby`, `abob`, `bob2`, `2bob`, `bob-x`, `x-bob` | unchanged |
| longest first | logins `x.y` and `x.y.z`; `see x.y.z and x.y` | `see fake-user-2 and fake-user-1` |
| login as text | login `a.b`; `a.b axb a+b` | `fake-user-1 axb a+b` |
| emails | plain, plus-tagged, in angle brackets, `noreply@github.com` | `user@example.com`; `git@github.com:x/y.git` and `a@b` stay |
| email with a login | login alice; `mail alice@corp.example` | `mail user@example.com` |
| keys and non-strings | keys that look like a repo, login or email; numbers, booleans, null | unchanged, keys in the same order |
| top-level strings | `['test-repo', 'test-owner/test-repo', 'a@b.io', 3]` | `['fake-repo', 'fake-owner/fake-repo', 'user@example.com', 3]` |
| no change to input | a deep-frozen input | no throw; input equals its copy; the list and nested objects are new |
| empty | `[]` | `[]` |

## Item 4: --issue and --pull

A FakeGitHub scene: issues #1 and #2 open (#2 first in the list), #3 closed with 2 comments and blocked by #1. PR #4 merged with failing CI on SHA4; PR #5 open with passing CI on SHA5 (first in the list).

| Test | Input | Expected |
| --- | --- | --- |
| no pick | `runSmoke(client, out)` | As today: #2 and #5. |
| empty pick | `runSmoke(client, out, {})` | As today. |
| pick.issue | `{ issue: 3 }` | listIssues runs once; getIssue, listComments, listBlockedBy and freshBlockers each get `3`: `#3`, `2 comments`, `1 blockers`, `1 open blockers`. |
| pick.issue, list fails | listIssues rejects `down` | `fail listIssues: down`, then the four #3 lines; 11 ok, 1 failed, 0 skipped. |
| pick.issue, empty list | listIssues gives `[]` | `0 open issues`, then the four #3 lines. |
| pick.pull | `{ pull: 4 }` | listPullRequests runs once; getPullRequest gets `4`; getCiState gets SHA4: `failure for 4444444`. |
| pick.pull, list fails | listPullRequests rejects | the two #4 lines still run. |
| pick.pull, empty list | listPullRequests gives `[]` | the two #4 lines still run. |
| pick.pull, get fails | getPullRequest rejects `gone` | `fail getPullRequest: gone`, `skip getCiState: needs getPullRequest`; getCiState not called; 10 ok, 1 failed, 1 skipped. |
| one pick only | `{ issue: 3 }`; `{ pull: 4 }` | the other side comes from the list as today. |
| main | `--issue 3 --pull=4` | Exit 0, makeClient gets `[repo]`, the #3 and #4 lines. |
| main, get fails | `--pull 4`, getPullRequest rejects | Exit 1, the skip line. |
| largest | `--issue 9007199254740991` | Not exit 2; a client is made. |
| bad values | `--issue=<v>` and `--pull=<v>` for `0`, `-1`, `01`, `00`, `1.5`, `1.0`, `abc`, empty, ` 1`, `1 `, `+1`, `1e3`, `0x10`, fullwidth 1, `9007199254740992`, `99999999999999999999` | Exit 2; stderr exactly `smoke-github: --<flag> must be a whole number of 1 or more` and the usage line; no client; no out. |
| two arguments | `--issue 0`; `--pull 0` | the same lines |
| with --record | `--record --issue=abc` | Exit 2, no client, no fetch, no write. |
| --repo first | `--issue 0` with no `--repo` | `smoke-github: --repo is required` |
| --repo first | blank `--repo` and `--pull x` | `smoke-github: --repo must not be blank` |
| unknown flag | `--issue 3 --x` | Exit 2, the usage line, no client. |

## Result on the code as it is now

`node_modules/.bin/vitest run test/core/github/mappers.test.ts test/scripts/`:

```
Test Files  3 failed | 1 passed (4)
     Tests  99 failed | 47 passed (146)
```

- `mappers.test.ts`: 6 of 6 fail. Each fixture read throws ENOENT: `test/fixtures/github/` does not exist yet.
- `smoke-github-record.test.ts`: 82 of 88 fail.
  - `scrubAnswers is not a function` (18), `FIXTURE_FILES is not iterable`, `FIXTURE_DIR` is undefined.
  - `--record`, `--issue` and `--pull` are unknown to `parseArgs`, so main exits 2 where the tests want 0 or 1, and the bad-value tests get the parseArgs message, not the fixed line.
  - `runSmoke` ignores the pick, so the pick tests see #2 and #5.
  - The usage line is the old one.
  - The 6 that pass check what must not change: no pick, an empty pick, one pick only (the other side), no `--record` (one makeClient argument, no write), and `--record` with a bad `--issue` or `--pull` (exit 2, no client).
- `smoke-github.test.ts`: 11 of 49 fail, all on the new `USAGE` constant (the usage test and the 10 bad-argument cases).
- `smoke-github-throws.test.ts`: 3 of 3 pass.

`npm run typecheck` gives 5 errors, all expected: `FIXTURE_DIR`, `FIXTURE_FILES` and `scrubAnswers` not exported, `fetch` not in `SmokeDeps`, and `runSmoke` takes 2 arguments, not 3. `npm run lint` gives 34 errors, all `no-unsafe-call` or `no-unsafe-assignment` on `scrubAnswers` and `FIXTURE_FILES`, which have no type yet.

## Notes for the builder

1. **The HL-315 test has a second line that breaks.** `test/scripts/smoke-github.test.ts` item 4 has the case `['an unknown option', ['--repo', REPO, '--record']]`, which wants exit 2. Once `--record` is a known flag, that run makes a client, records nothing through the FakeGitHub and exits 1. So the spec's "only the `USAGE` line changes" (and item 7's diff check) cannot hold. The tester changed only `USAGE`, as told. Someone must decide: change that case to another unknown flag (for example `--recorder`) and widen item 7, or keep it and change the spec. It fails on the new code, not now.
2. **The `USAGE` change is two lines.** Prettier wraps the new constant (`const USAGE =` then the string on the next line). It is still only the constant.
3. **A login named `github` mangles URLs.** The real check-runs answer holds `app.owner.login: "github"`. Rule 2.3 then replaces `github` in `https://api.github.com/...` and `https://github.com/...` (a `.` or `/` is next to it, not a letter, digit or `-`), and in `git@github.com` before rule 2.4 can keep it. The real fixtures will show `api.fake-user-<k>.com` and so on. The mapper test does not read URLs, so it still passes, and item 6 still passes. The spec does not say to skip such logins; the tests do not pin this case either way. Worth a line in the PR, or a spec change (for example, keep `github` and `[bot]` logins).
4. **A fake value can be hit again.** Logins are replaced one after another. If a real login equals an earlier fake value (`fake-user-1`), a later step could replace the fake. Not tested; unlikely in the real repo.
5. **An owner never seen as a login is not replaced alone.** Rule 2.3 covers only logins found under a `login` key. `https://github.com/<owner>` with no repo after it stays, unless the owner shows up as a login somewhere. For the real repo the owner is the PR author, so it is seen. Item 6's grep is the guard.
6. **Two bad flags at once.** The spec does not say which fixed line wins when both `--issue` and `--pull` are bad. No test pins it.
7. **`--issue -1` as two arguments** is a parseArgs error ("argument is ambiguous"), not the fixed line. The tests send bad values as `--issue=<v>`, and only `0` as two arguments.
8. **Record order.** The tests want each file written before its `recorded` line (a write that throws prints the fail line instead). They do not pin a strict write, line, write, line pattern.
9. **`total_count`.** The mapper test checks it is a whole number but does not compare it with the list length.
10. **Null in item 1.** The test allows null for issue and comment `body`, `milestone`, PR `merged_at` and `mergeable`, and a run's `conclusion`. It wants `user` and `issue_dependencies_summary` to be objects, since the real answers hold them.
