# Spec: HL-219 Find the next free task ID from GitHub

## Goal

`hydraloop issue new` (HL-516) needs the next free task ID. Story 2.5: it is one more than the highest ID found in any issue or PR title in the repo, open or closed. This task adds the function that finds it.

## In scope

A new module `src/core/next-id.ts`, exported from the core barrel `src/core/index.ts`.

**`nextFreeId(gh, config)`**: `async`, gives a `Promise<string>`.

- `gh`: `Pick<GitHubClient, 'listIssues' | 'listPullRequests'>`. A `GitHubClient` (the real one or `FakeGitHub`) fits it.
- `config`: `{ readonly id: string }`. A `RepoConfig` fits it. `id` is the *prefix*: 2 to 5 capitals.

**Calls.** It calls `gh.listIssues({ state: 'all' })` once, waits for it, then calls `gh.listPullRequests({ state: 'all' })` once. Each is called as a method of `gh`, with a query object that has only `state: 'all'`. It makes no other call on `gh`: no search, no write. It takes no lock (the run lock keeps two runs from numbering at once).

**IDs.** For each item of both lists, in any order: the item's ID is `parseTaskId(item.title, config.id)`. An item that is not a non-null object, or whose `title` is not a string, has no ID. `title` is read once, with a plain property read; a read that throws rejects `nextFreeId` with that same error. A `null` from `parseTaskId` is no ID. So only the three title heads of D-075 count, only with this prefix, and only the one spelling: `HR-31`, `HR-0031`, `hr-031`, `HL-031` (for prefix `HR`) and `Fix HR-031` give no ID. The *number* of an ID is its digits read as a number, so `HR-1000` is higher than `HR-999`.

**Result.**
- No item has an ID: `<prefix>-001`.
- Else, with `max` the highest number: `formatTaskId(prefix, max + 1)`. `HR-007` and `HR-031` give `HR-032`. `HR-999` gives `HR-1000`. `HR-9007199254740990` gives `HR-9007199254740991`.
- `max` is `9007199254740991` (the largest safe integer): rejects with a `RangeError`, message `nextFreeId: the highest task number leaves no next number`.

**List answers.** A list call that gives (or resolves to) something that is not an array: rejects with a `TypeError`, message `nextFreeId: a list call must give a list`. When `listIssues` gives a non-list, `listPullRequests` is not called.

**Errors from the calls.** A list call that rejects or throws: `nextFreeId` rejects with that same error value. When `listIssues` fails, `listPullRequests` is not called.

**Wrong arguments.** Each rejects with a `TypeError` with a fixed message that never holds the value. No call is made on `gh`. `nextFreeId` never throws synchronously; it always gives a promise. Checks run in this order; the first that fails gives its message.

1. `gh` is not a non-null object, or `gh.listIssues` or `gh.listPullRequests` is not a function, or any step on `gh` throws (a getter, a Proxy trap, a revoked Proxy): `nextFreeId: gh must have listIssues and listPullRequests`.
2. `config` is not a non-null object, or any step reading `config.id` throws: `nextFreeId: config must be an object`.
3. `config.id` is not a string of 2 to 5 capitals (`^[A-Z]{2,5}$`): `nextFreeId: config.id must be 2 to 5 capital letters`.

**Time.** Linear in the number of items and the length of the titles.

**Docs.** `docs/architecture.md`: a line for `src/core/next-id.ts` after the `ids.ts` line, and the "Planned" line no longer names the next free task ID.

Draft decision in `decisions.md`.

## Out of scope

- `found_id_start` from the config. Whether found issues start there is HL-516's call.
- `hydraloop issue new` and any CLI command (HL-516).
- Any change to `src/core/ids.ts`, the GitHub client, or `test/support/fake-github.ts`.
- Paging limits: `paginate` already stops after 1000 pages (D-055).

## Acceptance items

| # | Proof | Item |
| --- | --- | --- |
| 1 | test | The issue's check: a `FakeGitHub` seeded with issues `HR-007 - a` and `HR-031 - b` and config `{ id: 'HR' }` gives `HR-032`. |
| 2 | test | Open and closed issues and PRs all count: the highest ID in a closed issue, in an open PR, in a merged PR, in a closed unmerged PR and in a draft PR each wins in turn. |
| 3 | test | No ID gives `HR-001`: an empty repo; only titles with no ID (`Add links`, `[Story] 2.5 - x`); only other prefixes (`HL-050 - x`, `HRX-050 - x`); only other spellings (`HR-31 - x`, `HR-0031 - x`, `hr-031 - x`, `Fix HR-050`, `HR-050 x`). With prefix `HL`, `HL-050 - x` gives `HL-051`. |
| 4 | test | The three heads count (`HR-040: x`, `[HR-041] x`, `  HR-042 - x`). Numbers compare as numbers: `HR-999` and `HR-1000` give `HR-1001`; `HR-999` alone gives `HR-1000`; `HR-9007199254740990` gives `HR-9007199254740991`. A malformed higher ID (`HR-0500 - x`) does not count next to `HR-010 - x`. |
| 5 | test | The calls: exactly one `listIssues` then one `listPullRequests`, each with a query deep-equal to `{ state: 'all' }` and `this` equal to `gh`; `listPullRequests` starts only after `listIssues` resolved; the fake logs no write. |
| 6 | test | Errors from the calls: a `GitHubApiError` (or any value) that `listIssues` rejects with, or throws, rejects `nextFreeId` with the same value, and `listPullRequests` is not called. The same for `listPullRequests`. |
| 7 | test | List answers: a list call that gives `null`, an object or a string rejects with the exact `TypeError` message. When `listIssues` gives one, `listPullRequests` is not called. An item whose `title` getter throws rejects with that same error. Items that are `null`, a number or a string, or have a `title` that is missing, `null`, a number or a `String` object, give no ID next to `HR-005 - x` (result `HR-006`). Highest `HR-9007199254740991` rejects with the exact `RangeError` message. |
| 8 | test | Every wrong argument rejects with its exact `TypeError` message, which holds none of the bad value's text (unless the fixed message itself holds that text, as for `'gh'`), and no list call is made. Cases for `gh`: `null`, `undefined`, `'gh'`, `{}`, only `listIssues`, `listIssues: 'x'`, a getter that throws, a Proxy whose `get` throws, a revoked Proxy. Cases for `config`: `null`, `undefined`, `'HR'`, a getter that throws, a Proxy whose `get` throws, a revoked Proxy. Cases for `id`: `'hr'`, `'H'`, `'ABCDEF'`, `'HR '`, `1`, `undefined`. A bad `gh` and a bad `config` together give the `gh` message. Each call returns a promise and does not throw. |
| 9 | test | Long input stays fast: 20,000 items with IDs plus one title of 1,000,000 characters give the right ID in under 1 second. |
| 10 | test | `src/core/index.ts` exports `nextFreeId`, the same function as `src/core/next-id.ts`. |
| 11 | command | ``grep -n '`nextFreeId`' docs/architecture.md`` prints the `next-id.ts` line, and `grep -n "^Planned:" docs/architecture.md` no longer names the next free task ID. |
| 12 | command | The checks pass: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `cd planning && npm ci && npm run check`. |
| 13 | command | The diff touches only `src/core/next-id.ts`, `src/core/index.ts`, `test/core/next-id.test.ts` (new), `docs/architecture.md`, `.hydraloop/specs/HL-219/` and `.hydraloop/memory/` (not `archive/`). `package.json`, `package-lock.json` and `test/support/` do not change. |
