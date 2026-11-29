# Spec: HL-104 Write the CI workflow

## Goal

Every pull request, and every push to `main`, runs the same four checks a run uses: lint, typecheck, test and build. It runs on Node 20 and Node 22. A later `hydraloop land` waits for it when `merge.wait_for_ci` is true.

## In scope

- One new file, `.github/workflows/ci.yml`:
  - Triggers: `pull_request` (any base branch), and `push` to `main` only.
  - `permissions: contents: read`, and nothing else.
  - One job, `check`, on `ubuntu-latest`, with a matrix `node: [20, 22]` and `fail-fast: false`, so one Node version failing does not cancel the other. Its name shows the Node version: `check (node 20)`, `check (node 22)`. A `timeout-minutes`, like the other workflows.
  - Steps: `actions/checkout@v4`; `actions/setup-node@v4` with `node-version: ${{ matrix.node }}` and `cache: npm`; then `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, each its own step, in that order.
  - Node 20 is the bare major `20`, so setup-node picks the latest 20.x (Vitest needs 20.19 or newer, D-005).
  - A short header comment that says what it runs.
- The spec folder for HL-104.

## Out of scope

- The `planning/` check. Son's `planning-sync.yml` runs it on push to `planning/`.
- Branch protection or required checks. That is a repo setting (hard rule 5); Son owns it.
- Changes to `planning-sync.yml`, `hydraloop-sweep.yml` or `.github/hydraloop/` (owner paths).
- Coverage upload, caches beyond npm, other operating systems.
- Teaching `hydraloop land` to wait for CI (a later task).

## Acceptance items

| # | Proof | Item |
| --- | --- | --- |
| 1 | run | On this PR, the `CI` workflow runs for the head commit, and both `check (node 20)` and `check (node 22)` finish with `success`. Evidence: the check runs read with `gh api` REST. (issue check 1, story: a PR to main runs CI) |
| 2 | run | A commit with a lint error, pushed to this task branch, makes both checks finish with `failure`. The next commit takes the error back out, and both checks go back to `success`. Evidence: the check runs of both commits. (issue check 2, story: the workflow fails when a check fails) |
| 3 | command | The workflow file has the shape in scope. A script parses it with the `yaml` package and checks: the triggers are exactly `pull_request` and `push` with `branches: [main]`; `permissions` is exactly `{contents: read}` at the top and no job sets its own; one job on `ubuntu-latest` with matrix node `[20, 22]` and `fail-fast: false`; the steps are checkout, setup-node (node from the matrix, `cache: npm`), then the five npm commands, one per step, in order; no step has `continue-on-error` or an `if:`; the file names no `secrets.` and no `pull_request_target`. A broken copy of the file (a step dropped, a write permission added) makes the script fail. |
| 4 | command | The other checks still pass locally: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `cd planning && npm ci && npm run check`. |
| 5 | command | The PR diff touches only `.github/workflows/ci.yml` and files under `.hydraloop/specs/HL-104/`. No owner path, no `src/`, no `planning/`. |
