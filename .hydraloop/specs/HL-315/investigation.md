# HL-315 investigation

Task HL-315 - Smoke script against a real test repo (issue #63). Story 3.4 (#59), epic E03 (#44), Sprint 2.

## What exists today

- `src/core/github/client.ts`: the `GitHubClient` interface and `createClient({ repo }, options)`. Its read calls: `whoAmI`, `listIssues`, `getIssue`, `listRepoLabels`, `listPullRequests`, `getPullRequest`, `listComments`, `listBlockedBy`, `freshBlockers`, `getCiState`, `listMilestones`, `currentMilestone`. Every other call writes.
- `src/core/github/rest-client.ts`: the real client, over `request` and `paginate` in `src/core/github/request.ts` (`MAX_PAGES` 1000).
- `src/core/github/token.ts`: the token comes from `GITHUB_TOKEN`, `GH_TOKEN`, then `gh auth token`.
- `src/core/one-line.ts`: `oneLine(text)`, the shared fold to one line (D-041). Not in the core barrel.
- `test/support/fake-github.ts`: `FakeGitHub`, an in-memory `GitHubClient` that logs every write call in `writes`.
- `scripts/` holds `build-schema.mjs` and `pack-check.sh`. No TypeScript runs from `scripts/` today. `tsconfig.json` builds only `src/`; `tsconfig.test.json` covers `src/`, `test/` and `vitest.config.ts`. ESLint's type-checked rules need every `.ts` file in `tsconfig.test.json`.
- No TypeScript runner is installed. Node 20 cannot run `.ts`. Node 22.18+ strips types, but not `.js` import paths that point at `.ts` files, which `src/` uses.

## Found while investigating

In this cloud session Node's `fetch` does not use `HTTPS_PROXY`. A direct GET of `https://api.github.com/repos/son-nguyen-301/HydraLoop` with `GITHUB_TOKEN` gives 401. With `NODE_USE_ENV_PROXY=1` (Node 22.21 or newer) the same GET gives 200. So the real client reaches GitHub from a cloud session only with that env set. The smoke script must say so, and the core will need it too (triage).

## What the issue asks

`scripts/smoke-github.ts`: run the read calls (issues, labels, PRs, comments, CI state, blocked-by, milestones) against `--repo`, one line per call. Only read calls. An npm script `smoke:github`. Proof: a run from a cloud session prints ok for every call.

## Depth

small. The issue has `size:small`. One area (a dev script), no new core module, no decision change. One new dev dependency (`tsx`) to run the script, which is a new choice, so it gets a draft decision.

## Test repo

`son-nguyen-301/HydraLoop` itself. The script only reads, and the runner must not touch another repo.

## Open questions

None that block. The proxy gap in the core goes to a backlog issue.
