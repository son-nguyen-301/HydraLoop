# Investigation: HL-104 Write the CI workflow

Run 20261129-1114-cbeb. Issue #7, story #6 (1.2 CI pipeline on every pull request), epic #1, Sprint 1.

## What exists today

- `package.json` has the four check scripts: `lint` (`eslint .`), `typecheck` (`tsc -p tsconfig.test.json`), `test` (`vitest run`), `build` (`tsc -p .`). `engines.node` is `>=20`. `package-lock.json` is committed, so `npm ci` works.
- `.nvmrc` says `20`.
- `.github/workflows/` holds two workflows, both owner paths: `planning-sync.yml` (on push to `planning/**`) and `hydraloop-sweep.yml` (cron). Both use `actions/checkout@v4` and `actions/setup-node@v4`, and both ran green on this repo (Actions runs list, 2026-11-28 and 2026-11-29). There is no CI on pull requests yet.
- The base branch is `main`.
- D-005: tests need Node 20.19 or newer (Vite 8). The note from run 20261128-1653-68eb on issue #7 asks for `node-version: 20` (latest 20.x), not a pinned 20.0 to 20.18.
- The note from run 20261128-1640-639a on issue #7: the package was only run on Node 22 so far. The Node 20 job is the first real proof that it works on Node 20.
- D-017: a run is a cloud run when `GITHUB_ACTIONS` is `true`. The config tests pass their env in by hand, so the job's own `GITHUB_ACTIONS=true` should not change them. Checked here: `GITHUB_ACTIONS=true CI=true npm test` passes, 35 files, 2319 tests.
- Today, on Node 22.23.5 and npm 10.9.9 in this sandbox: `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` all pass.

## What the issue asks

Add `.github/workflows/ci.yml`. It runs on `pull_request` and on push to `main`. One job on `ubuntu-latest`, with Node 20 and a matrix entry for Node 22. It uses `actions/checkout` and `actions/setup-node` with npm cache, then runs `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` as separate steps. Permissions: `contents: read`.

Acceptance checks (both `run`): a PR sees the CI check go green; a commit with a lint error on a test branch makes CI fail.

## Depth

small (the `size:small` label). One new file, no `src/` code, no decision change.

`.github/` is a guard path, so review gets a second, security-only reviewer. `ci.yml` is not an owner path (`merge.owner_paths` names only `planning-sync.yml`, `hydraloop-sweep.yml` and `.github/hydraloop/`), so the run may merge it.

## Open questions

- The lint-error proof needs a pull request: a push to a branch other than `main` does not start the workflow. The plan: push one commit with a lint error to this task branch, watch the CI fail on this PR, then push a commit that takes it back out. The squash merge keeps it off `main`. A branch cannot be deleted from here (memory `github/rest-only.md`), so a separate probe branch and PR would stay behind as noise.
- Pushing a file under `.github/workflows/` may need a token with the `workflow` permission. If the push is refused, the run asks Son.
