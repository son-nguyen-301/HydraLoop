# Tests: HL-215

All tests are in `test/cli/push.test.ts`: 101 tests. Each runs `runCli` on `defaultRegistry(deps)` with a fake `CliIo`, a cloud env (`CLAUDE_CODE_REMOTE: 'true'`, so no global config is read) and a temp folder through `deps.cwd`. Items 1 to 8 use a fake `GitRun` that records each call (args and cwd) and answers from a script, and a fake `sleep` that records each wait and resolves at once. Item 9 uses real git and the default runner against a bare remote in a temp folder. No test touches the network, GitHub or npm. Every temp folder is removed after its test.

The base config is `repo: acme/widgets`, `owner: acme`, `id: HL` (prefix `hl`).

Every push call the tests expect has args exactly `['push', '-u', 'origin', 'refs/heads/<B>:refs/heads/<B>']` (the full refspec), and `data.args` is the same. Below, "pushes `<B>`" means that call.

## Which test proves which item

| Item | Test (describe: it) | Input | Expected |
| --- | --- | --- | --- |
| 1 | item 1: exits 23 with the one refusal line... | `push`, symbolic-ref gives `main` | exit 23; stderr `hydraloop: USAGE: push refused: the branch is main or the default branch.`; stdout empty; no push call; no wait |
| 2 | item 2: reads the branch, then runs git push... | `push`, symbolic-ref gives `hl/215-push-command` | calls exactly `symbolic-ref --quiet --short HEAD` then `push -u origin refs/heads/hl/215-push-command:refs/heads/hl/215-push-command`, both with cwd the config folder; stdout `pushed hl/215-push-command to origin`; exit 0 |
| 2 | item 2: with --json, data is... | `push --json` | one JSON line `{ ok: true, text, data: { branch, remote: 'origin', args, tries: 1 } }` |
| 2 | item 2: trims the branch | symbolic-ref stdout `  hl/1-a \n\n` | pushes `hl/1-a` |
| 3 | item 3: pushes the named branch... | `push --branch hl/7-x` (symbolic-ref would say `main`) | only call is `push -u origin refs/heads/hl/7-x:refs/heads/hl/7-x`; stdout `pushed hl/7-x to origin`; exit 0 |
| 3 | item 3: takes the --branch=<name> form | `push --branch=hl/7-x` | same |
| 4 | item 4: no branch checked out (2 tests) | symbolic-ref exits 1, and 128 | exit 23; `push refused: no branch is checked out; pass --branch.`; only the symbolic-ref call |
| 4 | item 4: protected branches (6 tests) | `--branch main`; `base: hl/release` with `--branch hl/release` and with current branch `hl/release`; `base: develop` with `--branch develop`; `base: hl/release` with `--branch hl/1-a`; `base: default-branch` with `hl/1-a` and `main` | the protected line, exit 23, no git call (for `--branch`) or no push call; `hl/1-a` still pushes; `base: default-branch` adds nothing and `main` is still refused |
| 4 | item 4: a branch without the prefix (6 tests) | `--branch` `feature/x`, `hlx/1`, `hl`, `HL/1-a`, `''`; current branch `feature/x` | `push refused: the branch does not start with hl/.`, exit 23, no git call |
| 4 | item 4: one plain part (19 tests) | refused: `hl/`, `hl/a:main`, `hl/a/b`, `hl/-f`, `hl/+x`, `hl/.x`, `hl/_x`, `hl/a..b`, `hl/x.lock`, `hl/x.`, `hl/v1.0 x`, `hl/a@{u}`, `hl/a~1`, and current branch `hl/a/b`; pushed: `hl/9`, `hl/v1.0`, `hl/A_b-c.d`, `hl/x.locked`, `hl/a.b.c` | refused ones: `push refused: the branch name after hl/ must be one part of letters, digits, dots, dashes and underscores.`, exit 23, no git call; the others push |
| 5 | item 5: the prefix (4 tests) | `branch: hr` with `hr/31-x`, `hl/31-x`, `hr/a:main`; `id: HR` and no `branch` with `hr/31-x` and `hl/31-x` | `hr/31-x` pushes; `hl/31-x` gets `...does not start with hr/.`; the plain line names `hr/` |
| 6 | item 6: a branch that holds a token shape... | `--branch hl/ghp_` + 36 `a` (built at run time) | `hydraloop: USAGE: push refused (real-token): the command holds what looks like a real GitHub token.`, exit 23, no git call |
| 7 | item 7: network, network, ok | push answers: network fail, network fail, ok | exit 0; `--json` data `tries: 3`; 3 push calls; waits `[2000, 4000]` |
| 7 | item 7: every push try runs in the config folder | network fail, ok | both push calls have cwd the config folder |
| 7 | item 7: five network failures | 5 network fails (a 6th ok is scripted and must not be used) | exit 21; 5 push calls; waits `[2000, 4000, 8000, 16000]`; `hydraloop: GITHUB_ERROR: git push failed after 5 tries (exit 128): fatal: unable to access '...': Could not resolve host: github.com` |
| 7 | item 7: a non-network failure stops at once | rejected push, exit 1, stderr ends with two blank lines | exit 21; 1 push call; no wait; `after 1 try (exit 1): error: failed to push some refs to '...'` |
| 7 | item 7: a network failure then a non-network one | network fail, then exit 1 | `after 2 tries (exit 1)`; waits `[2000]` |
| 7 | item 7: is not a network error (4 tests) | 403, 500, `Permission denied (publickey)`, `src refspec ... does not match any` | 1 push call, no wait, exit 21, `after 1 try (exit 128)` |
| 7 | item 7: the detail is the last line that is not blank, trimmed | `error: one\n   error: two   \n  \n\n` | detail `error: two` |
| 7 | item 7: masks credentials (4 tests) | `https://x-access-token:abc123@github.com/...`; `https://u:p@a.example and ssh://git@b.example`; `https://u:p@ss@host/x`; `https://example.com/a@b and ftp://x y@z` | `https://***@github.com/...`, no `abc123`; both masked; `https://***@host/x` (up to the last `@`); the last line unchanged (a `/` or space before `@`) |
| 7 | item 7: blank stderr (2 tests) | stderr `''` and only blanks | detail `no output` |
| 7 | item 7: each pattern in the network list (30 tests) | each of the 15 patterns, as written and in upper case, on the first stderr line with a non-network last line, then ok | exit 0, 2 push calls, waits `[2000]`, `tries: 2` |
| 8 | item 8: a reject on push | runner rejects `Error('spawn git ENOENT')` on push | exit 22; stderr `hydraloop: INTERNAL: spawn git ENOENT`; 1 push call; no wait |
| 8 | item 8: a reject on symbolic-ref | runner rejects on symbolic-ref | exit 22, same line, no push call |
| 8 | item 8: a bad config | `id: hl` (lower case), with and without `--branch` | exit 20; one `hydraloop: CONFIG_INVALID: ...` line; no git call |
| 9 | item 9: on hl/1-a it pushes... | real git: bare remote as `origin`, clone with one commit on `hl/1-a`, default runner | `{ code: 0, out: 'pushed hl/1-a to origin\n', err: '' }`; the remote's refs (branches and tags) are exactly `refs/heads/hl/1-a`, at the local commit; `@{u}` is `origin/hl/1-a` |
| 9 | item 9: on main it exits 23... | same setup on `main` | `{ code: 23, out: '', err: <protected line> }`; the remote has no refs |
| 9 | item 9: with a tag hl/1-t and no branch hl/1-t... | same setup, a local tag `hl/1-t` on main, `push --branch hl/1-t` | exit 21; stdout empty; one `GITHUB_ERROR: git push failed after 1 try (exit <n>): ...` line; the remote has no `refs/tags/hl/1-t`, no `refs/heads/hl/1-t`, no refs at all |
| 10 | item 10 (5 tests) | `defaultRegistry(deps).get('push')`, `pushCommand(deps)`, `list()`, `--help`, `push --help` | summary `push the task branch to origin`; options exactly one, `--branch <name>` with `the branch to push (default: the current branch)`; registered after `config show`; both helps list it |

The existing help tests in `test/cli/errors-run.test.ts` and `test/cli/groups.test.ts` walk every command in the default registry, so they cover `push` once it is registered (item 10).

The real-git tests run their own git calls with `HOME` set to a temp folder and `GIT_CONFIG_NOSYSTEM=1`. The product's default runner uses `process.env`, so the clone sets `user.name`, `user.email`, `commit.gpgsign`, `push.gpgSign`, `push.negotiate` and `core.hooksPath` (an empty folder) in its own config, where they win over the user's global config.

## Failure before the build

`npx vitest run test/cli/push.test.ts`, run on 2026-12-12 before `src/cli/commands/push.ts` exists:

~~~
 FAIL  test/cli/push.test.ts [ test/cli/push.test.ts ]
Error: Cannot find module '../../src/cli/commands/push.js' imported from .../test/cli/push.test.ts
 ❯ test/cli/push.test.ts:18:1

 Test Files  1 failed (1)
      Tests  no tests
~~~

The suite fails at import. `npx eslint` and `tsc -p tsconfig.test.json` fail only on the missing module and the types that flow from it. Against a throwaway stub that only declared the exported types (deleted, never committed), lint and typecheck of the test file were clean.

## Notes for the builder

1. **`hl/` and an empty `--branch`.** Item 4 lists `feature/x`, `hlx/1`, `hl/` together and an empty `--branch` with the plain-part names. The tests follow the handler order in step 5 instead: `hl/` starts with `hl/`, so it gets the plain-part line (the part after the prefix is empty). An empty `--branch` does not start with `hl/`, so it gets the prefix line. `hl` with no slash gets the prefix line.
2. **The prefix check is case sensitive.** `HL/1-a` is refused with the prefix line, since `B` must start with `P/` and `P` is lower case.
3. **No git call with `--branch`.** For a refused `--branch` the tests expect no git call at all (no `symbolic-ref`, by item 3; no `push`, by step 5). For a bad config, no git call either (item 8).
4. **A reject is not retried.** Item 8 says a rejecting runner gives the thrown error. The tests also expect one push call and no wait after a reject, since a reject is not a network error.
5. **Network errors anywhere in stderr.** The spec says stderr "holds" a pattern, so the table puts the pattern on the first line and a non-network line last. A check of only the last line fails these 30 tests.
6. **The detail of a failure uses the last try's exit code** (`after 2 tries (exit 1)` after a network failure at exit 128).
7. **Masking.** The tests use the spec's rule as a regex like `://[^/\s]*@` replaced by `://***@`, on every match in the line; the match runs to the last `@` before a `/` or space (`https://u:p@ss@host/x` gives `https://***@host/x`). A `/` or a space before the `@` leaves it alone.
8. **Help.** `push --help` must show the summary and a line with `--branch <name>` and its description. The registry order test only needs `push` after `config show`.
9. **Item 9.** git 2.43 here. The clone is of an empty bare remote, so it prints "You appear to have cloned an empty repository"; the test sets `HEAD` to `refs/heads/main` and commits. The product sees the real `process.env`; in this session the global git config turns on push negotiation, which prints a warning on an empty remote, so the test turns it off in the clone.

## Approved test files

Updated after review round 1 (full refspec and the tag case), with the code reviewer's request.

| File | git hash-object |
| --- | --- |
| `test/cli/push.test.ts` | `e20b543ac074ef3c000838375b784f022b1af267` |

## Builder tests added in review

- `test/cli/push-runner.test.ts` (review round 2): the default runner with no git on PATH gives exit 22 and `git failed to run: ENOENT`; a stub git killed by SIGKILL gives exit 22, `killed by SIGKILL`, and none of its stderr (no credential). It covers item 8 for the default runner. The approved file `test/cli/push.test.ts` is unchanged.
