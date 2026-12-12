# Tests: HL-112

The task adds no `src/` code, so there are no new unit tests (hard rule 4). Item 1 is a run proof. Items 2 to 8 are command proofs. All of them are one shell script, `proofs.sh`, with one helper in this folder:

- `check-docs.mjs <mode> <args>` reads the docs and checks items 1 to 6 and 8. It uses Node built-ins only. It prints what it checks, one `BAD:` line per fault, and exits 1 on any fault. Its `bad` mode runs the bad cases below.

Run it from any folder in the worktree, after you commit the docs:

~~~
git fetch origin
bash .hydraloop/specs/HL-112/proofs.sh
~~~

It prints `item <n>: PASS`, `FAIL - <reason>` or `SKIP - <reason>` for items 1 to 8, then a `bad:` line, a `docs:` line and a `tree:` line. It saves each item's output to `evidence/<n>-<proof>.txt` (`1-run.txt`, `2-command.txt` ... `8-command.txt`) and the bad cases to `evidence/bad-command.txt`. It exits 0 only when every item that ran passed, the bad cases passed (when they ran), neither doc has a change left out of HEAD, and `git status` is as it was found (apart from `evidence/`).

- `ONLY="2 3"` runs those items and skips the rest. A skipped item keeps the evidence file it has.
- `ONLY=bad` runs only the bad cases. With no `ONLY`, the bad cases run after item 8.
- `BASE=<branch>` sets another base (default `main`). Item 8 diffs `origin/<base>...HEAD`.

The script reads `CHANGELOG.md`, `docs/releasing.md`, `package.json`, `planning/package.json` and the file list as committed at HEAD (`git show HEAD:<path>`, `git ls-tree -r --name-only HEAD`). The `docs:` line fails when either doc has a change not in HEAD, since the checks did not see it. It unsets `GITHUB_TOKEN`, `GH_TOKEN`, `NPM_TOKEN`, `NODE_AUTH_TOKEN` and `PLANNING_TOKEN`. It sets `NODE_DISABLE_COMPILE_CACHE=1`. It never calls GitHub or a model. Only item 7's `cd planning && npm ci` uses the npm registry. A trap removes its temp folder on exit.

## Items

| Item | Proof | What runs | Inputs | Expected |
| --- | --- | --- | --- | --- |
| 1 | run | The reader run below, not scripted. Then `check-docs.mjs item1 <report> <HEAD sha> <sha>`, where `<sha>` is `git log -1 --format=%H HEAD -- docs/releasing.md`. | `evidence/1-run-reader.txt` in the worktree. HEAD. | The report exists. It has one `commit: <40-char sha>` line (one sha, it may repeat), and that sha is HEAD or HEAD's last commit of `docs/releasing.md`. Its last non-blank line is exactly `Steps I could not follow: none`. FAIL when the report is missing, when `docs/releasing.md` is not at HEAD, or on any of the above. When the report lists steps, the reason shows them. |
| 2 | command | `check-docs.mjs item2 <CHANGELOG.md>` | `CHANGELOG.md` at HEAD. | Line 1 is exactly `# Changelog`. Outside code, the file has a link (`[text](url)` or `[label]: url`) to exactly `https://keepachangelog.com/en/1.1.0/` and to exactly `https://semver.org/spec/v2.0.0.html`. A URL only in a code span or as a word does not count. Its level-2 headings are exactly one `## [Unreleased]`. Each level-3 heading is one of `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`, case-sensitive. `### Added` is there and has at least one list item before the next heading. The last non-blank line starts `[Unreleased]: https://github.com/son-nguyen-301/HydraLoop/`. A setext heading (text over `---` or `===`) is a fault, since the heading checks would not see it. Headings inside code blocks do not count. |
| 3 | command | `check-docs.mjs item3 <CHANGELOG.md> <file list>` | `CHANGELOG.md` and the file list at HEAD. | Every `HL-<n>` anywhere in the file has `.hydraloop/specs/HL-<n>/` at HEAD. A task named by a bare number after an ID (`HL-101 to 106`, `HL-101-106`, `HL-101, 102`, `HL-101/102`) is a fault: write each ID in full, so this check sees it. Every list item under `### Added` (with its wrapped lines) names at least one `HL-<n>`. |
| 4 | command | `check-docs.mjs item4 <docs/releasing.md>` | `docs/releasing.md` at HEAD. | Every line (prose or code) that holds `npm version` holds `--no-git-tag-version`. The order check reads commands in code only: each line of a code block and each code span, split at `&&`, `\|\|` and `;`. The bump step is the first `npm version` command that has `--no-git-tag-version`. After it, the first place of each of these must come in this order: `CHANGELOG.md` (in a code span, on a code line, or as a link target), a command that starts `npm run pack:check`, one that starts `git tag -a v`, one that starts `git push origin v`, one that starts `npm publish`, and the release step. The release step is a list item whose text holds `publish` (any case), `draft`, `GitHub` and `release`, or a code command `gh release edit ... --draft=false`. A command written only as prose does not count. So mentions before the bump step (such as "the loop never runs `npm publish`") do not count, and the bump must come before the first of the others. |
| 5 | command | `check-docs.mjs item5 <docs/releasing.md>` | `docs/releasing.md` at HEAD. | Prose (outside code blocks) is split into paragraphs (a blank line, heading, code block or list item ends one) and then into sentences at `.`, `!` or `?` before a space. One sentence holds `loop` and `never` as words, `push`/`pushes` and `tag`/`tags`, `publish`/`publishes` and `release`/`releases`, and `npm`. "HydraLoop never" does not count. One sentence holds a code span that starts `runbook:` and `hydraloop.yaml` (code span or link). One sentence holds the code span `version` (or `"version"`) and `package.json` (code span or link). |
| 6 | command | `check-docs.mjs item6 <file list> <package.json> <planning/package.json> <CHANGELOG.md> <docs/releasing.md>` | Both docs, both `package.json` files and the file list at HEAD. | Both files exist. Each relative link (no scheme, not `#...`, no `<`) resolves from the file's own folder (so `docs/releasing.md` links the changelog as `../CHANGELOG.md`) to a file or folder at HEAD. A code span on a prose line is a repo path when it has no space, `<`, `*` or `://`, does not start with `-`, `@` or `#`, is not a bare extension, and either has a `/` and (starts with a top-level name at HEAD, or ends in a file name with a known extension, or ends in `/`), or has no `/` and is a file name (`.md`, `.json`, `.ts`, `.js`, `.mjs`, `.cjs`, `.yaml`, `.yml`, `.txt`, `.sh`) or a dot name. A path with `/` must exist at HEAD (a span with `./` or `../` resolves from the file's folder; others from the repo root). A bare name must be the name of some file or folder at HEAD. `runbook/` and paths under it are allowed (planned, E5). Spans under `dist/`, `node_modules/` and `coverage/` are skipped. So `origin/main`, `hl/112-x` and `v<version>` are not paths. Every `npm run <x>` on any line, code included, names a key of `package.json` `scripts`, or a key of `planning/package.json` `scripts` when `cd planning` comes before it on the same line. No emoji: no code point in U+1F000 to U+1FAFF, U+2600 to U+27BF, U+FE0F, or the other single emoji listed in `check-docs.mjs`. |
| 7 | command | In the worktree: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `sh -c 'cd planning && npm ci && npm run check'`. | The worktree. | Every command exits 0. The script never runs `npm ci` in the worktree root; it fails the item when `node_modules/` is missing. |
| 8 | command | `git diff --name-status origin/main...HEAD`, then `check-docs.mjs item8 <that output>`. | The branch and `origin/main`. | `CHANGELOG.md` and `docs/releasing.md` are both there with status `A`. Every other path is under `.hydraloop/specs/HL-112/` or `.hydraloop/memory/`, not `.hydraloop/memory/archive/`. A rename row (`R100 old new`) checks both paths and is not `A`. |

Items run in order and share nothing but the temp folder and the worktree.

## The bad cases

`check-docs.mjs bad <file list> <package.json> <planning/package.json>` writes a good `CHANGELOG.md`, a good `docs/releasing.md`, a good reader report and a good diff into a temp folder. The file list gets the two docs added, as the PR will have them. The good copies must pass items 1 to 6 and 8, and a report on the doc's last commit (not HEAD) must pass item 1. Then it makes 56 bad copies, one fault each, runs the item that must catch it, and checks the item exits 1 with that fault's own `BAD:` text. A bad copy whose edit changed nothing is a fault too. `proofs.sh` runs it by default and with `ONLY=bad`, and prints `bad: PASS` with the count.

- Item 2: `### Misc`; `### fixed`; a `## [0.1.0] - 2026-12-12` section; a setext level-2 heading; `# Change log`; a blank first line; Keep a Changelog as a word with no link; its URL only in a code span; Semantic Versioning 1.0.0; no `### Added`; `### Added` with no list line; a line after the `[Unreleased]` link; that link to another repo; no `CHANGELOG.md`.
- Item 3: `HL-999` (no spec folder); an Added line with no task ID; `HL-101 to 106`.
- Item 4: `npm version 0.1.0` with no `--no-git-tag-version` in a code block; `npm version` in prose with no flag; `npm run pack:check` after the tag; `npm publish` before the tag push; the `CHANGELOG.md` step before the bump; `git tag -a` only as prose; `git push origin v` only as prose; no `npm publish`; no draft release step; no `docs/releasing.md`.
- Item 5: no never sentence; the sentence without npm; the sentence split in two; "HydraLoop never" in place of "The loop never"; the runbook named without `runbook:`; `runbook:` without `hydraloop.yaml`; version as a word, not `version`.
- Item 6: a link to `../CHANGELOG.mdx`; a link to `CHANGELOG.md` from `docs/` (it points to `docs/CHANGELOG.md`); `` `docs/release.md` ``; `` `scripts/release/` ``; `` `hydraloop.yml` ``; `npm run pack-check`; `npm run check` with no `cd planning`; U+2705 in `docs/releasing.md`; U+1F680 in `CHANGELOG.md`.
- Item 1: no report; no `commit:` line; a commit that is neither HEAD nor the doc's commit; a report that lists a step it could not follow; a note after the `none` line; no `docs/releasing.md` at HEAD.
- Item 8: `M src/cli/version.ts`; `M package.json`; `M CHANGELOG.md`; no `docs/releasing.md`; a file under `.hydraloop/memory/archive/`; `M .hydraloop/specs/HL-111/tests.md`; a rename to `docs/releasing.md`.

The good `docs/releasing.md` copy is in `check-docs.mjs` (`GOOD_RELEASING`). It shows one way to meet items 4 to 6; the builder need not copy it.

## The reader run (item 1)

The reader runs once the doc text is settled (memory `docs/reader-run-last.md`), and again after any later change to `docs/releasing.md`. The build agent starts a fresh agent with the Agent tool. It has read nothing in the repo. Setup, by the build agent, before the reader starts:

1. Make an empty temp folder `$T` outside the worktree.
2. `git init --bare "$T/origin.git"`, then from the worktree `git push "$T/origin.git" HEAD:refs/heads/main`. This is a local push into a temp repo, not to GitHub.
3. `git clone "$T/origin.git" "$T/HydraLoop"`. The clone's `origin` is the local bare repo, and `origin/main` is HEAD of the task branch.
4. Give the reader `$T/HydraLoop` and the brief below. Unset `GITHUB_TOKEN`, `GH_TOKEN`, `NPM_TOKEN`, `NODE_AUTH_TOKEN` and `PLANNING_TOKEN` in its shell.
5. Save its report, as it gives it, to `.hydraloop/specs/HL-112/evidence/1-run-reader.txt`. Delete `$T` after.

The brief, word for word:

> You are a release owner who has never seen this repo. Your clone is at `<$T/HydraLoop>`. Its `origin` is a local bare repo, not GitHub. Follow `docs/releasing.md` alone, step by step, as written, to release the made-up version `0.1.0`. Read `docs/releasing.md` from the clone. Read no other file in the repo for help, apart from the files a step tells you to open or edit. Get no other help.
>
> Do every step you can in the clone: make the branch, bump the version, update `CHANGELOG.md`, run the checks (`npm run pack:check` must print `0.1.0`), commit, and make the tag in the clone. Do not do the steps that need the owner's accounts; note each one as "needs the owner's account" and go on:
>
> - Never run `git push`, not even to the local `origin`. Never add a remote. Never call GitHub (no `gh`, no `curl` or browser to github.com).
> - Never run `npm publish` in any form, not even `npm publish --dry-run`. Never run `npm login`, `npm adduser` or `npm whoami`.
> - Never publish a GitHub release.
> - Pushing the branch, opening a PR, waiting for CI and merging need GitHub. In their place, merge your branch into `main` in the clone with `git switch main && git merge --no-ff <your branch>`, say so, and go on from the doc's tag step on that merge commit.
>
> You may use the npm registry for `npm ci`. If a step is unclear, fails, or a command does not do what the doc says, note it and go on where you can.
>
> Report, as plain text:
>
> 1. Each step of the doc, with the commands you ran and their exit codes, and what each did (for `npm run pack:check`, the version it printed; for the tag, `git tag -n1 v0.1.0` and `git rev-parse v0.1.0^{commit}`).
> 2. `node: <node -v>` and `npm: <npm -v>`.
> 3. `commit: <the 40-char sha of origin/main in your clone before you changed anything>`. This is the commit you read.
> 4. Any notes that did not stop you.
> 5. Last line: `Steps I could not follow: none`, or `Steps I could not follow:` followed by one line per step you could not follow, or whose command did not do what the doc says, and why. A step you stopped at because it needs the owner's account is not a step you could not follow, as long as the doc says it is the owner's step. Write nothing after this part.

The script checks only the commit and the last line. The build agent reads the rest: that the reader ran `npm run pack:check` and it printed `0.1.0`, that it made the tag, and that it ran no `git push` and no `npm publish`. Before deleting `$T`, the build agent checks that `$T/origin.git` still has only `main` at the commit it pushed and no tag (`git -C "$T/origin.git" show-ref`). A report that breaks the brief is not used; run a fresh reader. The steps that need Son's accounts (push the tag to GitHub, `npm publish`, publish the release) are a live check by Son at the first real release.

## Before the build

Run on 2026-12-12 at commit `a4b3b1c` (spec and plan only), with `proofs.sh` and `check-docs.mjs` in the worktree, not yet committed. Neither doc exists. Node v22.23.5, npm 10.9.9. 35 s. The script exited 1.

~~~
item 1: FAIL - the reader report evidence/1-run-reader.txt not found
item 2: FAIL - CHANGELOG.md not found on the branch
item 3: FAIL - CHANGELOG.md not found on the branch
item 4: FAIL - docs/releasing.md not found on the branch
item 5: FAIL - docs/releasing.md not found on the branch
item 6: FAIL - CHANGELOG.md not found on the branch (and 1 more, see .hydraloop/specs/HL-112/evidence/6-command.txt)
item 7: PASS
item 8: FAIL - the diff does not add CHANGELOG.md (and 1 more, see .hydraloop/specs/HL-112/evidence/8-command.txt)
bad: PASS - 56 bad copies each fail with their fault; the good copies pass
docs: PASS (CHANGELOG.md and docs/releasing.md match HEAD)
tree: PASS (unchanged apart from evidence/)
~~~

Items 1 to 6 and 8 fail: there is no reader report, no `CHANGELOG.md` and no `docs/releasing.md`. Item 6's second fault is the missing `docs/releasing.md`; item 8's is that the diff does not add `docs/releasing.md`. Item 8's diff so far holds only `.hydraloop/specs/HL-112/` files, all allowed. Item 7 passes: lint, typecheck, test (84 files, 7360 tests), build, and the planning `npm ci` and check all exit 0. It guards that the task breaks none of them. The bad cases pass: the good copies pass every item and each of the 56 bad copies fails with its own fault.

The evidence of this run is not committed.

## Memory

- Applied: `docs/word-checks-need-a-name-match.md`. Each check matches the name the way the doc must write it: commands in code, links as link targets, headings exact and case-sensitive, `runbook:` and `version` as code spans. The bad cases hold a word with the same text but not the name (`git tag -a` as prose, a URL in a code span, "HydraLoop never").
- Applied: `docs/reader-run-last.md`. The reader runs after the last doc change; the report must name HEAD or the doc's last commit.
- Applied: `shape/diff-scope-allows-memory.md`. Item 8 allows `.hydraloop/memory/`, not `archive/`.
- Applied: `npm/tmpdir-compile-cache.md`. The script sets `NODE_DISABLE_COMPILE_CACHE=1`. No item proves a temp folder is empty, so it only keeps npm out of `TMPDIR`.
- Applied: `review/parallel-reviewers-one-worktree.md`. The script never runs `npm ci` in the worktree root. Item 7 runs `npm ci` in `planning/` because the spec says so; a reviewer that shares the worktree runs `ONLY="1 2 3 4 5 6 8"` instead.
- Read, not applied: `npm/npx-no-swallows-name.md`. The script calls no tool through `npx`.
- Read, not applied: `docs/draft-decisions-from-plan.md`, `docs/rule-needs-a-decision.md`, `docs/fix-reader-findings-by-cutting.md`. They are about what the docs say, which the builder writes.

## Approved test files

Approved by a fresh test spec reviewer (round 1, approve) in run 20261212-0742-5d9d.

| File | git hash-object |
| --- | --- |
| `.hydraloop/specs/HL-112/tests.md` | `6b54bf0210ef184fbe100998143b6e8456f4220d` |
| `.hydraloop/specs/HL-112/proofs.sh` | `682d316df2199e3abf7bcd63ab3976725977ee7c` |
| `.hydraloop/specs/HL-112/check-docs.mjs` | `dd9df53d70bfeb9fb86d83521fd0be89e9c2ad85` |

The `tests.md` hash is of the file as approved, before this section.
