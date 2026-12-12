# Tests: HL-219

All tests are in `test/core/next-id.test.ts` (new): 159 tests in 10 describe blocks, `item 1` to `item 10`. Items 11 to 13 are command proofs, not tests.

The file imports `nextFreeId` from `src/core/next-id.ts` and the core barrel `src/core/index.ts`. It uses `FakeGitHub` for the plain repo cases and small stub clients for call order, `this`, errors and odd list answers. No test reaches GitHub, npm or a model. Every character outside printable ASCII is written as a `\u` escape; a scan after the last write found none.

Helpers:

- `start(gh, config)` calls `nextFreeId` inside a function. It checks the call does not throw and gives a `Promise`. Every error case goes through it.
- `expectRejects` checks the class, the exact message, and that the message does not hold the bad value's text. As in HL-217 and HL-218, the text check is skipped when the fixed message itself holds that text (`'gh'`, `'x'`).
- `stub(issues, pulls)` is a client with only the two list calls. Each call logs its name, `this` and arguments, then gives its answer, which may be a promise, a plain value, or a throw.
- `watched(fake)` wraps a `FakeGitHub` with all 20 `GitHubClient` methods. Each logs the call and hands it to the fake. It proves no other call is made on `gh`.

The fixed messages:

- gh: `nextFreeId: gh must have listIssues and listPullRequests`
- config: `nextFreeId: config must be an object`
- id: `nextFreeId: config.id must be 2 to 5 capital letters`
- list: `nextFreeId: a list call must give a list` (`TypeError`)
- no next: `nextFreeId: the highest task number leaves no next number` (`RangeError`)

Config is `{ id: 'HR' }` unless named. Tests marked "not listed" are not spec examples; each follows from the spec words.

## Which test proves which item

| Item | Test (describe: it) | Input | Expected |
| --- | --- | --- | --- |
| 1 | item 1: a fake with HR-007 and HR-031 gives HR-032 | `FakeGitHub` with issues `HR-007 - a`, `HR-031 - b` | `HR-032` |
| 1 | item 1: the seed order does not matter (not listed) | the same two, seeded the other way round | `HR-032` |
| 2 | item 2: the highest ID in $name wins (6 tests) | `FakeGitHub` with one each of: open issue, closed issue, open PR, merged PR, closed unmerged PR, draft PR. The named one has `HR-100 - the winner`, the others `HR-010` to `HR-050` | `HR-101` each time |
| 2 | item 2: $name alone counts (6 tests, not listed) | only `HR-044 - x` in that one kind | `HR-045` |
| 3 | item 3: an empty repo gives HR-001 | empty `FakeGitHub` | `HR-001` |
| 3 | item 3: $name, in issues and PRs, give HR-001 (3 tests) | each title seeded as an open issue and a closed PR: `Add links`, `[Story] 2.5 - x`; `HL-050 - x`, `HRX-050 - x`; `HR-31 - x`, `HR-0031 - x`, `hr-031 - x`, `Fix HR-050`, `HR-050 x` | `HR-001` |
| 3 | item 3: %j alone gives HR-001 (6 tests) | one title in both lists: `HR-31 - x`, `HR-0031 - x`, `hr-031 - x`, `HL-031 - x`, `Fix HR-031`, `HR-050 x` | `HR-001` |
| 3 | item 3: with prefix HL, HL-050 - x gives HL-051 | issue `HL-050 - x`, config `{ id: 'HL' }` | `HL-051` |
| 3 | item 3: with prefix HL, HR IDs do not count (not listed) | `HR-090 - x`, `HL-050 - x`, PR `HR-095 - x`, prefix `HL` | `HL-051` |
| 3 | item 3: with prefix HL and no ID, gives HL-001 (not listed) | `HR-090 - x`, prefix `HL` | `HL-001` |
| 4 | item 4: $title counts (3 tests) | `HR-040: x`; `[HR-041] x`; `  HR-042 - x` | `HR-041`; `HR-042`; `HR-043` |
| 4 | item 4: the three heads together give HR-043 | the three in a `FakeGitHub`, the last as a PR | `HR-043` |
| 4 | item 4: $name gives HR-1001 (2 tests) | `HR-999 - x`, `HR-1000 - x` in both orders, as issues and then as PRs | `HR-1001` |
| 4 | item 4: HR-999 in an issue and HR-1000 in a PR (not listed) | the same, split | `HR-1001` |
| 4 | item 4: HR-999 alone gives HR-1000 | `HR-999 - x` | `HR-1000` |
| 4 | item 4: HR-9007199254740990 gives HR-9007199254740991 | `HR-9007199254740990 - x` | `HR-9007199254740991` |
| 4 | item 4: a malformed higher ID, HR-0500, does not count next to HR-010 | `HR-0500 - x`, `HR-010 - x`, in one list and split | `HR-011` |
| 4 | item 4: HR-9007199254740992 is no ID (not listed) | `HR-9007199254740992 - x`, `HR-005 - x` | `HR-006` (`parseTaskId` gives `null`) |
| 4 | item 4: ABCDE-1000 gives ABCDE-1001 (not listed) | `ABCDE-1000 - x`, prefix `ABCDE` | `ABCDE-1001` |
| 5 | item 5: one listIssues then one listPullRequests, each with { state: all } and this gh | `watched` fake with issue `HR-007 - a` and merged PR `HR-031 - b` | `HR-032`; calls exactly `listIssues`, `listPullRequests`; each `this` is `gh`, one argument, strict-equal to `{ state: 'all' }`; no other client call |
| 5 | item 5: the fake logs no write | fake with an issue and a PR | `fake.writes` is `[]` |
| 5 | item 5: with a stub: the same calls, this and query | stub client | the same as the first test |
| 5 | item 5: listPullRequests starts only after listIssues resolved | `listIssues` gives a promise held open | after the queue runs dry only `listIssues` was called; after it resolves, `HR-032` and both calls |
| 5 | item 5: a slow listPullRequests is waited for (not listed) | `listPullRequests` held open, then resolved | `HR-032` |
| 6 | item 6: listIssues rejects with $name (6 tests) | a `GitHubApiError` (502), an `Error`, a string, `undefined`, `null`, an object | rejects with the same value (`toBe`); `listPullRequests` not called |
| 6 | item 6: listIssues throws $name (6 tests) | the same values, thrown at once | the same |
| 6 | item 6: listPullRequests rejects with $name (6 tests) | the same values | rejects with the same value |
| 6 | item 6: listPullRequests throws $name (6 tests) | the same values, thrown at once | the same |
| 6 | item 6: a GitHubApiError keeps its class and fields (not listed) | a `GitHubApiError` with status 403 from `listPullRequests` | the same object, a `GitHubApiError`, status 403 |
| 7 | item 7: listIssues resolves to $name (3 tests) | `null`, an array-like object, a string | list `TypeError` |
| 7 | item 7: listIssues gives $name, not a promise (3 tests) | the same, given straight | list `TypeError` |
| 7 | item 7: listPullRequests resolves to $name / gives $name (6 tests) | the same, from the PR call | list `TypeError` |
| 7 | item 7: listIssues resolves to undefined (not listed) | `undefined` | list `TypeError` |
| 7 | item 7: listIssues resolves to $name: listPullRequests is not called (3 tests) | `null`, an array-like object, a string, from `listIssues` | list `TypeError`; the calls are only `listIssues` |
| 7 | item 7: listIssues gives $name, not a promise: listPullRequests is not called (3 tests) | the same, given straight | the same |
| 7 | item 7: an issue that is $name gives no ID next to HR-005 (9 tests) | `null`, `50`, `'HR-050 - x'`, `{ number: 50 }`, `{ title: null }`, `{ title: 50 }`, `{ title: new String('HR-050 - x') }`; not listed: `undefined`, `['HR-050 - x']` | `HR-006` |
| 7 | item 7: a PR that is $name gives no ID next to HR-005 (9 tests) | the same, in the PR list | `HR-006` |
| 7 | item 7: all the odd items together (not listed) | all nine in both lists | `HR-006` |
| 7 | item 7: an issue whose title getter throws rejects with that same error | issues `HR-005 - x` and an item whose `title` getter throws an `Error` | rejects with that same `Error` (`toBe`) |
| 7 | item 7: a PR whose title getter throws rejects with that same error | issue `HR-005 - x`; PRs: the throwing item, then `HR-006 - x` | rejects with that same `Error` |
| 7 | item 7: a title getter that throws a string (not listed) | the getter throws `'SECRET-TITLE-53'` | rejects with that string |
| 7 | item 7: an item that is a Proxy whose get throws (not listed) | a Proxy over `{ title: 'HR-050 - x' }` whose `get` throws an `Error` | rejects with that same `Error` |
| 7 | item 7: title is read once per item (not listed) | an item whose `title` getter counts reads and gives `HR-050 - x` | `HR-051`; one read |
| 7 | item 7: an issue / a PR with the highest number (2 tests) | `HR-9007199254740991 - x` as an issue; `[HR-9007199254740991] x` as a PR | `RangeError`, no-next message |
| 8 | item 8: gh $name gives the gh message (6 tests) | `null`, `undefined`, `'gh'`, `{}`; not listed: `41`, a function | gh message |
| 8 | item 8: gh $name gives the gh message and no list call (8 tests) | only `listIssues`; `listIssues: 'x'`; a getter on `listIssues` that throws; a Proxy whose `get` throws; a revoked Proxy; not listed: `listPullRequests` a string, a getter on `listPullRequests` that throws, a Proxy whose every trap throws | gh message; the thrown text is not in it; no list spy called |
| 8 | item 8: config $name gives the config message and no list call (8 tests) | `null`, `undefined`, `'HR'`, a getter on `id` that throws, a Proxy whose `get` throws, a revoked Proxy; not listed: a Proxy whose every trap throws, `42` | config message; no list call |
| 8 | item 8: config.id $name gives the id message and no list call (11 tests) | `'hr'`, `'H'`, `'ABCDEF'`, `'HR '`, `1`, `undefined`; not listed: `''`, `' HR'`, `'H1'`, `new String('HR')`, `'H\u00c9'` | id message; no list call |
| 8 | item 8: config {} with no id (not listed) | `{}` | id message |
| 8 | item 8: a bad gh and a bad config together give the gh message | `null`, `null` | gh message |
| 8 | item 8: a bad gh and a config getter that throws (not listed) | `{}`, a config whose `id` getter throws | gh message, not the thrown text |
| 8 | item 8: a config that is a string fails the config check, not the id check (not listed) | good gh, `'hr'` | config message |
| 8 | item 8: a good gh with a bad id (not listed) | good gh, `{ id: 'hr' }` | id message |
| 8 | every item 8 test | each call goes through `start` | no synchronous throw; the result is a `Promise` that rejects |
| 9 | item 9: the 20,000 IDs hold every number 1 to 20000 once | the input | a check on the input; it passes before the build |
| 9 | item 9: 20,000 IDs and one title of 1,000,000 characters, $name (4 tests) | `HR-001` to `HR-20000` in a mixed order, half issues, half PRs, plus one issue title: `HR-20001 - ` and `x` to 1,000,000; `HR-` and 999,997 `1`; white space then `HR-30000 - x`; `HR-` 250,000 times then 250,000 `x` | `HR-20002`; `HR-20001`; `HR-30001`; `HR-20001`; each under 1000 ms |
| 9 | item 9: the long title in a PR counts the same (not listed) | the first long title in the PR list | `HR-20002`, under 1000 ms |
| 10 | item 10: src/core/index.ts exports nextFreeId | `core.nextFreeId` | a function, the same as the `next-id.ts` export |

Tests per item: 1: 2, 2: 12, 3: 13, 4: 12, 5: 5, 6: 25, 7: 45, 8: 38, 9: 6, 10: 1.

## Before the build

Run on 2026-12-12: `npx vitest run test/core/next-id.test.ts`.

```
 FAIL  test/core/next-id.test.ts [ test/core/next-id.test.ts ]
Error: Cannot find module '../../src/core/next-id.js' imported from /home/user/HydraLoop.worktrees/hl-219-next-free-task-id/test/core/next-id.test.ts
 ❯ test/core/next-id.test.ts:10:1

 Test Files  1 failed (1)
      Tests  no tests
```

- The file fails to load, so all 159 tests fail. `src/core/next-id.ts` does not exist yet.
- `npx eslint test/core/next-id.test.ts` gives 34 errors, all from the missing module: 31 `no-unsafe-call` and 3 `no-unsafe-assignment`.
- `npm run typecheck` gives 3 errors, all from the missing module: `TS2307` on the import, `TS2339` twice on `core.nextFreeId`.
- With a throwaway build of the spec in a scratch copy of the repo (outside this worktree), all 159 tests passed, and lint, typecheck and Prettier were clean. Six broken builds were each caught: both list calls started at once, state `open`, an unbound call, string compare of numbers, no `try` round the `gh` reads, no list check. After the spec update, a build that skips an item whose `title` read throws failed the 4 throw tests.

## Notes for the builder

1. `title` is read once, with a plain property read. A read that throws rejects `nextFreeId` with that same value (spec commit 3fafade). Do not wrap the read in a `try`.
2. When `listIssues` gives a non-list, `listPullRequests` is not called (spec commit 3fafade). Check the first list before the second call, as the plan says.
3. Item 8 says the message holds none of the bad value's text, unless the fixed message itself holds it. For `'gh'` and `listIssues: 'x'` it does, so the tests skip the text check there, as in HL-217 and HL-218.
4. Item 7 does not say which list gives the odd answer. The tests cover both, and a plain value as well as a promise ("gives (or resolves to)").
5. Item 9 does not name the long title. The tests use four shapes.
6. "A `RepoConfig` fits it" has no test. It is a type fact. Item 1 passes a `FakeGitHub` with no cast, so the typecheck proves the `gh` side.
7. Two stubs reject with a non-Error on purpose, with an `eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors` line, as in `test/core/github/token.test.ts`.

## Approved test files

| File | git hash-object |
| --- | --- |
| `test/core/next-id.test.ts` | `d01ef4a7258204fa1a95ee4242446d391b260d11` |
