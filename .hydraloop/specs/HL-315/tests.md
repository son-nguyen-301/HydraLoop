# HL-315 tests

Items 1 to 6 are tests in `test/scripts/smoke-github.test.ts`. Items 7 to 10 are run and command proofs. Every test uses `FakeGitHub`; a call that must reject or give a set answer is replaced on that one fake object. No test calls GitHub, the network or a real gh.

Names below are `describe > it`. The `main` tests pass `env: {}` unless the row says otherwise.

## The full scene

`fullFake()` is a FakeGitHub with login `smoke-bot`, 3 labels, open issues #1 and #2, closed issue #3, 3 comments on #2 (and 1 on #1), #2 blocked by #1 and #3, PR #4 (merged) and PR #5 (open, head_sha `abcdef0123...`, CI success), milestones Sprint 1 (closed), Sprint 2 (due 2026-12-25) and Sprint 3 (due 2027-01-08). The fake's clock is 2026-12-11. Its lines:

```
ok   whoAmI: smoke-bot
ok   listRepoLabels: 3 labels
ok   listIssues: 2 open issues
ok   getIssue: #2
ok   listComments: 3 comments on #2
ok   listBlockedBy: 2 blockers of #2
ok   freshBlockers: 1 open blockers of #2
ok   listPullRequests: 2 pull requests
ok   getPullRequest: #5
ok   getCiState: success for abcdef0
ok   listMilestones: 2 open milestones
ok   currentMilestone: Sprint 2
12 ok, 0 failed, 0 skipped
```

## Items

| # | Proof | Tests or command | Input | Expected |
| --- | --- | --- | --- | --- |
| 1 | test | `item 1 > runSmoke prints the 12 lines and the count line in order` | `runSmoke(fullFake())` | The 13 lines above; counts `{ ok: 12, failed: 0, skipped: 0 }`. |
| 1 | test | `item 1 > main exits 0, builds one client for the repo and prints nothing to stderr` | `main(['--repo', 'test-owner/test-repo'])` | Exit 0; makeClient called once with the repo; stdout the 13 lines; stderr empty. |
| 1 | test | `item 1 > accepts --repo=<owner/name>` | `--repo=test-owner/test-repo` | Same as above. |
| 1 | test | `item 1 > makes no write call` | full run through `main` | `fake.writes` is empty. |
| 1 | test | `item 1 > makes each read call once` | each of the 12 calls counted | Each called once; `fake.writes` empty. |
| 1 | test | `item 1 > reads every pull request, not only open ones` | one closed PR only | `1 pull requests`, `getPullRequest: #1`, `getCiState: none for abcdef0`. |
| 2 | test | `item 2 > prints a fail line with the message made one line, goes on, and exits 1` | `listRepoLabels` rejects `Error('GitHub said no\nline two\r\x1b[2Jcleared')` | Line 2 `fail listRepoLabels: GitHub said no line two [2Jcleared`; other lines as the full scene; count `11 ok, 1 failed, 0 skipped`; exit 1; no CR, LF or ESC in any line; no write. |
| 2 | test | `item 2 > prints a HydraError message as it is` | `getPullRequest` rejects a HydraError | `fail getPullRequest: GitHub gave 404 for #5`; getCiState still runs. |
| 2 | test | `item 2 > a failed getIssue does not stop calls 5 to 7` | `getIssue` rejects | Calls 5 to 7 print their ok lines for #2. |
| 2 | test | `item 2 > counts each failure` | whoAmI, listMilestones, currentMilestone reject | Three fail lines; `9 ok, 3 failed, 0 skipped`; exit 1. |
| 2 | test | `item 2 > a thrown string prints on one line` | `getCiState` rejects `'plain\ntext'` | `fail getCiState: plain text`; 13 lines. |
| 2 | test | `item 2 > a thrown value that cannot be made text still prints one line` | `listComments` rejects `Object.create(null)` | `fail listComments: unknown error` (the toHydraError text). |
| 3 | test | `item 3 > an empty repo skips calls 4 to 7, 9 and 10, and exits 0` | empty FakeGitHub, no login | `ok   whoAmI: test-bot`, 0 counts, six `skip` lines, `currentMilestone: none`, `6 ok, 0 failed, 6 skipped`; exit 0; stderr empty. |
| 3 | test | `item 3 > a repo with only closed issues has no open issue` | one closed issue, one open PR | Calls 4 to 7 `skip ...: no open issue`; PR calls ok; `{ ok: 8, failed: 0, skipped: 4 }`. |
| 3 | test | `item 3 > makes none of calls 4 to 7 when listIssues fails` | `listIssues` rejects `down` | `fail listIssues: down`, four `skip ...: needs listIssues`; `7 ok, 1 failed, 4 skipped`; exit 1; calls 4 to 7 never made. |
| 3 | test | `item 3 > no pull request skips calls 9 and 10` | `listPullRequests` gives `[]` | `skip getPullRequest: no pull request`, `skip getCiState: no pull request`; `{ ok: 10, failed: 0, skipped: 2 }`. |
| 3 | test | `item 3 > makes neither call 9 nor 10 when listPullRequests fails` | `listPullRequests` rejects `down` | Two `skip ...: needs listPullRequests`; `9 ok, 1 failed, 2 skipped`; exit 1; calls 9 and 10 never made. |
| 3 | test | `item 3 > skips alone give exit code 0` | no issue and no PR | `6 ok, 0 failed, 6 skipped`; exit 0. |
| 4 | test | `item 4 > SMOKE_USAGE is the usage line` | | `usage: npm run smoke:github -- --repo <owner/name>` |
| 4 | test | `item 4 > <case>: two stderr lines, no client, exit 2` | `[]`, `['--repo']`, `['--repo', '']`, `['--repo=']`, `['--repo', '   ']`, `['--repo', R, '--record']`, `['--repo', R, '-x']`, `[R]`, `['--repo', R, 'extra']` | Exit 2; makeClient never called; stdout empty; stderr exactly 2 lines: `smoke-github: <one-line reason>` and the usage line; no write. |
| 4 | test | `item 4 > a repo that createClient refuses: two stderr lines, no call, exit 2` | makeClient throws `TypeError('createClient: config.repo must be owner/name')` for `not-a-repo` | Exit 2; stdout empty; stderr `smoke-github: createClient: config.repo must be owner/name` then the usage line. |
| 5 | test | `item 5 > prints with <case>, first, then goes on` | `HTTPS_PROXY` set; `https_proxy` set; `HTTPS_PROXY` blank with `https_proxy` set; `NODE_USE_ENV_PROXY` `0`, `true`, ` 1`, empty | stderr is the note only, and it is the first line written; stdout the full scene; exit 0. |
| 5 | test | `item 5 > does not print with <case>` | no proxy env; empty or blank `HTTPS_PROXY`; blank `https_proxy`; either proxy with `NODE_USE_ENV_PROXY=1`; only `NODE_USE_ENV_PROXY=0` | stderr empty; stdout the full scene; exit 0. |
| 5 | test | `item 5 > reads deps.env, not process.env` | `process.env.HTTPS_PROXY` set, `deps.env` empty | No note. |
| 5 | test | `item 5 > the note does not hold the proxy value` | `HTTPS_PROXY` with a password in it | stderr does not hold the password. |
| 6 | test | `item 6 > prints none when there is no current milestone` | `currentMilestone` gives null | `ok   currentMilestone: none`; 12 ok. |
| 6 | test | `item 6 > prints none when only past or closed milestones exist` | one past-due open, one closed | `1 open milestones`, `currentMilestone: none`. |
| 6 | test | `item 6 > prints a login with line breaks on one line` | login `smoke\nbot\r\n\u2028x\x1b[0m` | `ok   whoAmI: smoke bot x [0m`; 13 lines. |
| 6 | test | `item 6 > prints a milestone title with line breaks on one line` | title `Sprint\r\n2\u2029end\x1b` | `ok   currentMilestone: Sprint 2 end`; no line break or ESC in any line. |
| 7 | run | `NODE_USE_ENV_PROXY=1 npm run smoke:github -- --repo son-nguyen-301/HydraLoop` in this cloud session | the real repo | 12 `ok` lines, then `12 ok, 0 failed, 0 skipped`; exit 0. Save the output. |
| 8 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check` | | All exit 0. Then put a type error in `scripts/smoke-github.ts` on purpose (for example `const x: number = 'a'`): `npm run typecheck` fails and names the file. Take it out again. |
| 9 | command | `node -p "require('./package.json').scripts['smoke:github']"`, `node -p "require('./package.json').devDependencies.tsx"`, `npm ci`, `grep -n 'smoke:github' CONTRIBUTING.md` | | `tsx scripts/smoke-github.ts`; `~4.23.15`; `npm ci` exits 0; one row in the Scripts table. |
| 10 | command | `git diff --name-only origin/main...HEAD` | | Only `scripts/smoke-github.ts`, `test/scripts/`, `package.json`, `package-lock.json`, `CONTRIBUTING.md`, `.hydraloop/specs/HL-315/` and `.hydraloop/memory/` (not `archive/`). Nothing in `src/`. |

## Result now

Command: `node_modules/.bin/vitest run test/scripts/smoke-github.test.ts`

Result: fails, as it must. The suite does not load: `Error: Cannot find module '../../scripts/smoke-github.js' imported from .../test/scripts/smoke-github.test.ts`. `Test Files 1 failed (1)`, `Tests no tests`.

As a check on the tests themselves, a throwaway script written to the spec (not committed, then deleted) passed all 49 tests, and `npm run typecheck` and eslint on the test file were clean with it in place.

## Notes for the builder

1. Lines go one per `io.out` or `io.err` call. The tests take off one trailing LF, so either form works, but a call must not hold two lines.
2. Plurals are not adapted. The tests expect the literal table text: `1 open blockers`, `1 pull requests`, `1 open milestones`.
3. The bad-argument reason text is not fixed by the spec. The tests check only `smoke-github: ` plus a non-blank, one-line reason. For a repo that `makeClient` refuses, the tests expect the error's message, made one line, as the reason.
4. A refused repo means `makeClient` throws. The tests expect exit 2 for that throw, and makeClient is called once with the repo (it is "no call" to GitHub, not "no makeClient"). The spec does not say how `main` tells a refusal from an unexpected throw in `makeClient`; the tests use a `TypeError`, which is what `createClient` throws.
5. The spec does not say whether the proxy note prints before argument parsing. The bad-argument tests pass an empty env, so either order passes. The proxy tests check the note is the first line written, before any stdout line.
6. `NODE_USE_ENV_PROXY` must be exactly `1`: `' 1'`, `'true'`, `'0'` and `''` all print the note. A blank proxy value is one that is empty or only spaces and tabs after trim.
7. The tests reach `freshBlockers`, `getCiState` and the rest through the fake's methods, so the script must call them on the client object (`client.getIssue(I)`), not through a copy taken before the run.
8. The unexpected-throw path (`smoke-github: <message>`, exit 1) is in Behaviour but not in items 1 to 6, so no test covers it. The builder may add one.
9. A call that throws synchronously, rather than rejecting, is not tested. Wrapping each call in `async` handling covers both.

## Approved test files

Approved by the test spec reviewer, round 1.

| File | git hash-object |
| --- | --- |
| `test/scripts/smoke-github.test.ts` | `32ff11a5e9b02628dbe16864089b83d9cab00769` |
