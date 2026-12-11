# Spec: HL-305 Define the GitHubClient interface and the Issue type

Depth: small, with a design stage. Spec and plan are self-checked (LOOP.md section 8). The design is in [design.md](design.md) and was approved in round 3.

## Goal

The core has one interface for its GitHub calls, the plain data types those calls give, and a checked factory that builds the real client. The real client is empty for now: every call fails with `INTERNAL` and names the task that builds it.

## In scope

- `src/core/github/types.ts`: `IssueState`, `CloseReason`, `Label`, `Issue`, `PullRequest`, `Comment`, `Milestone`, `CiStatus`, `CheckState`, with exactly the fields and types in design.md "The data". Types only: the file emits no code.
- `src/core/github/client.ts`: `RepoRef`, `IssueListState`, `IssueQuery`, `NewIssue`, `IssueFields`, `UpdateIssueOptions`, `ClientOptions`, `GitHubClient` and `createClient`, as design.md "The interface" says.
- `src/core/github/rest-client.ts`: `RestGitHubClient implements GitHubClient`, the empty real client, as design.md "The empty real client" says.
- `src/core/index.ts`: re-exports `./github/types.js` and `./github/client.js`, not `./github/rest-client.js`.
- `docs/architecture.md`: a "Core" line for the client and its types, and the "Planned" edit in design.md "What changes for other modules".
- Tests in `test/core/github/`.
- The draft decisions in `decisions.md`.

### createClient(config, options?)

In this order. Each failure is a `TypeError` whose message is exactly the fixed message below, so it never echoes the value given. "An object" means `typeof` is `'object'`: a function is refused like a string. A failure reads no token and calls no `fetch`.

1. `config` is an object, not `null` and not an array, with an own `repo` (`Object.hasOwn`) that passes `repoName` from `src/core/config/kinds.ts`. Else `createClient: config.repo must be owner/name`.
2. `options` is `undefined`, or an object that is not `null` and not an array. Else `createClient: options must be an object`.
3. When `options` has an own `login` that is not `undefined`, it is a string of 1 to 100 characters, each U+0021 to U+007E. Else `createClient: options.login must be a GitHub login`.

Then it gives a new `RestGitHubClient` where:

- `repo` is `{ owner, name }`, split at the `/`, case kept, frozen.
- `options` is a new frozen object (not the one given) with only the own keys of `options` among `fetch`, `sleep`, `now`, `token`, `log` and `login` whose value is not `undefined`. Each kept value is the very value given (same function, same string). Any other key (such as `idempotent`) is left out. With no `options`, it is a frozen empty object.
- Building it reads no token, calls no `fetch`, calls no option and logs nothing.

### The empty real client

Each of the 9 calls returns a promise that rejects with a `HydraError` whose `code` is `INTERNAL` and whose message is `GitHubClient.<call> is not built yet (<task>).`:

| Call | Task |
| --- | --- |
| `listIssues` | HL-306 |
| `getIssue` | HL-306 |
| `createIssue` | HL-306 |
| `updateIssue` | HL-306 |
| `closeIssue` | HL-306 |
| `addLabels` | HL-307 |
| `removeLabel` | HL-307 |
| `listRepoLabels` | HL-307 |
| `ensureLabels` | HL-307 |

A call never throws before it returns its promise, whatever its arguments, and also when called detached from its client (`const f = client.getIssue; f(1)`). It reads no token, calls no `fetch` and calls no option.

## Out of scope

- Any real GitHub call (HL-306, HL-307 and later).
- The body guard itself (HL-306), `whoAmI` (HL-308), the fake (HL-316).
- Calls for pull requests, comments, checks, blocked-by links and milestones (stories 3.3 and 3.4).

## Acceptance items

| # | Item | Proof |
| --- | --- | --- |
| 1 | `npm run typecheck` passes with the interface and the empty real client. (The issue's check.) | command: `npm run typecheck` exits 0 |
| 2 | The types in `types.ts` have the fields and types of design.md, and the core barrel re-exports them and the `client.ts` types. A test file builds a value of each type and checks, at type level, that a `Comment` is assignable to `MarkerComment` and that `RestGitHubClient` and the result of `createClient` are `GitHubClient`. | test |
| 3 | `createClient` checks `config` as step 1 says: refuses `null`, `undefined`, an array, a string, an object with no `repo`, an inherited `repo`, and a bad `repo` (`''`, `'a'`, `'a/b/c'`, `' a/b'`, `'a/b '`, `'a/b\nc'`, `'./b'`, `'../b'`, `'a/.'`, `'a/..'`, a number). A function with an own `repo: 'a/b'` is refused too. The message is exactly the fixed one. | test |
| 4 | `createClient` checks `options` as steps 2 and 3 say: refuses `null`, an array, a string; refuses a `login` of `''`, 101 characters, one with a space, a tab, a line break or a non-ASCII character, and a number. Takes `undefined`, `{}`, a `login` of 1 and of 100 visible ASCII characters, and an own `login: undefined`. A function as `options` is refused. The messages are exactly the fixed ones. | test |
| 5 | `createClient` gives a `RestGitHubClient` with the frozen `repo` split as given (case kept, `my.org/re-po_1` works), and a frozen `options` copy with only the six own keys, none `undefined`; an inherited key and `idempotent` are left out; the copy is not the object given; each kept value is the very value given. | test |
| 6 | Building a client and calling each of the 9 calls reads no token and calls no `fetch` and no other option (spies on `token`, `fetch`, `sleep`, `now` and `log.debug` are never called). | test |
| 7 | Each of the 9 calls rejects with `HydraError`, code `INTERNAL`, and the message in the table above; it does not throw before returning its promise, also with no arguments or odd ones, and when called detached from its client. | test |
| 8 | The core barrel (`src/core/index.ts`) exports `createClient` and does not export `RestGitHubClient`. | test |
| 9 | `npm run lint`, `npm test`, `npm run build` and `cd planning && npm run check` pass. | command |
| 10 | `docs/architecture.md` has a "Core" line for `src/core/github/client.ts` (with its types and the empty client that rejects with `INTERNAL` until HL-306 and HL-307), and the "Planned" line says "the GitHub calls and the fake (E3)" instead of "the GitHub REST client and its fake (E3)". | command: `grep -n` for both lines |
| 11 | `dist/core/github/types.js` holds no runtime code beyond the module frame (types only). | command: `node -e` that imports it and lists no export |
| 12 | The diff against BASE touches only `src/core/github/types.ts`, `src/core/github/client.ts`, `src/core/github/rest-client.ts`, `src/core/index.ts`, `docs/architecture.md`, files under `test/core/github/`, `.hydraloop/specs/HL-305/` and `.hydraloop/memory/` (not `archive/`). | command: `git diff --name-only origin/main...HEAD` |
