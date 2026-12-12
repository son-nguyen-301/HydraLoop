# Tests: HL-216

Three files. 199 tests in `test/core/never/secrets.test.ts`, 37 in `test/cli/push-secrets.test.ts`, and 4 changed tests in `test/cli/push.test.ts` (101 tests in all).

- `secrets.test.ts` (items 1 to 7 and 10) calls `scanSecrets` and `addedLines` straight. They are pure, so no git and no network.
- `push-secrets.test.ts` item 8 runs `runCli` on `defaultRegistry(deps)` with a fake `GitRun` that records each call (args and cwd) and answers from a script; any call it has no answer for gets exit 99. Item 9 runs real git and the default runner against a bare remote in a temp folder, with `HOME` a temp folder and `GIT_CONFIG_NOSYSTEM=1`, as HL-215 item 9 does. No test touches the network, GitHub or npm. Temp folders are removed after each test.

No test file holds a token shape as written text. Every fake token is put together at run time (for example `['ghp', body].join('_')` or `GHP + mixed(36)`). A node script with the six shapes of the spec ran over the three files and found 0 hits. The files hold no raw control characters; `\r`, `\t` and `\\` are written as escapes.

Names used below: `mixed(n)` is n letters and digits with many different characters; `HEX32` is `0123456789abcdef` twice; `<ghp>` is `ghp_` and `mixed(36)`. The scan calls are:

- branch: `rev-parse --verify --quiet refs/heads/<B>^{commit}`
- from: `rev-parse --verify --quiet refs/remotes/origin/<base>^{commit}`
- format: `rev-parse --show-object-format`
- diff: `-c core.quotePath=true diff --no-color --no-ext-diff --no-textconv --no-relative -M -U0 --src-prefix=a/ --dst-prefix=b/ <from> refs/heads/<B> --`

## Which test proves which item

| Item | Test (describe: it) | Input | Expected |
| --- | --- | --- | --- |
| 1 | item 1: finds a fake ghp_ token built at run time | `.env` line 3 `GH_TOKEN=<ghp>` | `[{ path: '.env', line: 3, kind: 'github-token' }]` |
| 1 | item 1: allows a placeholder | `ghp_` and 36 `x` | `[]` |
| 2 | item 2: shape 1 (17 tests) | `ghp_` with 36, 35 and 40; `gho_`, `ghu_`, `ghs_`, `ghr_`; `ghx_`; `GHP_`; after a space, a quote, `_`, `=`; after `x` and `1`; a run that ends at `_` after 20; a run that ends at `-` after 36 | hit `github-token` for 36, 40, each prefix, each start; no finding for 35, `ghx_`, `GHP_`, after a letter or digit, the run of 20 |
| 2 | item 2: shape 2 (6 tests) | `github_pat_` with 22, 21 and 82 (with `_`); after a space; after a letter and a digit | hit for 22 and 82 and after a space; no finding for 21 and after a letter or digit |
| 2 | item 2: shape 3 (12 tests) | `sk-` with 20 and 19; with `_` and `-`; 20 letters (no digit); 20 digits (no letter); letters, `_` and `-` only; after a space and a quote; `task-…`, `disk-…`; after a digit; a no-digit run, then a real `sk-` | hit `sk-key` for 20, `_`/`-`, the starts, and the real one after the failed run; no finding for 19, no digit, no letter, `task-`, `disk-`, after a digit |
| 2 | item 2: shape 4 (12 tests) | `xox` with `a b p o s r` and `z`; `xoxb-` with no digit; 10 and 9 body characters; after a space; after a letter | hit `slack-token` for each of the six letters, 10 characters and after a space; no finding for `z`, no digit, 9, after a letter |
| 2 | item 2: shape 5 (11 tests) | `AKIA` and 16 at the end; 15; 17; 16 then `"`, `_`, a space, a lower-case letter; a lower-case letter inside; after `=`; after `x` and `0` | hit `aws-key` for 16 at the end and before `"`, `_`, a space, after `=`; no finding for 15, 17, a lower-case letter after or inside, after a letter or digit |
| 2 | item 2: shape 6 (32 tests) | `API_KEY=` with 32, 31, 40 and upper-case hex; a letter (`g`, `Z`) right after; a letter right before; a `-` after; names `auth_token`, `apiKey`, `my.access-token`, `monkey`; `SECRET`, `password`, `sha`; no name; no separator; `->`; each of `=`, `:`, `=>`; spaces around `=` and `=>`; JSON and single quotes; `KEY="…"`; the name after a space and after `$`; `KEY` + 60 `q` + `=` (64 characters); `KEY` + 61 `q` + `=` (65); `TOKEN_` + 70 `q` + `=`; 70 `q` + `_TOKEN=` | hit `named-hex` for 32, 40, upper case, each name with key or token, each separator, quotes and spaces, the 64-character window, the long name whose `TOKEN` sits in the window; no finding for 31, a letter right before or after, names without key or token, no name, no separator, `->`, 65 characters, the name that starts more than 64 characters before |
| 2 | item 2: kind, path and line | one file `config/app.env`, six lines (one per shape) at lines 10, 13, … 25 | six findings, each with the path, its line and its kind |
| 2 | item 2: a line with no shape | `''` and `plain words, sk-1, xxx, AKIA` | `[]` |
| 3 | item 3: placeholders (17 tests) | `ghp_` + 36 `x`; 4 different characters (also mixed case); 5 different; `AKIA` + 16 `X`; `AKIA` with 4 and 5 different; the AWS docs key with `EXAMPLE`; `API_KEY=` + 32 zeros, `abab…`, 5 different hex digits; `sk-` + `your-token-here-0123456789`; `sk-` + `a1` ten times; a Slack body with 3 different characters; `xxx`; `TOKEN=your-token-here`; `ghp_` with `xxx` in the body | no finding for 4 or fewer different characters (in lower case), the words, `xxx` alone and `TOKEN=your-token-here`; hit for 5 different characters and for `xxx` inside a real body |
| 3 | item 3: a body with <word> passes (18 tests) | each of `xxxx`, `your`, `example`, `placeholder`, `changeme`, `redacted`, in lower, upper and first-capital case, inside a `ghp_`, a `github_pat_` and an `sk-` body | `[]` for each |
| 4 | item 4: one finding per line (7 tests) | `AKIA` then `ghp_`; hex key then `sk-`; `AKIA` then Slack; `sk-` then `github_pat_`; two `ghp_`; a placeholder `ghp_` then a real `sk-`; a placeholder `ghp_` then a real `ghp_` | one finding each, of the shape first in table order: `github-token`, `sk-key`, `slack-token`, `github-token`, `github-token`, `sk-key`, `github-token` |
| 4 | item 4: findings come file by file, line by line | `b.txt` lines 9, 2, 3; `empty.txt` with no lines; `a.txt` line 1; `b.txt` again line 1 | `b.txt:9 aws-key`, `b.txt:3 github-token`, `a.txt:1 slack-token`, `b.txt:1 named-hex`, in that order |
| 4 | item 4: frozen | two findings; `scanSecrets([])` | the list and each finding are frozen; push and a field write throw `TypeError`; the empty result is frozen too |
| 4 | item 4: no finding holds the token text | one line per shape | 6 findings; the JSON of the result holds no token and no last 16 characters of one; each finding has exactly the keys `kind`, `line`, `path` |
| 5 | item 5: reads the added lines of each new path | a diff with: `src/a.ts` with a hunk `@@ -1,3 +1,4 @@ …` holding a context line, a `-` line, `+added two`, `+++ b/not-a-header`, a `\ No newline` line, a context line, then `@@ -20 +21 @@`; a new file `b.txt` with `+second\r`; a deleted file; a file with only a removed line; a binary file; a quoted path `"b/sp\303\251cial.txt"`; `+++ b/with space.txt` and a tab, hunk at `+5,2` | `src/a.ts`: 2 `added two`, 3 `++ b/not-a-header`, 21 `new twenty-one`; `b.txt`: 1 `first`, 2 `second`; `"sp\303\251cial.txt"`: 1 `quoted`; `with space.txt`: 5, 6. No entry for the deleted, removed-only or binary file |
| 5 | item 5: counts left out | `@@ -4 +4 @@`, `-old`, `+new`, `+outside the hunk` | only line 4 `new` |
| 5 | item 5: a +++ line after the hunk ends sets a new path | two files back to back | `one.txt` and `two.txt`, one line each |
| 5 | item 5: any other line ends a hunk early | `@@ -0,0 +1,3 @@`, one `+` line, then `diff --git …`, `+not in a hunk` | only `kept`, then `b.txt` |
| 5 | item 5: added lines under /dev/null are dropped | `+++ /dev/null` then a hunk with `+orphan` | `[]` |
| 5 | item 5: a +++ name with no b/; a path seen twice | `+++ c/odd.txt`; `twice.txt` two times | `c/odd.txt` kept as is; two `twice.txt` entries |
| 5 | item 5: a trailing CR on a header | `+++ b/crlf.txt\r`, `@@ … @@\r`, `+\r`, `+two\r` | `crlf.txt`: 1 `''`, 2 `two` |
| 5 | item 5: an empty diff | `''` | `[]` |
| 5 | item 5: feeds scanSecrets | a token on a `+` line; a token only on a `-` line | one finding at line 2; `[]` |
| 6 | item 6: 200,000-character lines (7 tests) | one line of each near-miss repeated: `github_pat_` and a space, `sk-a1` and a space, 31 hex and a space, `key=`, `ghp_` + 35 letters + a space, and `key=` with 31 hex and a space; plus `sk-` and 200,000 letters with no digit | each scan gives `[]` and takes under 1000 ms |
| 6 | item 6: a diff of 100,000 added lines | one hunk `@@ -0,0 +1,100000 @@` | `addedLines` takes under 2000 ms; 100,000 lines; the last is `{ line: 100000, text: 'line 100000' }` |
| 7 | item 7: wrong calls to scanSecrets (28 tests) | `files` undefined, null, a string, a number, an object; an item null, a number, a string, a hole; `path` missing, a number, null; `lines` missing, a string, an object; a line null, a string, a number; `line` 0, -1, 1.5, NaN, Infinity, `'1'`, missing; `text` missing, a number, null | `TypeError('scanSecrets needs a list of files, each { path, lines: [{ line, text }] }.')` |
| 7 | item 7: a bad item after a good one | a good file, then a file with `line: 0` | the same `TypeError` |
| 7 | item 7: a getter that throws | getters that throw an Error with a token in its message, on an item, `path`, `lines`, a line, `line` and `text` | the same `TypeError`, with exactly the fixed message |
| 7 | item 7: a getter that throws a value that is not an Error | a `path` getter that throws a string | the same `TypeError` |
| 7 | item 7: a Proxy whose traps throw | a Proxy whose every trap throws, as the list, an item, the lines and a line | the same `TypeError` |
| 7 | item 7: a Proxy whose get trap alone throws | as the list and as an item | the same `TypeError` |
| 7 | item 7: a revoked Proxy | as the list, an item, the lines and a line | the same `TypeError` |
| 7 | item 7: the message holds no value | a token as `path` and `text`, `line: 0` | the fixed message, without the token |
| 7 | item 7: wrong calls to addedLines (5 tests) | undefined, null, 1, an object, a list | `TypeError('addedLines needs the diff text as a string.')` |
| 8 | item 8: the scan calls come after symbolic-ref and before the push | `push` on `hl/1-a`, branch and origin/main found, a clean diff | calls exactly: symbolic-ref, branch, from (`main`), diff (from `refs/remotes/origin/main`), push; each with cwd the config folder; exit 0, `pushed hl/1-a to origin` |
| 8 | item 8: with --branch there is no symbolic-ref call | `push --json --branch hl/7-x` | calls branch, from, diff, push; the JSON result is unchanged |
| 8 | item 8: a branch refused by the HL-215 checks makes no scan call | on `main`; `--branch feature/x`; `--branch hl/ghp_` + 36 `a` | the HL-215 lines, exit 23; calls only symbolic-ref, or none |
| 8 | item 8: refuses with the path and line | `src/app.ts` hunk at `+5,2`, the token on the second added line | exit 23; stderr `hydraloop: USAGE: push refused (real-token): src/app.ts line 6 holds what looks like a real token (github-token).`; no push call; calls end with the diff |
| 8 | item 8: the refusal never holds the token | a token in `.env` | stderr holds neither the token nor its last 12 characters |
| 8 | item 8: names the kind (5 tests) | one token of each kind at `config/app.env` line 3 | the refusal line with that kind |
| 8 | item 8: a second and third finding | three findings in two files | the first finding's line, then ` 2 more found.` |
| 8 | item 8: a second finding | two findings | ` 1 more found.` |
| 8 | item 8: a quoted path | `+++ "b/sp\303\251cial.env"` | the path `"sp\303\251cial.env"` in the refusal |
| 8 | item 8: what pushes (3 tests) | a placeholder; a token only on a `-` line; an empty diff | exit 0 and one push |
| 8 | item 8: no local branch (3 tests) | branch call exit 1 and 128, with `--branch hl/1-a`; and the push then fails | calls branch, then push; no diff; exit 0, or exit 21 when the push fails |
| 8 | item 8: no origin/<base> (5 tests) | from exit 1; format `sha1`, `sha256`, `  sha256 \n\n`, exit 129 with stdout `sha256`; a token in the whole branch | the diff is from `4b825dc…4904` (sha1), `6ef19b4…c5321` (sha256); trimmed `sha256` gives sha256; a failed format gives sha1; the token is refused |
| 8 | item 8: the base (2 tests) | `base: hl/release`; `base: default-branch` | from `refs/remotes/origin/hl/release` and the diff from it; `default-branch` reads `main` |
| 8 | item 8: a diff exit not 0 (2 tests) | diff exit 128 and exit 1 with `SECRET123` in stderr | exit 23; `hydraloop: USAGE: push refused: cannot read the diff of hl/1-a for the token scan.`; no git stderr; no push |
| 8 | item 8: a runner that rejects (4 tests) | reject on the branch, from, format and diff calls | exit 22; `hydraloop: INTERNAL: spawn git ENOENT`; no push |
| 9 | item 9: a branch that adds a file with a token | real git; `origin/main` pushed in setup; `hl/1-a` adds `app.env` with the token on line 2 | `{ code: 23, out: '', err: <refusal for app.env line 2, github-token> }`; the remote holds only `refs/heads/main` |
| 9 | item 9: a branch that adds a placeholder | same, `.env.example` with `ghp_` + 36 `x` | exit 0, `pushed hl/1-a to origin`; the remote holds `hl/1-a` and `main` |
| 9 | item 9: origin/main holding a token line | main commits `old.env` with a token and is pushed; `hl/1-a` adds `notes.txt` | exit 0; the remote holds `hl/1-a` and `main` |
| 9 | item 9: no origin/main, first commit with a token | the first commit is on `hl/1-a` and holds `secret.txt` with an AWS key | `{ code: 23, out: '', err: <refusal for secret.txt line 1, aws-key> }`; the remote has no refs |
| 9 | item 9: no origin/main, a clean first commit | same with `notes.txt` | exit 0; the remote holds `hl/1-a` |
| 10 | item 10: core exports (2 tests) | `core.scanSecrets`, `core.addedLines`; the types `SecretKind`, `ScanLine`, `ScanFile`, `SecretFinding` from the core | the same functions as `never/secrets.ts`; the types fit a call and its result (typecheck fails if one is missing) |
| 11 | `test/cli/push.test.ts` | the four tests named in "Changed HL-215 tests" | see below |

### Item 11: the changes to `test/cli/push.test.ts`

Only these changes:

- `scanArgs(branch)`: the three scan calls for `origin/main`.
- `Script` gets `branch`, `from` and `diff`, and the fake git answers them: `rev-parse` with `refs/heads/…` as its fourth arg, with `refs/remotes/…`, and a call whose third arg is `diff`.
- `SCAN`: the branch exists, `origin/main` exists, the diff is empty.
- "reads the branch, then runs git push -u origin <branch>, both in the config folder", "pushes the named branch and makes no symbolic-ref call", "takes the --branch=<name> form too" and item 7 "every push try runs in the config folder" spread `SCAN` into their script and add the three scan calls before the push calls in their expected call list.

No expected output, exit code or other assertion changed. Every other test runs with no scan answers, so the branch call gets exit 99 and the scan is skipped.

## Failure before the build

`npx vitest run test/core/never/secrets.test.ts test/cli/push-secrets.test.ts test/cli/push.test.ts`, run on 2026-12-12 before `src/core/never/secrets.ts` exists and before `push` scans:

~~~
 ❯ test/core/never/secrets.test.ts (0 test)
 ❯ test/cli/push.test.ts (101 tests | 4 failed)
     × reads the branch, then runs git push -u origin <branch>, both in the config folder
     × pushes the named branch and makes no symbolic-ref call
     × takes the --branch=<name> form too
     × every push try runs in the config folder
 ❯ test/cli/push-secrets.test.ts (37 tests | 30 failed)
 FAIL  test/core/never/secrets.test.ts [ test/core/never/secrets.test.ts ]
Error: Cannot find module '../../../src/core/never/secrets.js' imported from .../test/core/never/secrets.test.ts

 Test Files  3 failed (3)
      Tests  34 failed | 104 passed (138)
~~~

- `secrets.test.ts` fails at import: the module does not exist.
- `push.test.ts`: the four changed tests fail only because `push` makes no scan call yet, so the call lists lack the three scan calls. The other 97 pass.
- `push-secrets.test.ts`: 30 fail because `push` makes no scan call and refuses nothing. 7 pass now, because their result is the same with or without the scan: the HL-215 refusals make no scan call, a placeholder, a token on a `-` line and an empty diff push, and three real-git cases push. They guard against a scan that refuses too much.

`npx eslint` and `tsc -p tsconfig.test.json` on the test files fail only on the missing module and the types that flow from it. Against a throwaway stub that only declared the types and the two functions (deleted, never committed), lint and typecheck of the three files were clean. A throwaway reference `secrets.ts` written from the spec (deleted, never committed) passed all 198 tests in `secrets.test.ts` as first written; after the item 6 change (review round 1), all 199 pass against the builder's draft; the push tests were not run against a reference build.

## Settled in the spec

The tester's first notes are now rules in `spec.md`. The tests already follow them.

1. **The fourth HL-215 test.** "Changed HL-215 tests" also names item 7 "every push try runs in the config folder" in `push.test.ts`. It gets `...SCAN` and the scan calls before its two push calls, like the other three.
2. **A placeholder hit does not stop the line scan.** The scan goes on past it, on the same shape and on later shapes. `ghp_` + 36 `x` then a real `sk-` gives `sk-key`; `ghp_` + 36 `x` then a real `ghp_` gives `github-token` (item 4 rows).
3. **Shape 6 window.** A name cut by the 64-character window counts from the window start, and only its part in the window must hold `key` or `token`. `KEY` + 60 `q` + `=` + 32 hex is a hit; `KEY` + 61 `q` + `=` is not; 70 `q` + `_TOKEN=` is a hit.
4. **`monkey=` + 32 hex is a hit.** The name only has to hold `key` or `token`.
5. **A non-hex letter right after the hex run.** Item 2 now says this; a digit would only extend the run. The tests use `g` and `Z`.

## Notes for the builder

The fake git in `push-secrets.test.ts` tells the calls apart by their args (`rev-parse` and the last arg, or a `diff` arg) and checks each exact arg list in its own assertions, so a call with wrong args shows as a failed list, not as a wrong answer.

## Approved test files

Approved after test spec review round 2 (round 1: item 6 near-misses, fixed in 8e69b84; round 2 nit: a test name, fixed before approval).

| File | git hash-object |
| --- | --- |
| `test/core/never/secrets.test.ts` | `12817b492f3b00884093f932516b18fa149f4747` |
| `test/cli/push-secrets.test.ts` | `7ebebbd1c735b9f6115c55c01be9db19d0dab71e` |
| `test/cli/push.test.ts` | `92ae04b32a62a0889618dbeec7aeeb65e15214a5` |

## Review round 1 test files

Added by the builder for the round 1 findings. They fail on the round 1 code (10 of 12) and pass after the fix. Approved test files above are unchanged.

| File | git hash-object |
| --- | --- |
| `test/core/never/secrets-review.test.ts` | `caeebcaf90e56581ad50ed25fe1f56102c372c48` |
| `test/cli/push-review.test.ts` | `684a4c5c838eae8d0336813d23c49048467fc4dc` (round 2 cases added) |
