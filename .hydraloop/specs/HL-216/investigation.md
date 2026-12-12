# Investigation: HL-216 Scan for real tokens before a commit

Run 20261212-0806-446b. Issue #39, story #35 (2.3), epic #19, Sprint 2.

## What exists today

- `src/core/never/builtin.ts`: rule `real-token`, "Never put a real token in any file, .env included." (D-046).
- `src/core/never/targets.ts` `hasTokenShape`: GitHub classic and fine-grained token shapes in one word. `checkCommand` (`src/core/never/check.ts`) uses it on the raw command text (D-049). It sees only command lines, not files.
- `src/cli/commands/push.ts` (HL-215, D-074): `hydraloop push` checks the branch name and `checkCommand`, then runs `git push -u origin refs/heads/<B>:refs/heads/<B>` with retries. Its comment says it does not see "a token in the diff (HL-216)". Its git runner is `deps.git` (`GitRun`), real `execFile` git by default.
- `test/cli/push.test.ts` (HL-215 approved tests): a scripted fake git that answers `symbolic-ref` and `push`, and code 99 for any other call. Three tests compare the exact list of git calls. Item 9 runs real git with a local bare remote that has no `main`.
- `test/cli/push-runner.test.ts`: a stub git on PATH that cannot start or dies on its first call.
- `docs/architecture.md` lines 52 and 53 list the never files; line 64 says what `push` refuses.

No file scan exists. A trial scan of every tracked file in this repo with the planned shapes found nothing, so the scan will not refuse this repo's own pushes. Existing tests build token-shaped strings at run time (`'a'.repeat(36)`), which the placeholder rule allows anyway.

## What the issue asks

`scanSecrets(files)` in `src/core/never/secrets.ts` finds common token shapes (`ghp_`, `github_pat_`, `sk-`, `xoxb-`, `AKIA`, long hex next to KEY or TOKEN) in changed files. Only added lines of the diff against origin/main are scanned. Obvious placeholders (`your-token-here`, `xxx`) pass. `hydraloop push` runs it on the diff and refuses when it finds one. Check: `test/core/never/secrets.test.ts` finds a fake `ghp_` token and allows a placeholder.

## Depth

small, from the `size:small` label. The work is one new core file and one step in `push`. No decision changes: D-074 and the HL-215 rules stay, and the push gets one more refusal before git push.

## Open points, settled in the spec

- Which diff: `origin/<base>` (config `base`, else `main`) against `refs/heads/<B>`, tree to tree, so no merge base is needed (shallow clones). With no `origin/<base>` (a new repo, item 9 of HL-215), the whole branch is new, so it is compared with the empty tree.
- A missing local branch: skip the scan; the full refspec makes git push fail (HL-215).
- The fake ghp_ token in the test must be built at run time, or the scan refuses the push of its own test file.
- HL-215 tests that compare the exact git calls must list the new calls. Named in the spec.
