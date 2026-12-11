# Spec: HL-306 Issue calls - list, get, create, update, close

## Goal

The real GitHub client (`RestGitHubClient` in `src/core/github/rest-client.ts`) makes the five issue calls of the `GitHubClient` interface through `request` and `paginate`. Every answer becomes an `Issue` through one mapping function. `listIssues` drops pull requests. `updateIssue` never changes the title or body of an issue another user wrote unless the caller passes `force` (hard rule 5, D-056).

## In scope

- `listIssues`, `getIssue`, `createIssue`, `updateIssue` and `closeIssue` in `rest-client.ts`.
- One function that maps a REST issue answer to `Issue`.
- The title and body guard in `updateIssue`.
- The HL-305 review note on #52: `createClient` checks the type of `fetch`, `sleep`, `now`, `token` and `log`, and turns a getter that throws into its fixed `TypeError`.
- The approved HL-305 tests in `test/core/github/client.test.ts` that expect the 5 issue calls to reject with "not built yet". They change so they cover only the 4 label calls (HL-307). Reason: this task builds the issue calls, so "not built yet" is no longer true for them.
- The client line in `docs/architecture.md`.
- Draft decisions in `decisions.md`.

## Out of scope

- The label calls (`addLabels`, `removeLabel`, `listRepoLabels`, `ensureLabels`): HL-307. They keep rejecting with `INTERNAL` naming HL-307.
- Reading the bot login from GitHub (`whoAmI`): HL-308. The login comes only from `options.login`.
- Refusing a PR number in `getIssue`, `updateIssue` or `closeIssue`. GitHub's issue endpoints also take a PR; these calls map what GitHub gives.
- Refusing to close or edit a `manual` issue: a LOOP.md rule for the caller, not the client.
- Sorting. `listIssues` sends no `sort` or `direction` and keeps GitHub's order.
- The fake GitHub (HL-316). Tests use a fake `fetch`.

## Behaviour

Below, `P` is `/repos/<owner>/<name>/issues`, with `owner` and `name` from `client.repo` as they are (they passed `repoName`, so they need no escaping). `opts` is the request options the client passes on: the own `fetch`, `sleep`, `now`, `token` and `log` it keeps from `createClient` (`login` is not passed on). Every call is async: a wrong argument or a refused change rejects the promise; no call throws before it returns its promise.

### Reading arguments

An object argument is read through its own keys only. A key is "given" when it is an own key and its value is not `undefined`. An inherited key is not given. A read that throws (a getter) counts as a wrong value for that key. A `TypeError` message is fixed and never holds the value.

A **number** is a safe integer of 1 or more (`Number.isSafeInteger(n) && n >= 1`). A **label name** is a string with at least one character. A **title** is a string with at least one character that is not white space (`/\S/`). A **body** is any string, `''` included.

An array of label names is read by index, `0` to `length - 1`, once; the array sent to GitHub is built from the values read during the check, never from a second read (no spread, no iterator). Checks run left to right over the arguments, and inside an object in the key order written below. The first failure wins. No call reads the token or sends anything before every check passes.

### listIssues(query?)

1. `query` is `undefined` or an object (not `null`, not an array). Else `TypeError` `listIssues: query must be an object`.
2. `state`, when given, is `open`, `closed` or `all`. Else `listIssues: query.state must be open, closed or all`. Default `open`.
3. `labels`, when given, is an array (`Array.isArray`) whose every item is a label name with no `,`. Else `listIssues: query.labels must be a list of label names with no comma`. Items are read by index, `0` to `length - 1`.
4. `milestone`, when given, is a number. Else `listIssues: query.milestone must be a whole number of 1 or more`.
5. It calls `paginate(P, params, opts)`. `params` always has `state`. It has `labels` (the names joined with `,`, in the given order) only when `labels` is given and not empty, and `milestone` (the number) only when given. No other params (`paginate` adds `per_page`).
6. From the items, it drops every item that is an object with an own `pull_request` key, whatever its value. Every other item goes through the mapping (below), with `GET P` as the place in its error and `status` 200 (a list page that worked; `paginate` keeps no status). The rest keep GitHub's order.
7. It gives a new plain array of the mapped issues.

An item that is not an object (or is `null` or an array) has no `pull_request` key, so it reaches the mapping and fails there.

### getIssue(number)

1. `number` is a number. Else `TypeError` `getIssue: number must be a whole number of 1 or more`.
2. `request('GET', P/<number>, undefined, opts)`. It maps `data` with the answer's status and `GET P/<number>`.

### createIssue(input)

1. `input` is an object (not `null`, not an array). Else `createIssue: input must be an object`.
2. `title` is a title (required). Else `createIssue: input.title must be text that is not blank`.
3. `body` is a string (required). Else `createIssue: input.body must be text`.
4. `labels`, when given, is an array of label names. Else `createIssue: input.labels must be a list of label names`.
5. `milestone`, when given, is a number. Else `createIssue: input.milestone must be a whole number of 1 or more`.
6. `request('POST', P, body, opts)`, where `body` is a new object with `title`, `body`, then `labels` (a new array of the names; an empty array is sent as `[]`) and `milestone` only when given. It passes no `idempotent`, so `request` never sends the POST twice on a 5xx or a network error, and its error says the change may have gone through (D-053).
7. It maps `data` with the answer's status and `POST P`.

### updateIssue(number, fields, options?)

1. `number` is a number. Else `updateIssue: number must be a whole number of 1 or more`.
2. `fields` is an object (not `null`, not an array). Else `updateIssue: fields must be an object`.
3. `title`, when given, is a title. Else `updateIssue: fields.title must be text that is not blank`.
4. `body`, when given, is a string. Else `updateIssue: fields.body must be text`.
5. `labels`, when given, is an array of label names (an empty array is allowed: it takes every label off). Else `updateIssue: fields.labels must be a list of label names`.
6. `milestone`, when given, is a number or `null`. Else `updateIssue: fields.milestone must be a whole number of 1 or more, or null`.
7. At least one of the four is given. Else `updateIssue: fields must change the title, body, labels or milestone`.
8. `options` is `undefined` or an object (not `null`, not an array). Else `updateIssue: options must be an object`.
9. `force`, when given, is `true` or `false`. Else `updateIssue: options.force must be true or false`. Default `false`.
10. **The guard.** It runs only when `title` or `body` is given and `force` is not `true`.
    - No `login` in the client's options: reject with `HydraError` code `USAGE`, message `updateIssue: HydraLoop does not know its own login, so it does not change the title or body of #<number>.` Nothing is sent and no token is read.
    - Else it reads the issue with `getIssue(number)` (one `GET P/<number>`, mapped). When the issue's `author`, with only A-Z folded to a-z, is not the same text as `login` folded the same way, reject with `HydraError` `USAGE`, message `updateIssue: #<number> was written by another user, and HydraLoop never edits issue text it did not write.` Nothing more is sent. An `author` of `''` never matches. A failed GET rejects with its own `GitHubApiError`.
    - The fold is a small local function in `rest-client.ts` with the D-039 rule (only A-Z become a-z). `foldLogin` in `src/core/markers/query.ts` is private, and this task does not change the markers module.
    - Labels and milestone alone never run the guard: they are not issue text (D-056).
11. `request('PATCH', P/<number>, body, opts)`, where `body` is a new object with only the given keys, in the order `title`, `body`, `labels` (a new array), `milestone` (`null` sent as `null`). PATCH may be retried by `request` (D-053).
12. It maps `data` with the answer's status and `PATCH P/<number>`.

`<number>` in a message is the checked number in plain digits.

### closeIssue(number, reason?)

1. `number` is a number. Else `closeIssue: number must be a whole number of 1 or more`.
2. `reason` is `undefined`, `completed` or `not_planned`. Else `closeIssue: reason must be completed or not_planned`. Default `completed`.
3. `request('PATCH', P/<number>, { state: 'closed', state_reason: reason }, opts)`. An issue already closed is sent the same PATCH.
4. It maps `data` with the answer's status and `PATCH P/<number>`.

### The mapping (one function)

It takes the answer and a place (status, method, path) and gives a frozen `Issue` with exactly the 8 keys of the type, in type order. It reads own keys only. When the answer does not fit, it throws `GitHubApiError` with message `GitHub sent an issue HydraLoop cannot read for <METHOD> <path>.`, `status` from the place, the `method` and `path` of the place, and `tries: 0`. The message never holds a value from the answer.

| Field | From | Fits when |
| --- | --- | --- |
| (the answer) | | an object, not `null`, not an array |
| `id` | `id` | a number (safe integer, 1 or more) |
| `number` | `number` | a number |
| `title` | `title` | a string (any, `''` included) |
| `body` | `body` | a string; `null` or a missing key gives `''` |
| `state` | `state` | `open` or `closed` |
| `author` | `user.login` | `user` is an object with a string `login`; `user` `null` or missing gives `''` |
| `labels` | `labels` | an array; a missing key gives `[]`. Each item is a string, or an object with a string `name`; the item gives that string. The result is a new frozen array, in GitHub's order |
| `milestone` | `milestone.number` | `milestone` `null` or missing gives `null`; else an object with a `number` that is a number |

Any other key of the answer is left out.

### createClient option checks (the HL-305 review note)

These run in `createClient` in the order it already keeps (`fetch`, `sleep`, `now`, `token`, `log`, `login`), for each own key that is not `undefined`, after the `options` object check:

- `fetch`, `sleep`, `now`, `token`: a function (`typeof value === 'function'`). Else `TypeError` `createClient: options.<key> must be a function`.
- `log`: an object or a function, not `null`, whose `debug` (own or inherited, read as `log.debug`, as `request` reads it) is a function. Else `TypeError` `createClient: options.log must have a debug function`. The copy keeps the `log` value itself, as today.
- `login`: as today (`createClient: options.login must be a GitHub login`).
- A read of `config.repo` that throws gives `createClient: config.repo must be owner/name`. A read of an option, or of `log.debug`, that throws gives that option's message above.

## Acceptance items

Each item names one proof type. All tests use a fake `fetch`, a fake `sleep`, a fixed `now` and a made-up token (`test-token-1`); none calls GitHub.

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/github/issues.test.ts`: `listIssues` sends `GET` to `/repos/o/r/issues` with `state=open` and `per_page=100` and nothing else by default; with `{ state: 'all', labels: ['task', 'P0'], milestone: 2 }` it sends `state=all`, `labels` `task,P0` and `milestone=2` (the test reads the query decoded, through `new URL(...).searchParams`; the raw URL holds `task%2CP0`); an empty `labels` sends no `labels`. It follows a `next` link. It drops every item with an own `pull_request` key (an object, `null`, `{}`) across two pages and keeps the others in order. Each wrong `query` (each rule of steps 1 to 4, a `,` in a name, an empty name, a sparse array, a getter that throws) rejects with its fixed `TypeError` that does not hold the value, before the token is read. An inherited `state` (`Object.create({ state: 'x' })`) and a `state` nested in an own `__proto__` key (`JSON.parse('{"__proto__":{"state":"x"}}')`) are not read: each sends `state=open`. The first failure wins: `listIssues({ state: 'x', milestone: 0 })` gives the state message. |
| 2 | test | `issues.test.ts`: the mapping. A full REST issue gives the 8 fields, frozen, labels frozen, extra keys left out. `body` `null` or missing gives `''`; `user` `null` gives author `''`; labels as strings or objects; `milestone` `null` gives `null`. Each misfit in the table (answer not an object, bad `id`, `number`, `title`, `body`, `state`, `user`, `login`, `labels`, a label item, `milestone`) gives `GitHubApiError` `GitHub sent an issue HydraLoop cannot read for GET /repos/o/r/issues/7.` with the status, `tries: 0`, and no value from the answer. A list item that misfits gives the same with `GET /repos/o/r/issues` and status 200. An answer with no own `title` and `"__proto__": {"title": "x"}` (from `JSON.parse`) gives the misfit `GitHubApiError`. |
| 3 | test | `issues.test.ts`: `getIssue(7)` sends one `GET /repos/o/r/issues/7` with no body and gives the mapped issue. A bad number (0, -1, 1.5, `NaN`, `2**53`, `'7'`, `7n`, `null`, none) rejects with its `TypeError` before the token is read. A 404 rejects with `GitHubApiError` status 404. |
| 4 | test | `issues.test.ts`: `createIssue` sends one `POST /repos/o/r/issues` with body `{ title, body }`, plus `labels` and `milestone` only when given, `labels: []` when given empty, and gives the mapped issue. Each rule of steps 1 to 5 rejects with its `TypeError` before the token is read (`input` `null`, an array or a string; a blank or empty title; a missing body; labels not an array, or with an empty name; milestone 0). A 502 is sent once, not retried, and its `GitHubApiError` says the change may have gone through. |
| 5 | test | `issues.test.ts`, the body guard: (a) with `login` `test-bot` and an issue by `Test-Bot`, a body change sends one GET, then one PATCH with only the given keys, and gives the mapped issue; (b) an issue by another user rejects with `HydraError` `USAGE` and the fixed message, after the GET and with no PATCH; the same for a title change, and for an author with the Kelvin sign (`test-Kot` vs login `test-kot`) and a dotted capital I; (c) with no `login`, a title or body change rejects with `USAGE` and the fixed message, with no fetch and no token read; (d) `force: true` sends only the PATCH, with or without a login; (e) labels or milestone alone (`milestone: null` included) send only the PATCH, with no login and with another author; (f) an author of `''` (`user: null`) is refused; (g) a 404 on the GET rejects with that `GitHubApiError` and no PATCH. |
| 6 | test | `issues.test.ts`: `updateIssue` argument checks: each rule of steps 1 to 9 rejects with its `TypeError` before the token is read, including `fields` `{}` and `{ title: undefined }` (nothing given), `force: 'yes'`, and `milestone: 0`. The first failure wins: `updateIssue(0, null)` gives the number message. |
| 7 | test | `issues.test.ts`: `closeIssue(7)` sends one `PATCH /repos/o/r/issues/7` with `{"state":"closed","state_reason":"completed"}`; `closeIssue(7, 'not_planned')` sends `not_planned`. A bad number or reason (`'done'`, `null`) rejects with its `TypeError` before the token is read. It gives the mapped issue. |
| 8 | test | `issues.test.ts`: every call passes the client's `fetch`, `sleep`, `now`, `token` and `log` on to `request`: the fake fetch gets each call with `Authorization: Bearer test-token-1`, a 503 then a 200 on a GET waits through the fake `sleep` (2000 ms) and logs one debug line; and a 403 with `x-ratelimit-remaining: 0` and `x-ratelimit-reset` 10 seconds after the fixed `now`, then a 200, waits 11000 ms through the fake `sleep`, which proves `now` is passed on. With `login` `test-bot-probe`, no fetch URL, header or body holds the text `test-bot-probe`. |
| 9 | test | `test/core/github/client-options.test.ts`: `createClient` refuses `fetch`, `sleep`, `now` or `token` that is not a function (a string, a number, `null`, an object), and a `log` that is `null`, a string, or has no `debug` function, each with its fixed `TypeError` that does not hold the value; a getter that throws on `config.repo`, on an option or on `log.debug` gives the fixed `TypeError` of that key, not the getter's error. A `log` whose `debug` is inherited (an instance of a class with a `debug` method) is taken. A good set of options still builds a client. |
| 10 | test | `test/core/github/client.test.ts` (changed): items 6 and 7 cover only the 4 label calls, which still reject with `INTERNAL` naming HL-307. Every other HL-305 test still passes unchanged. |
| 11 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` all pass. |
| 12 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/github/rest-client.ts`, `src/core/github/client.ts`, `test/core/github/issues.test.ts`, `test/core/github/client-options.test.ts`, `test/core/github/client.test.ts`, `docs/architecture.md`, files under `.hydraloop/specs/HL-306/`, and files under `.hydraloop/memory/` (not `archive/`). |
| 13 | command | `grep -rniE "graphql" src/core/github/rest-client.ts src/core/github/client.ts` prints nothing. |
| 14 | command | `grep -n "rest-client.ts" docs/architecture.md` prints the client line, and it says the issue calls work and that the label calls reject with `INTERNAL` until HL-307. `grep -c "HL-306" docs/architecture.md` prints `0`. |
| 15 | command | `grep -c "^| " .hydraloop/specs/HL-306/decisions.md` counts the header, the divider and at least 2 rows; `grep -n "USAGE" .hydraloop/specs/HL-306/decisions.md` shows the row for the guard refusal code, and `grep -n "D-056" .hydraloop/specs/HL-306/decisions.md` shows the row that builds what D-056 marked planned for HL-306 and adds the `createClient` option checks. |
