# Spec: HL-215 Add hydraloop push that refuses broken never-rules

## Goal

An agent with no hooks gets the never-rules as text only. `hydraloop push` gives it one safe way to push: it pushes one task branch to `origin` with `-u`, and refuses before git runs when the push would break a never-rule.

## In scope

`src/cli/commands/push.ts` exports `pushCommand(deps?)`, a `Command` named `push`, and the types `PushDeps`, `GitRun` and `GitResult`. `src/cli/commands.ts` registers it after the config commands; `CommandDeps` becomes `PushDeps` (it extends `ConfigDeps`).

- Summary: `push the task branch to origin`. One option: `--branch <name>`, description `the branch to push (default: the current branch)`.
- `PushDeps` = `ConfigDeps` plus `git?: GitRun` and `sleep?: (ms: number) => Promise<void>`.
- `GitRun` = `(args: readonly string[], cwd: string) => Promise<GitResult>`, `GitResult` = `{ code: number; stdout: string; stderr: string }`. It resolves for any exit code. It rejects only when git cannot start or does not finish (killed by a signal, too much output), with the message `git failed to run: <reason>`, where `<reason>` is `killed by <signal>`, else the error code (`ENOENT`, `ERR_CHILD_PROCESS_STDIO_MAXBUFFER`), else `unknown error`. It never holds git's output, which may hold a credential.
- The default runner runs `git` with `execFile` (no shell), in `cwd`, with the process env plus `GIT_TERMINAL_PROMPT=0`. The default sleep is a `setTimeout` promise.

The handler, in order:

1. **Config.** Load the config from `deps.cwd()` (default `process.cwd()`) through `loadConfig`, as the config commands do (D-037, D-017). A bad config throws as it does today (`CONFIG_INVALID`, exit 20).
2. **Prefix.** `P` = `config.branch`, or `config.id` in lower case when `branch` is not set.
3. **Protected.** `main`, plus `config.base` when it is set and is not `default-branch`.
4. **Branch.** `B` = the `--branch` value when given (an empty value counts as given). Else run git `symbolic-ref --quiet --short HEAD` in the folder: exit 0 gives `B` = its stdout, trimmed. Any other exit refuses: `push refused: no branch is checked out; pass --branch.`
5. **Refuse** (each is a `HydraError` code `USAGE`, exit 23; git `push` is never run), first match wins:
   1. `B` is protected: `push refused: the branch is main or the default branch.`
   2. `B` does not start with `P/`: `push refused: the branch does not start with <P>/.`
   3. The part after `P/` is not one plain part: it must match `^[A-Za-z0-9][A-Za-z0-9._-]*$`, hold no `..`, and not end with `.` or `.lock`. Else: `push refused: the branch name after <P>/ must be one part of letters, digits, dots, dashes and underscores.`
   4. `checkCommand('git push -u origin refs/heads/' + B + ':refs/heads/' + B, { repo: config.repo, defaultBranch?, currentBranch? })` is not ok, with `defaultBranch` = `config.base` when it counts as protected (step 3) and `currentBranch` = the branch read in step 4 when one was read: `push refused (<rule>): <reason>`.
6. **Push.** Run git with args exactly `['push', '-u', 'origin', 'refs/heads/' + B + ':refs/heads/' + B]` in the folder. The full refspec makes git push only the local branch `B`: with no branch `B` (a tag `B` alone, say), git fails (exit 21) and never pushes the tag. Up to 5 tries.
   - Exit 0: done.
   - Exit not 0 and stderr is a network error (below): wait, then try again. The waits before tries 2, 3, 4 and 5 are 2000, 4000, 8000 and 16000 ms, through `sleep`.
   - Exit not 0 and not a network error: stop at once, no wait.
   - Example: network, network, ok: 3 tries, sleeps `[2000, 4000]`, success. Five network failures: 5 tries, sleeps `[2000, 4000, 8000, 16000]`, then the error. No sleep after the last try.
7. **Result.** `{ ok: true, text: 'pushed <B> to origin', data: { branch: B, remote: 'origin', args: <the args of step 6>, tries: <n> } }`.
8. **Failure.** A `HydraError` code `GITHUB_ERROR` (exit 21): `git push failed after <n> tries (exit <code>): <detail>`, with `try` for 1. `<detail>` is the last stderr line that is not blank, trimmed, with each `://<text>@` made `://***@`, where `<text>` holds no `/` or space and runs to the last `@` before one (regex `/:\/\/[^/\s]*@/g`), so `https://u:p@ss@host/x` gives `https://***@host/x`; `no output` when stderr is blank. A runner that rejects (git cannot start, or does not finish: a signal, too much output) gives the thrown error as `toHydraError` maps it (`INTERNAL`, exit 22).

**Network error**: stderr holds, in any case, one of: `could not resolve host`, `failed to connect`, `connection timed out`, `operation timed out`, `connection reset`, `connection refused`, `the remote end hung up unexpectedly`, `rpc failed`, `early eof`, `unexpected disconnect`, `gnutls_handshake`, `ssl_error_syscall`, `the requested url returned error: 502`, `the requested url returned error: 503`, `the requested url returned error: 504`.

Docs: `docs/architecture.md` line 51 names `hydraloop push` (`src/cli/commands/push.ts`) as a caller of `checkCommand`, and the CLI paragraph lists `push` among today's commands.

Draft decisions in `decisions.md`.

## Does not see

The push guards against mistakes; it is not a sandbox. It does not see:
- where `origin` points (a remote name is trusted, as in `checkCommand`, D-050), and the global `--repo` option;
- the default branch on GitHub when `base` is `default-branch` or not set (`main` and the prefix check still apply);
- git config that changes a push (`push.default`, `remote.origin.push`, `remote.origin.mirror`, hooks, aliases);
- whether the local branch exists (git's own error, exit 21; the full refspec means a tag of the same name is never pushed);
- token scans of the diff (HL-216).

## Out of scope

- The Claude Code hook (HL-1013), the runbook change to use `hydraloop push` (HL-1014), the token scan (HL-216).
- Branch names from a task ID (HL-218).
- Any change to `src/core/`, the error table, or an approved test file.

## Acceptance items

| # | Proof | Item |
| --- | --- | --- |
| 1 | test | The issue's check: on `main` (current branch read as `main`), `push` exits 23, stderr is one line `hydraloop: USAGE: push refused: the branch is main or the default branch.`, stdout is empty, and the git runner gets no `push` call. |
| 2 | test | The issue's check: on `hl/215-push-command`, the runner gets `['symbolic-ref', '--quiet', '--short', 'HEAD']` then `['push', '-u', 'origin', 'refs/heads/hl/215-push-command:refs/heads/hl/215-push-command']`, both in the config folder; stdout is `pushed hl/215-push-command to origin`; exit 0. With `--json`, `data` is `{ branch, remote: 'origin', args, tries: 1 }`. |
| 3 | test | `--branch hl/7-x` pushes `refs/heads/hl/7-x:refs/heads/hl/7-x` and makes no `symbolic-ref` call. |
| 4 | test | Each refusal in step 4 and step 5 (1 to 3) gives its exact line and exit 23 with no `push` call: a detached HEAD; `main` by `--branch`; a `base` name (`base: hl/release`, `--branch hl/release`); `feature/x`, `hlx/1`, `hl/`; `hl/a:main`, `hl/a/b`, `hl/-f`, `hl/+x`, `hl/.x`, `hl/a..b`, `hl/x.lock`, `hl/x.`, `hl/v1.0 x`, an empty `--branch`. `base: default-branch` adds no protected name. |
| 5 | test | The prefix: with `branch: hr`, `hr/31-x` pushes and `hl/31-x` is refused; with no `branch` key and `id: HR`, `hr/31-x` pushes. |
| 6 | test | `checkCommand` runs on the built command: `--branch hl/ghp_` plus 36 letters gives `push refused (real-token): the command holds what looks like a real GitHub token.`, exit 23, no `push` call. |
| 7 | test | Retries: network, network, ok gives exit 0, `tries: 3`, sleeps `[2000, 4000]`. Five network failures give exit 21, 5 push calls, sleeps `[2000, 4000, 8000, 16000]`, and the line `git push failed after 5 tries (exit 128): <detail>`. A non-network failure gives 1 push call, no sleep, exit 21, `after 1 try`. Credentials in the detail are masked, up to the last `@` (`https://u:p@ss@host/x` gives `https://***@host/x`); blank stderr gives `no output`. Each pattern in the network list is retried. |
| 8 | test | A runner that rejects gives exit 22 and one stderr line. A bad config gives exit 20 and runs no git. |
| 9 | test | Real git: in a temp repo with a local bare remote as `origin` and the default runner, `push` on `hl/1-a` exits 0, the remote has `refs/heads/hl/1-a` at the local commit, and `@{u}` is `origin/hl/1-a`. On `main` it exits 23 and the remote has no `main`. With a tag `hl/1-t` and no branch `hl/1-t`, `--branch hl/1-t` exits 21 and the remote has neither `refs/tags/hl/1-t` nor `refs/heads/hl/1-t`. No network. |
| 10 | test | `defaultRegistry().get('push')` has the summary and the `--branch <name>` option; the existing help tests pass with it. |
| 11 | run | After `npm run build`, `node dist/cli/main.js push` in a temp repo with a local bare remote: on `main` it prints the refusal line and exits 23; on `hl/1-a` it prints `pushed hl/1-a to origin`, exits 0, and the remote has the branch. |
| 12 | command | `docs/architecture.md` names `hydraloop push` and `src/cli/commands/push.ts` on the `checkCommand` line and lists `push` in the CLI paragraph. |
| 13 | command | The checks pass: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `cd planning && npm ci && npm run check`. |
| 14 | command | The diff touches only `src/cli/commands/push.ts` (new), `src/cli/commands.ts`, `docs/architecture.md`, new files under `test/` (status `A`), `.hydraloop/specs/HL-215/` and `.hydraloop/memory/` (not `archive/`). No approved test file changes. `package.json` and `package-lock.json` do not change. |
