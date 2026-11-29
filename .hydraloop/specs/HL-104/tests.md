# Tests: HL-104

The task adds no `src/` code, so there are no new unit tests (hard rule 4). Items 1 and 2 are run proofs. Items 3 to 5 are command proofs. All five are one shell script, `proofs.sh`, with three small helpers in this folder:

- `check-ci.mjs <file>` parses a workflow file with the `yaml` package (root `node_modules`) and checks its shape.
- `mutate-ci.mjs <file> <dir>` writes a control copy and 18 broken copies of the file.
- `check-runs.mjs` reads the REST answers that `proofs.sh` saved. It makes no network call.

Run it from any folder in the worktree:

~~~
git fetch origin
GREEN_SHA=<head sha> PROBE_SHA=<lint error sha> FIXED_SHA=<fix sha> \
  bash .hydraloop/specs/HL-104/proofs.sh
~~~

It prints `item <n>: PASS`, `FAIL - <reason>` or `SKIP - <reason>` for each item, then a `tree:` line and a `token:` line. It saves each item's full output to `evidence/<n>-<proof>.txt` (`1-run.txt`, `2-run.txt`, `3-command.txt`, `4-command.txt`, `5-command.txt`). It exits 0 only when every item that ran passed and both end lines pass. An item whose SHA is not set is a SKIP, never a PASS. The script does not fetch: each SHA and `origin/main` must be in the local git. `BASE=<branch>` sets another base.

Tokens: `gh` needs one for items 1 and 2. The script copies `GH_TOKEN` (or `GITHUB_TOKEN`) into a shell variable that is not exported, then unsets `GITHUB_TOKEN`, `GH_TOKEN`, `PLANNING_TOKEN`, `NPM_TOKEN` and `NODE_AUTH_TOKEN`. Only the `gh api` call gets the token, in its own env. The evidence holds the REST path and a summary of the answer, never the env. At the end the script greps the evidence for the token; a file that holds it is removed and the `token:` line fails.

GitHub access is `gh api -X GET` on REST paths only. No GraphQL, no `gh pr`, no `gh run` (memory `github/rest-only.md`). Network: two REST reads per SHA (check runs and workflow runs), plus one job read per failed check, plus `npm ci` only if `node_modules/` or `planning/node_modules/` is missing.

The script leaves the tree as it found it. It writes only to `evidence/` and to a temp folder that a trap removes on `EXIT`, `INT` and `TERM`. At the end it compares `git status --porcelain --untracked-files=all` (without `evidence/`) with the state it found. `npm run build` leaves `dist/`, which git ignores.

| Item | Proof | What runs | Inputs | Expected |
| --- | --- | --- | --- | --- |
| 1 | run | `gh api repos/son-nguyen-301/HydraLoop/commits/<sha>/check-runs?per_page=100` and `gh api repos/son-nguyen-301/HydraLoop/actions/runs?head_sha=<sha>&per_page=100`, read by `check-runs.mjs runs`. Git checks on the SHA. | `GREEN_SHA`: the PR head commit. | The SHA is in the local git. It is HEAD, or an ancestor of HEAD and every later change is under `.hydraloop/specs/HL-104/` (so the green commit has the same workflow and code). Of the check runs whose app is `github-actions`, the newest named exactly `check (node 20)` and the newest named exactly `check (node 22)` are both `completed` with conclusion `success`. Each belongs to the check suite of a workflow run named `CI` with event `pull_request`. Not set: SKIP. |
| 2 | run | The same two reads for each SHA. For each failed check run, `gh api repos/son-nguyen-301/HydraLoop/actions/jobs/<check run id>`, read by `check-runs.mjs lint`. Git checks on both SHAs. | `PROBE_SHA`: the commit with the lint error. `FIXED_SHA`: the commit that takes it out. | `PROBE_SHA` comes before `FIXED_SHA`, and `FIXED_SHA` is HEAD or an ancestor of it. `ci.yml` at `PROBE_SHA` is the same as at HEAD. Every file the probe commit changed is back, at `FIXED_SHA`, to how it was before the probe. At `PROBE_SHA` both checks are `completed` with `failure`, and in each job the first failed step has `lint` in its name and every step before it passed. At `FIXED_SHA` both checks are `completed` with `success`. Both from a `CI` run on `pull_request`, as in item 1. Either SHA not set: SKIP. |
| 3 | command | `node check-ci.mjs .github/workflows/ci.yml`. Then `node mutate-ci.mjs` writes the copies to the temp folder, and `check-ci.mjs` runs on each. | The workflow file. | The file parses as YAML with no errors. The key `on` reads as the string `on`, not `true`. `on` has exactly `pull_request` (no filter, so any base branch) and `push`, and `push` is exactly `{branches: [main]}`. `permissions` is exactly `{contents: read}`, and no job has `permissions`. One job, `check`, on `ubuntu-latest`, with `timeout-minutes` a whole number above 0, `strategy.fail-fast: false`, and a matrix with only `node: [20, 22]`. The job `name` with `${{ matrix.node }}` filled in gives `check (node 20)` and `check (node 22)`. Seven steps: `actions/checkout@v4`; `actions/setup-node@v4` with `node-version: ${{ matrix.node }}` and `cache: npm`; then `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, one per step, in order, each `run` exactly that command. No step and not the job has `continue-on-error` or `if:`. The text has no `secrets.` and no `pull_request_target`. The workflow `name` is `CI` and a comment comes before `jobs:` (from the "In scope" list). The control copy (parsed and written back with no change) passes. Each of the 18 broken copies differs from the control and fails: a step dropped, two steps swapped, `npm run lint \|\| true`, `contents: write`, an extra `pull-requests: write`, a job-level `permissions`, `continue-on-error` on a step, `continue-on-error` on the job, `if: always()` on a step, `fail-fast` removed, matrix `[20]`, `node-version: '20.0'`, no `cache`, `push` with no branch filter, `pull_request` on `main` only, a `pull_request_target` trigger, a step `env` with `${{ secrets.T }}`, `windows-latest`. |
| 4 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `sh -c 'cd planning && npm run check'`. `npm ci` first only where `node_modules/` is missing. | The worktree. | Every command exits 0. |
| 5 | command | `git diff --name-only origin/main...HEAD`. | The branch. | Every path is `.github/workflows/ci.yml` or under `.hydraloop/specs/HL-104/`. |

Items run in order and do not share state, apart from `node_modules/`.

## How the helpers were proved

In a throwaway clone of the branch, a `ci.yml` written to the spec passed item 3: 45 checks, the control passed, and all 18 broken copies failed, each on the fault it carries. Items 4 and 5 passed there too, and the tree and token lines passed.

`check-runs.mjs` was run on made-up REST answers. It passed both checks `success` and both `failure` when that was the wanted result. It failed: one check `success` when `failure` was wanted, a check still `in_progress`, a check from another app, a newer re-run that failed, a missing check, a workflow run from a `push` event, and a workflow run not named `CI`. In lint mode it passed a job whose first failed step is `Run npm run lint`, and failed jobs whose first failed step is `Run npm test` or `Run npm ci`.

The REST shapes were read from this repo's own `Sync planning` run: the check run id is the job id, its `check_suite.id` is the workflow run's `check_suite_id`, `app.slug` is `github-actions`, and `actions/runs?head_sha=` finds the run. Item 1 on that commit failed as it should: no check run named `check (node 20)`.

The clone was deleted. It is not part of this PR.

## Before the build

Run on 2026-11-29 at commit `6eda203` (spec and plan only, no `ci.yml`). Node v22.23.5, npm 10.9.9. No SHA set. The script exited 1.

~~~
item 1: SKIP - GREEN_SHA not set
item 2: SKIP - PROBE_SHA and FIXED_SHA not set
item 3: FAIL - .github/workflows/ci.yml not found
item 4: PASS
item 5: PASS
tree: PASS (unchanged apart from evidence/)
token: PASS (not in evidence/)
~~~

Item 3 fails because there is no workflow file yet. Items 1 and 2 skip: there is no PR head and no probe commit yet. Item 4 passes: nothing has changed, and lint, typecheck, test (35 files, 2319 tests), build and the planning check all exit 0. It guards that the task breaks none of them. Item 5 passes: the branch so far adds only files under `.hydraloop/specs/HL-104/`. It guards that the probe commit and the build stay out of `src/`, `planning/` and the owner paths.

The evidence of this run is not committed.

## Memory

- Applied: `npm/npx-no-swallows-name.md` (scope `.hydraloop/specs/`). The script calls no tool through `npx`; it runs npm scripts and `node` only.
- Applied: `github/rest-only.md` (scope `.github/`). Every GitHub read is `gh api` REST.
- Read, not applied: `config/live-check-own-command.md` (scope `.hydraloop/specs/`). There is no live check.

## Approved test files

Approved by run 20261129-1114-cbeb at small depth (LOOP.md section 8: the code reviewer checks the test spec in review). `git hash-object` of each:

- `.hydraloop/specs/HL-104/proofs.sh` 001dd92961539c38c67ea657b9db467adc2db517
- `.hydraloop/specs/HL-104/check-ci.mjs` a58fcb9196114c023da5f91de4b041d67e0ccfb6
- `.hydraloop/specs/HL-104/check-runs.mjs` 8e5ff953227f6e821c6e991a8de2a1f56e386537
- `.hydraloop/specs/HL-104/mutate-ci.mjs` 4147647ccf67fd457a0d02fa6ce39504366f138a
