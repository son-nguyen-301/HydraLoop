# Investigation: HL-305 Define the GitHubClient interface and the Issue type

Issue #51. Story #50 (3.2 Issues and labels). Epic #44 (E3 GitHub REST layer). Sprint 2. P0, `size:small`. Needs #47 (HL-302), closed.

## What exists today

- `src/core/github/token.ts` (HL-301): `getToken()` (D-051).
- `src/core/github/request.ts` (HL-302, HL-303): `request(method, path, body?, options?)` and `paginate(path, params?, options?)`, the only way the core calls GitHub (D-052 to D-055). `RequestOptions` holds `fetch`, `sleep`, `now`, `token`, `log` and `idempotent`; `PaginateOptions` holds the first five plus `limit`.
- `src/core/index.ts` re-exports `token.js` and `request.js`. Nothing else under `src/core/github/`.
- `src/core/config/schema.ts`: `RepoConfig`, whose `repo` is `owner/name`, checked by `repoName` in `src/core/config/kinds.ts` (a part made only of dots is refused).
- `src/core/markers/query.ts`: `MarkerComment` is `{ author, created_at, body }` (D-039). The marker queries read comments in that shape.
- `src/core/errors.ts`: `HydraError` with the codes of D-008; `INTERNAL` is 22.
- No GitHubClient, no typed GitHub data, no fake. Nothing calls `request` yet.

## What the issue asks

Write the `GitHubClient` interface every command uses, and the plain types it returns: `Issue`, `PullRequest`, `Comment`, `Label`, `Milestone`, `CheckState`. The real client and the fake both implement it. Start with the issue and label calls; later stories add theirs. Files: `src/core/github/types.ts` (types, only fields the core uses) and `src/core/github/client.ts` (the interface and a `createClient(config)` factory). Proof: `npm run typecheck` passes with the interface and an empty real client.

## Later tasks that build on it (E03)

- HL-306: `listIssues({ state, labels, milestone })`, `getIssue(n)`, `createIssue({ title, body, labels, milestone })`, `updateIssue(n, fields)` with a force flag for the body guard, `closeIssue(n, reason)`, in `src/core/github/rest-client.ts`. Keeps the author login.
- HL-307: `addLabels(n, names)`, `removeLabel(n, name)`, `listRepoLabels()`, `ensureLabels(set)`, in the REST client.
- HL-308: `whoAmI()`. HL-309: PR calls. HL-310: comment calls; comments carry author, `created_at`, `updated_at` and body, "ready for the marker queries". HL-311: `getCiState(sha)` gives pending, success, failure or none, plus the failed check names. HL-312, HL-313: blocked-by calls and `totalBlockedBy` on the Issue type. HL-314: milestone calls. HL-316: `FakeGitHub implements GitHubClient`.

HL-306 says "add the calls to `src/core/github/rest-client.ts`", so the empty real client goes in that file now.

## Depth

Small. The issue has `size:small`. But it defines new data types and a new interface, so it gets a design stage with a fresh reviewer (LOOP.md section 7: "when data or an API changes"). Spec and plan are self-checked; a tester writes the tests.

## Open questions, settled in the design

- Field names: the marker queries take `created_at` (D-039), and HL-310 asks for comments ready for them. So the types keep GitHub's snake_case names. HL-313's `totalBlockedBy` becomes `total_blocked_by` when that task adds it.
- "An empty real client": a `RestGitHubClient` whose calls each reject with `HydraError` `INTERNAL` that names the task that builds it. No call reaches GitHub until that task lands.
- `createClient(config)` takes anything with a `repo` (a full `RepoConfig` works) and the request options, so tests pass fakes. It checks `repo` with the config rule and reads no token.
- Hard rule 4: the factory and the stub calls are code in `src/`, so they get tests besides the typecheck proof.
