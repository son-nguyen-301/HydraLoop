# HL-315 spec: smoke script against a real test repo

## Goal

`npm run smoke:github -- --repo <owner/name>` runs every read call of the real GitHub client against that repo and prints one line per call, so a cloud session can prove REST works there.

## In scope

- `scripts/smoke-github.ts`, run by `tsx` through the npm script `smoke:github`.
- `tsx` as a dev dependency (draft decision).
- A row for `smoke:github` in the CONTRIBUTING Scripts table, with the cloud note.

## Out of scope

- `--record` and fixtures (HL-318).
- Any write call. Any change to `src/`.
- Making the core itself use the proxy (backlog issue).

## Behaviour

Arguments are read with `node:util` `parseArgs`, strict, one option `--repo <string>`, no positionals.

Bad arguments (no `--repo`, an empty or blank value, an unknown option, a positional, or a repo that `createClient` refuses) print two lines to stderr and make no call:

```
smoke-github: <reason, one line>
usage: npm run smoke:github -- --repo <owner/name>
```

Exit code 2.

Proxy note: when `HTTPS_PROXY` or `https_proxy` is set and not blank, and `NODE_USE_ENV_PROXY` is not exactly `1`, the script first prints to stderr:

```
smoke-github: note: HTTPS_PROXY is set but NODE_USE_ENV_PROXY is not 1, so fetch does not use the proxy. Run with NODE_USE_ENV_PROXY=1 (Node 22.21 or newer).
```

It then goes on. With good arguments it builds the client with `createClient({ repo })` and makes these calls, in this order, one stdout line each:

| # | Call | ok line |
| --- | --- | --- |
| 1 | `whoAmI()` | `ok   whoAmI: <login>` |
| 2 | `listRepoLabels()` | `ok   listRepoLabels: <n> labels` |
| 3 | `listIssues()` | `ok   listIssues: <n> open issues` |
| 4 | `getIssue(I)` | `ok   getIssue: #<I>` |
| 5 | `listComments(I)` | `ok   listComments: <n> comments on #<I>` |
| 6 | `listBlockedBy(I)` | `ok   listBlockedBy: <n> blockers of #<I>` |
| 7 | `freshBlockers(I)` | `ok   freshBlockers: <n> open blockers of #<I>` |
| 8 | `listPullRequests({ state: 'all' })` | `ok   listPullRequests: <n> pull requests` |
| 9 | `getPullRequest(P)` | `ok   getPullRequest: #<P>` |
| 10 | `getCiState(S)` | `ok   getCiState: <state> for <first 7 of S>` |
| 11 | `listMilestones()` | `ok   listMilestones: <n> open milestones` |
| 12 | `currentMilestone()` | `ok   currentMilestone: <title>`, or `ok   currentMilestone: none` |

- I is the number of the first issue `listIssues()` gives. P is the number and S the `head_sha` of the first PR `listPullRequests({ state: 'all' })` gives.
- When call 3 fails, calls 4 to 7 print `skip <call>: needs listIssues`. When it gives no issue, they print `skip <call>: no open issue`. The same for calls 9 and 10 with call 8: `skip <call>: needs listPullRequests` or `skip <call>: no pull request`.
- A call that rejects prints `fail <call>: <message>`, where the message is the error's message (through `toHydraError`) made one line with `oneLine`. The run goes on to the next call.
- The login and the milestone title are printed through `oneLine` too.
- The prefix is `ok   ` (ok and 3 spaces), `fail ` (fail and 1 space) or `skip ` (skip and 1 space), so the call names line up.
- The last stdout line is `<a> ok, <b> failed, <c> skipped`.
- Exit code 0 when no call failed, else 1. Skips do not fail.
- The script never makes a write call.
- An unexpected throw outside a call prints `smoke-github: <message, one line>` to stderr, exit code 1.
- Nothing prints the token.

## Acceptance items

| # | Item | Proof |
| --- | --- | --- |
| 1 | With a fake client that answers every call, the 12 lines and the count line come out in order, exactly as the table says, exit code 0, and the fake logs no write. | test |
| 2 | A call that rejects prints its `fail` line with the message made one line (a message with LF, CR and ESC), the run goes on, the count line counts it, exit code 1. A thrown non-Error still prints one line. | test |
| 3 | No open issue: calls 4 to 7 print `skip ...: no open issue`. `listIssues` fails: they print `skip ...: needs listIssues`. The same for calls 9 and 10 with PRs. Skips alone give exit code 0. | test |
| 4 | Bad arguments (each case in Behaviour) print the two stderr lines, make no GitHub call, exit code 2. A repo that `createClient` refuses means `makeClient` is called once and throws; every other case makes no client. | test |
| 5 | The proxy note prints when `HTTPS_PROXY` or `https_proxy` is set and `NODE_USE_ENV_PROXY` is not `1`; it does not print when the proxy env is unset or blank, or when `NODE_USE_ENV_PROXY=1`. | test |
| 6 | `currentMilestone` with no current milestone prints `none`; a login or title with a line break prints on one line. | test |
| 7 | `NODE_USE_ENV_PROXY=1 npm run smoke:github -- --repo son-nguyen-301/HydraLoop` from this cloud session prints `ok` for all 12 calls, `12 ok, 0 failed, 0 skipped`, exit 0. | run |
| 8 | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` pass, and `npm run typecheck` covers `scripts/smoke-github.ts` (a type error put in it on purpose fails typecheck). | command |
| 9 | `package.json` has `"smoke:github": "tsx scripts/smoke-github.ts"` and `tsx` `~4.23.15` in `devDependencies`; a plain `npm ci` works on the new lockfile; CONTRIBUTING lists `smoke:github`. | command |
| 10 | The diff touches only `scripts/smoke-github.ts`, `test/scripts/`, `package.json`, `package-lock.json`, `CONTRIBUTING.md`, `.hydraloop/specs/HL-315/` and `.hydraloop/memory/` (not `archive/`). Nothing in `src/`. | command |
