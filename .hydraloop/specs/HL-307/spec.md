# Spec: HL-307 Label calls and ensureLabels

## Goal

The real GitHub client (`RestGitHubClient` in `src/core/github/rest-client.ts`) makes the four label calls of the `GitHubClient` interface through `request` and `paginate`. The HydraLoop label set lives in one file, `src/core/github/labels.ts`. `ensureLabels` lists the repo labels once, creates only the missing ones, and never changes a label that is there. `removeLabel` treats a 404 as done.

## In scope

- `addLabels`, `removeLabel`, `listRepoLabels` and `ensureLabels` in `rest-client.ts`, and one function that maps a REST label answer to `Label`.
- `src/core/github/labels.ts` with `HYDRALOOP_LABELS`, and its export from the core barrel (`src/core/index.ts`).
- The approved HL-305 tests in `test/core/github/client.test.ts` that expect the label calls to reject with "not built yet". They go away: this task builds the calls, so "not built yet" is no longer true for any call. The other tests in that file stay as they are.
- The doc comments of `client.ts` and `types.ts` that name HL-307, and the header comment of `rest-client.ts`.
- The client line in `docs/architecture.md`.
- Draft decisions in `decisions.md`.

## Out of scope

- A command that calls `ensureLabels` (`hydraloop init` and setup are later epics).
- Changing a label's color or description, deleting a label, or `area:` and `release:` labels (they are per repo).
- The HL-306 review notes in backlog #451 (a Proxy argument and a detached call on the issue calls). The new `ensureLabels` checks follow memory `github/fixed-errors-cover-proxy-traps.md` on their own.
- The fake GitHub (HL-316). Tests use a fake `fetch`.

## Behaviour

`P` is `/repos/<owner>/<name>`, from `client.repo` as it is. `opts` is the request options the client passes on (the own `fetch`, `sleep`, `now`, `token`, `log` it keeps; never `login`), as in D-058. Every call is async: a wrong argument rejects the promise; no call throws before it returns its promise. A `TypeError` message is fixed and never holds the value. No call reads the token or sends anything before every check passes. Checks run left to right; the first failure wins.

A **number** is a safe integer of 1 or more. A **label name** is a string of 1 or more characters.

### addLabels(number, names)

1. `number` is a number. Else `TypeError` `addLabels: number must be a whole number of 1 or more`.
2. `names` is an array whose every item is a label name, read by index `0` to `length - 1` once, the same way as `createIssue` reads `labels` (commas allowed). A step that throws (the array check, the length, an item) fails. Else `addLabels: names must be a list of label names`.
3. An empty list: resolves `undefined`. Nothing is sent and no token is read.
4. `request('POST', P/issues/<number>/labels, { labels: <names read> }, { ...opts, idempotent: true })`. Adding a label that is there already is a no-op on GitHub, so the POST may be retried on a 5xx or a network error (D-053).
5. Resolves `undefined`. The answer is not read. The same path works for a PR number.

### removeLabel(number, name)

1. `number` is a number. Else `removeLabel: number must be a whole number of 1 or more`.
2. `name` is a label name, is not `.` or `..`, and `encodeURIComponent(name)` does not throw (a lone surrogate throws). Else `removeLabel: name must be a label name, not . or ..`. Reason: a segment `.` or `..` (or its `%2E` form) is a dot segment the URL parser drops, so the DELETE would reach another path.
3. `request('DELETE', P/issues/<number>/labels/<encodeURIComponent(name)>, undefined, opts)`. DELETE may be retried (D-053).
4. Resolves `undefined`. A `GitHubApiError` with `status` 404 also resolves `undefined`: the label was not there (or the issue is not there; GitHub gives the same 404, and the issue asks to treat 404 as fine). Any other error rejects as it is.

### listRepoLabels()

1. Takes no argument; any argument is ignored.
2. `paginate(P/labels, {}, opts)`: every page, `per_page=100`, no other param.
3. Each item goes through the mapping below, with the place `GET P/labels` and status 200. It gives a new plain array of the mapped labels, in GitHub's order.

### The mapping (one function, `toLabel`)

It reads own keys only and gives a frozen `Label` with exactly `name`, `color`, `description`, in that order. Any other key is left out.

| Field | Fits when |
| --- | --- |
| (the answer) | an object, not `null`, not an array |
| `name` | a string |
| `color` | a string |
| `description` | a string; `null` or a missing key gives `''` |

When it does not fit, it throws `GitHubApiError` `GitHub sent a label HydraLoop cannot read for GET <path>.` with `status` 200, `method` `GET`, the path, and `tries: 0`. The message never holds a value from the answer.

### ensureLabels(set)

1. `set` is an array. Each item, in order, is an object (not `null`, not an array). The array check, the length read, each index read and each object check sit in one `try`; a throw fails. Else `ensureLabels: set must be a list of labels`.
2. For each item, after its object check, in the order `name`, `color`, `description`, read through own keys only (an inherited key is not given). The own-key check and the read of one key sit in one `try`; a throw fails that key.
   - `name`: a label name. Else `ensureLabels: each label name must be text that is not empty`.
   - `color`: six hex digits, `/^[0-9a-fA-F]{6}$/`, no `#`. Else `ensureLabels: each label color must be six hex digits with no #`.
   - `description`: a string (`''` allowed). Else `ensureLabels: each label description must be text`.
   The checks run item by item: item 0's three keys, then item 1's object check, and so on. Every item is checked before anything is sent.
3. An empty set: resolves `[]`. Nothing is sent and no token is read.
4. It lists the repo labels once, through the same code as `listRepoLabels` (a module function, not `this.listRepoLabels`, so a replaced method cannot change what counts as there).
5. A name is **there** when a repo label's name, with only A-Z folded to a-z (D-039), is the same text as the set name folded the same way. So `p0` in the repo counts as `P0`. A name with the Kelvin sign (U+212A) does not match one with `k`.
6. For each item in order: when its name is there, or an earlier item of the set had the same folded name, it is skipped. Else `request('POST', P/labels, { name, color, description }, opts)` with the values read in step 2. Not idempotent: a second POST of the same label gets 422, so `request` never sends it twice, and its error says the change may have gone through (D-053). The answer is not read.
7. Resolves a new array of the created names, in set order, spelled as in the set.
8. A label that is there is never sent: no PATCH, no POST. Its color and description stay as the owner set them.
9. A failed list or POST rejects with its own `GitHubApiError`. Labels created before it stay created.

### The label set (`src/core/github/labels.ts`)

`HYDRALOOP_LABELS` is a frozen array of 13 frozen `Label` objects, in this order. The colors and descriptions are the ones this repo has today; `parked` is new.

| name | color | description |
| --- | --- | --- |
| `loop-go` | `1d76db` | Starts the next HydraLoop run |
| `found-by-loop` | `c5def5` | Opened by a HydraLoop run during triage |
| `task` | `fbca04` | One piece of work a run can take from pick to merge |
| `manual` | `e99695` | Needs the owner: a live check or a manual step |
| `P0` | `b60205` | Priority 0: do first |
| `P1` | `d93f0b` | Priority 1: high |
| `P2` | `fbca04` | Priority 2: normal (no priority label counts as P2) |
| `P3` | `0e8a16` | Priority 3: low |
| `pin` | `f9d0c4` | Puts the issue at the top of its priority group |
| `size:small` | `c2e0c6` | One area; no new route, page or migration; no decision change |
| `size:feature` | `bfd4f2` | New behaviour, no new or changed screen |
| `size:full` | `d4c5f9` | A new or changed screen, a migration, a new service or a decision change |
| `parked` | `cfd3d7` | Waits on the owner's answer before the task goes on |

The core barrel exports `HYDRALOOP_LABELS`.

## Acceptance items

Each item names one proof type. All tests use a fake `fetch`, a fake `sleep`, a fixed `now` and a made-up token (`test-token-1`); none calls GitHub.

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/github/labels.test.ts`: `ensureLabels`. With repo labels `task` (color `000000`, edited), `p0` and `loop-go` over two pages, and a set of `task`, `P0`, `P1`, `pin`, it sends one GET chain of `/repos/o/r/labels` (two pages, `per_page=100`), then one POST `/repos/o/r/labels` each for `P1` and `pin` with body `{"name","color","description"}` exactly as in the set, and nothing else: no PATCH, no POST for `task` or `P0`. It resolves `['P1', 'pin']`. A set with the same name twice (`pin`, `PIN`) creates it once. A name with the Kelvin sign is not matched by a repo label with `k`. An empty set sends nothing, reads no token and resolves `[]`. A 502 on a POST is sent once, rejects with `GitHubApiError` whose message says the change may have gone through, and a label created before it is not sent again. |
| 2 | test | `labels.test.ts`: `ensureLabels` argument checks. Each rejects with its fixed `TypeError` that does not hold the value, before the token is read: `set` not an array (`null`, an object, a string); an item `null`, an array or a string; a name `''` or a number; a color `#1d76db`, `1d76d`, `1d76dg`, `1D76DB0`; a description `null` or missing; an inherited name (`Object.create({ name: 'x' })`); a getter that throws on `name`; a Proxy item whose `getOwnPropertyDescriptor` trap throws; a revoked Proxy as `set` and as an item; a Proxy `set` whose `length` getter throws. The first failure wins: `[{ name: '', color: 'x' }]` gives the name message; `[{ name: 'a', color: 'x', description: '' }, null]` gives the color message. A bad last item sends nothing. Upper-case hex `1D76DB` is taken. |
| 3 | test | `labels.test.ts`: `listRepoLabels` sends `GET /repos/o/r/labels` with `per_page=100` and nothing else, follows a `next` link, and gives frozen `{ name, color, description }` items in order, extra keys left out, `description` `null` or missing giving `''`. Each misfit (an item not an object, `null` or an array; `name`, `color` or `description` of the wrong kind; a `name` only under a `__proto__` key from `JSON.parse`) rejects with `GitHubApiError` `GitHub sent a label HydraLoop cannot read for GET /repos/o/r/labels.`, status 200, `tries: 0`, no value from the answer. |
| 4 | test | `labels.test.ts`: `addLabels(7, ['task', 'P0'])` sends one `POST /repos/o/r/issues/7/labels` with body `{"labels":["task","P0"]}` and resolves `undefined`; a name with a comma is sent as it is. A 502 then a 200 sends the POST twice (it is idempotent) and resolves. An empty list sends nothing and reads no token. A bad number (0, 1.5, `'7'`, `null`) or names (not an array, an empty name, a number item, a Proxy whose trap throws) rejects with its fixed `TypeError` before the token is read. |
| 5 | test | `labels.test.ts`: `removeLabel(7, 'size:small')` sends one `DELETE /repos/o/r/issues/7/labels/size%3Asmall` with no body and resolves `undefined`; `a b/c` is sent as `a%20b%2Fc`. A 404 resolves `undefined`. A 403 (no rate-limit headers) rejects with `GitHubApiError` status 403. A bad number, or a name `''`, `.`, `..`, a lone surrogate `'\uD800'` or a number, rejects with its fixed `TypeError` before the token is read. The name `...` is taken and sent as `...`. |
| 6 | test | `labels.test.ts`: the label calls pass the client's options on: every fetch carries `Authorization: Bearer test-token-1`, and a 503 then a 200 on `listRepoLabels` waits 2000 ms through the fake `sleep`. |
| 7 | test | `labels.test.ts`: `HYDRALOOP_LABELS` is the frozen list of the 13 labels in the table, in order, each frozen with exactly `name`, `color`, `description`; each passes the `ensureLabels` checks; no two names are the same with A-Z folded; each description is 100 characters or less (GitHub's limit). The core barrel exports the same array. |
| 8 | test | `test/core/github/client.test.ts` (changed): no test expects a "not built yet" rejection; the test that the client has the 9 calls and every other HL-305 test still pass unchanged. |
| 9 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` all pass. |
| 10 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/github/rest-client.ts`, `src/core/github/labels.ts`, `src/core/github/client.ts`, `src/core/github/types.ts`, `src/core/index.ts`, `test/core/github/labels.test.ts`, `test/core/github/client.test.ts`, `docs/architecture.md`, files under `.hydraloop/specs/HL-307/`, and files under `.hydraloop/memory/` (not `archive/`). |
| 11 | command | `grep -rniE "graphql" src/core/github/rest-client.ts src/core/github/labels.ts` prints nothing, and `grep -rn "not built yet" src/` prints nothing. |
| 12 | command | `grep -n "rest-client.ts" docs/architecture.md` prints the client line, which says the label calls work and names `labels.ts`; `grep -c "HL-307" docs/architecture.md` prints `0`. |
| 13 | command | `grep -c "^| D-0NN" .hydraloop/specs/HL-307/decisions.md` prints at least `2`: one row for the label calls and one for the label set. |
