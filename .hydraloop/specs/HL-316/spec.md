# Spec: HL-316 Write FakeGitHub

## Goal

Tests can run any loop step against an in-memory GitHub that implements `GitHubClient`, keeps the rules of GitHub and of the real client that the core leans on, logs every write, and has a clock the test moves. No network, no token.

## In scope

One file, `test/support/fake-github.ts`, that exports:

- `class FakeGitHub implements GitHubClient`
- `interface FakeGitHubOptions`, `type WriteCall`, `interface WriteEntry`, `interface BlockedBySummary`
- `interface SeedIssue`, `interface SeedPullRequest`, `interface SeedComment`

Its test, `test/support/fake-github.test.ts`. One line in `CONTRIBUTING.md`. Two draft decisions in `decisions.md`: the fake's rules, write log and clock; and `blockedBySummary` with both counts.

### Make one

`new FakeGitHub(options?)`. `FakeGitHubOptions`:

- `repo`: `owner/name`. Default `test-owner/test-repo`. Sets `fake.repo` to a frozen `{ owner, name }`.
- `login`: the bot's own login, as the real client's `login` option: the guards use it, and the fake writes as it. Default: none.
- `start`: the clock's start, an ISO UTC time. Default `2026-12-11T10:00:00Z`.

A `repo` with no `/`, or a `start` that `Date.parse` cannot read, throws a `TypeError`.

### The clock

- `fake.now()`: the clock in ms since the epoch. It moves only through `advance`. It is an arrow field, so it works unbound and can be passed as a `now` option: `{ now: fake.now }`.
- `fake.advance(ms)`: moves the clock forward. `ms` must be a finite number of 0 or more, else `TypeError`.
- Every time the fake writes into its data (`created_at`, `updated_at`, `merged_at`) is the clock as ISO UTC with no milliseconds: `2026-12-11T10:00:00Z` (memory `github/comment-time-rule.md`). Milliseconds of the clock are dropped, not rounded.

### Numbers and ids

- Issues and PRs share one number sequence, from 1 up, in the order they are made (seeded or created).
- An issue's or PR's `id` is `1000000 + number`, so a test that mixes id and number fails.
- Comment ids come from their own sequence: 2000001, 2000002, and so on.
- A made-up sha is 40 lower-case hex digits from a counter: the 1st is `0000000000000000000000000000000000000001`. PR heads and merge commits take the next one.

### Set up (seed calls)

Seed calls set state and log nothing. They are not GitHub calls, so a wrong seed throws a plain `Error` or `TypeError` with any message.

- `seedIssue(input: SeedIssue): Issue`: `title` (required), `body` (default `''`), `state` (default `open`), `author` (default the repo owner), `labels` (default `[]`), `milestone` (default `null`).
- `seedPullRequest(input: SeedPullRequest): PullRequest`: `title`, `head` (required); `base` (default `main`), `body` (default `''`), `draft` (default `false`), `state` (default `open`, or `closed` when merged), `merged` (default `false`; a merged PR is closed, and `merged` with `state: 'open'` throws), `author` (default the repo owner), `labels` (default `[]`), `head_sha` (default a made-up sha), `mergeable` (default `true`), `mergeable_state` (default `clean`, or `draft` for a draft). A merged seed gets `merged_at` from the clock.
- `seedComment(number, input: SeedComment): Comment`: `body` (required), `author` (default the repo owner), `created_at` (default the clock). `updated_at` equals `created_at`. Throws when there is no issue or PR `number`.
- `seedLabel(label: Label)`: adds a repo label. A name already there (A-Z folded) is left as it is.
- `seedBlockedBy(number, blocker)`: makes issue `blocker` block issue `number`. Throws when either is missing or they are the same.

A label named on a seeded issue or PR that the repo does not have is added to the repo with color `ededed` and description `''`.

### Fake-only reads

- `fake.writes`: a frozen list of frozen `WriteEntry` items, oldest first. Reading it logs nothing.
- `fake.blockedBySummary(number): BlockedBySummary`: `{ blocked_by, total_blocked_by }` as GitHub's `issue_dependencies_summary` has them: `total_blocked_by` counts every blocker of the issue; `blocked_by` counts only the open ones. Closing a blocker lowers `blocked_by` of every issue it blocks; `total_blocked_by` stays. Throws when there is no issue `number`. (Checked on GitHub this run: #65 has two closed blockers and gives `blocked_by` 0, `total_blocked_by` 2.)

### The write log

The 13 write calls of `GitHubClient` are `createIssue`, `updateIssue`, `closeIssue`, `addLabels`, `removeLabel`, `ensureLabels`, `openPullRequest`, `markReady`, `mergePullRequest`, `createComment`, `updateComment`, `addBlockedBy` and `removeBlockedBy`. `WriteCall` is the union of these names.

- Each call to one of them adds one `WriteEntry` `{ call, args }` when the call starts, before any check, so a call that then throws or rejects is still in the log. `args` is a frozen deep copy (`structuredClone`) of the arguments as given, in order; trailing arguments left out or `undefined` are not in it. A call whose arguments `structuredClone` cannot copy rejects with the clone error and logs nothing.
- Read calls (`listIssues`, `getIssue`, `listRepoLabels`, `getPullRequest`, `listPullRequests`, `listComments`, `listBlockedBy`), seed calls and fake-only reads add nothing.

### What every call gives

- Every value a call gives is a new frozen object (and frozen arrays inside it), of the type in `src/core/github/types.ts`, with exactly that type's keys. A later change to the fake does not change a value given before.
- Every call gives a promise and never throws synchronously. Its errors are rejections, the `TypeError`s and a failed copy for the write log included.

### Errors

The fake uses the real classes, so a step handles them the same way.

- **GitHub error**: `GitHubApiError` from `src/core/github/request.ts`: code `GITHUB_ERROR`, `status` the status, `method` and `path` of the request the real client would send (a list read through `paginate` sends `?per_page=100` on its first page, so its path ends with it), `tries` 1, message `GitHub answered <status> to <METHOD> <path>: <text>.`. The texts: 404 `Not Found`, 422 `Validation Failed`.
- **Paths** start with `/repos/<owner>/<name>`: issues `/issues/<n>`, comments of n `/issues/<n>/comments`, one comment `/issues/comments/<id>`, labels of n `/issues/<n>/labels`, one label of n `/issues/<n>/labels/<name>`, PRs `/pulls`, one PR `/pulls/<n>`, merge `/pulls/<n>/merge`, blocked-by `/issues/<n>/dependencies/blocked_by`.
- **Number check**: a number that is not a safe integer of 1 or more rejects with the real `TypeError` message: `<call>: number must be a whole number of 1 or more`; for `updateComment` `updateComment: id must be a whole number of 1 or more`; for the blocker of `addBlockedBy` and `removeBlockedBy` `<call>: blocker must be a whole number of 1 or more`.
- **Closed sets**: the real messages for a wrong `listIssues` `query.state` (`listIssues: query.state must be open, closed or all`), `listPullRequests` `query.state` (`listPullRequests: query.state must be open, closed or all`), `closeIssue` reason (`closeIssue: reason must be completed or not_planned`) and `mergePullRequest` method (`mergePullRequest: options.method must be merge, squash or rebase`), and an `updateIssue` with no field to change (`updateIssue: fields must change the title, body, labels or milestone`). Other argument shapes are not checked: the real client's own tests cover them.
- **Guards**: `HydraError` code `USAGE` with the real messages (D-059, D-065):
  - `updateIssue: HydraLoop does not know its own login, so it does not change the title or body of #<n>.`
  - `updateIssue: #<n> was written by another user, and HydraLoop never edits issue text it did not write.`
  - `updateComment: HydraLoop does not know its own login, so it does not change comment <id>.`
  - `updateComment: comment <id> was written by another user, and HydraLoop never edits text it did not write.`

### The calls

"Missing" means there is no issue or PR with that number (or no comment with that id). "Folded" means only A-Z made a-z (D-039).

Issues (D-058, D-059):

- `listIssues(query?)`: only issues, never PRs. `state` default `open`; `all` gives both. `labels`: the issue has every one, folded. `milestone`: equal. Newest first (highest number first), GitHub's default order.
- `getIssue(n)`: the issue. A PR number gives the PR as an `Issue`, as GitHub's issues endpoint does. Missing: 404, `GET /issues/<n>`.
- `createIssue(input)`: a new open issue with the next number, `author` the login (or `test-bot` with no login), the labels (deduped, folded) and `milestone` (or `null`).
- `updateIssue(n, fields, options?)`: a title or body change without `force: true` runs the guard first: no login rejects at once; else a missing n is a 404 `GET /issues/<n>`, and an author of `''` or not the login (folded) rejects. Labels and milestone alone skip the guard. Then: missing is a 404 `PATCH /issues/<n>`. `labels` replaces every label; `milestone: null` clears it. Works on a PR number too.
- `closeIssue(n, reason = 'completed')`: sets state `closed`. Closing a closed one changes nothing. On a PR number it closes the PR, not merged. Missing: 404 `PATCH /issues/<n>`.

Labels (D-060, D-061, memory `github/add-label-creates-it.md`):

- A label name an issue or PR gets is the repo label's name when one matches folded; else the repo gets a new label with that name, color `ededed`, description `''`. A label already on the item (folded) is not added twice. This holds for `createIssue`, `updateIssue` labels and `addLabels`.
- `addLabels(n, names)`: adds them. An empty list changes nothing. Missing: 404 `POST /issues/<n>/labels`.
- `removeLabel(n, name)`: takes the label off (folded match). A missing n or a label not on it is ok, as the real client takes a 404.
- `listRepoLabels()`: the repo labels in the order they were added.
- `ensureLabels(set)`: adds each label of the set whose name is not there (folded), with its color and description, in order; never changes one that is there; gives the added names. A name twice in the set is added once.

PRs (D-062, D-063, memory `github/mark-ready-rest.md`):

- `openPullRequest(input)`: a new open PR with the next number, `head_ref` `head`, `base_ref` `base`, `draft` (default `false`), `head_sha` a made-up sha, `merged` false, `merged_at` null, no labels, `mergeable` true, `mergeable_state` `clean` (`draft` for a draft), author as in `createIssue`. An open PR with the same head and base already there: 422 `POST /pulls`.
- `getPullRequest(n)`: the PR. Missing, or an issue number: 404 `GET /pulls/<n>`.
- `listPullRequests(query?)`: `state` default `open`; `head`: equal to `head_ref`. Newest first. As a list answer has no mergeable fields, each has `mergeable` null and `mergeable_state` `''`.
- `markReady(n)`: missing or an issue number: 404 `PATCH /pulls/<n>`. A draft stays a draft and rejects with `GitHubApiError` `GitHub left #<n> a draft: the REST API cannot mark a pull request ready. Mark it ready on github.com.`, status 200, method `PATCH`, path `/pulls/<n>`, `tries` 0. Else gives the PR.
- `mergePullRequest(n, { sha, title, method = 'squash' })`: missing or an issue number: 404 `PUT /pulls/<n>/merge`. Then, in this order:
  1. Not open (closed or merged), a draft, or `mergeable` false: rejects with `GitHubApiError` status 405, `PUT`, the merge path, `tries` 1, message `GitHub did not merge #<n>: it is not mergeable. GitHub answered 405 to PUT <path>: Pull Request is not mergeable.`
  2. `sha` is not the PR's `head_sha`: status 409, message `GitHub did not merge #<n>: the head changed since the check. GitHub answered 409 to PUT <path>: Head branch was modified. Review and try the merge again.`
  3. Else: the PR is closed, `merged` true, `merged_at` the clock; gives `{ sha }`, a new made-up sha. `mergeable` null does not refuse.

Comments (D-064, D-065):

- `listComments(n)`: oldest first by `created_at`; equal times keep the order made. Missing: 404 `GET /issues/<n>/comments?per_page=100`.
- `createComment(n, body)`: a new comment, author as in `createIssue`, `created_at` and `updated_at` the clock. Missing: 404 `POST /issues/<n>/comments`.
- `updateComment(id, body, options?)`: without `force: true`, the guard: no login rejects at once; a missing id is a 404 `GET /issues/comments/<id>`; an author of `''` or not the login (folded) rejects. Then a missing id is a 404 `PATCH /issues/comments/<id>`. Sets `body`, and `updated_at` to the clock; `created_at` stays.

Blocked-by (D-066, D-067, memory `github/blocked-by-rest-facts.md`):

- `listBlockedBy(n)`: the blockers as `Issue`s, each with its state now, in the order linked. Missing n: 404 `GET /issues/<n>/dependencies/blocked_by?per_page=100`.
- `addBlockedBy(n, blocker)`: missing blocker: 404 `GET /issues/<blocker>` (the real client reads the blocker first). Missing n: 404 `POST /issues/<n>/dependencies/blocked_by`. `n` equal to `blocker`: 422, same method and path. A link already there: ok, nothing changes.
- `removeBlockedBy(n, blocker)`: missing blocker: 404 `GET /issues/<blocker>`. Missing n: 404 `GET /issues/<n>/dependencies/blocked_by?per_page=100` (the real client's read back fails there). A link that is not there: ok.

## Out of scope

- The milestone calls and `Milestone` objects (HL-314) and the CI call (HL-311). They are not in `GitHubClient` yet; their tasks add them to the fake. The fake keeps an issue's milestone number as given and checks no milestone exists.
- The scene builder (HL-317) and recorded fixtures (HL-318).
- `totalBlockedBy` on `Issue` (HL-313). The fake gives both counts through `blockedBySummary`.
- Closing issues named by `Closes #n` when a PR merges.
- A way to make a call fail on purpose, retries, rate limits, network errors and pages: those live under the client, in `request`.
- The real client's deep argument checks (objects, label lists, branch names, sha form, Proxy traps).
- Blockers in another repo.
- Any change to `src/`.

## Acceptance items

| # | Item | Proof |
| --- | --- | --- |
| 1 | `FakeGitHub` implements every method of `GitHubClient`, checked by the type system: the test assigns `new FakeGitHub()` to a `GitHubClient` variable, and `npm run typecheck` passes. | command: `npm run typecheck` exits 0 |
| 2 | Issues and PRs share one number sequence; ids are `1000000 + number`; `getIssue` gives a PR as an issue; `listIssues` drops PRs; `getPullRequest` on an issue number is a 404. | test |
| 3 | Blocker counts: `blockedBySummary` gives `blocked_by` (open) and `total_blocked_by` (all); closing a blocker lowers `blocked_by` only; `listBlockedBy` shows each blocker's state now; a repeat add and a remove of a missing link are ok; a self link is a 422. | test |
| 4 | Merge state: a merge closes the PR, sets `merged` true and `merged_at` the clock, and gives a made-up sha; the 405 cases (closed, merged, draft, `mergeable` false) and the 409 case reject with the spec's errors; `markReady` on a draft rejects with the spec's error. | test |
| 5 | The write log: each of the 13 write calls adds one `{ call, args }` entry when it starts, also when it then rejects; reads, seeds and fake-only reads add nothing; entries and args are frozen copies. | test |
| 6 | The clock: `now()` starts at `start` and works unbound; `advance` moves it and refuses a negative or not finite value; created and updated times are ISO UTC with no milliseconds. | test |
| 7 | The guards of `updateIssue` and `updateComment` reject with the spec's `HydraError` `USAGE` messages; `force` and a matching login (folded) pass. | test |
| 8 | Labels: a missing label is added to the repo with `ededed`; names match folded; `removeLabel` of a missing label or issue is ok; `ensureLabels` adds only missing ones and gives their names. | test |
| 9 | Errors: each 404, 422, 405 and 409 is a `GitHubApiError` with the spec's status, method, path, `tries` and message; a bad number and a value outside a closed set reject with the real `TypeError` message; no call throws synchronously, each rejects. | test |
| 10 | Given values are frozen, have exactly their type's keys, and do not change when the fake changes later. | test |
| 11 | `CONTRIBUTING.md` points to the fake: the line no longer says it comes later, and names `test/support/fake-github.ts`. | command: `grep -n "fake-github" CONTRIBUTING.md` prints the line; `grep -c "comes later (HL-316)" CONTRIBUTING.md` prints 0 |
| 12 | Every check passes: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`. | command: each exits 0 |
| 13 | The diff touches only `test/support/`, `CONTRIBUTING.md`, `.hydraloop/specs/HL-316/` and `.hydraloop/memory/` (not `archive/`). | command: `git diff --name-only origin/main...HEAD \| grep -Ev '^(test/support/\|CONTRIBUTING\.md$\|\.hydraloop/specs/HL-316/\|\.hydraloop/memory/)'` prints nothing, and `git diff --name-only origin/main...HEAD \| grep -c '^\.hydraloop/memory/archive/'` prints 0 |
| 14 | Lists: `listIssues` filters by `state` (default open, `all`), `labels` (every one, folded) and `milestone`, newest first; `listPullRequests` filters by `state` and `head`, newest first, with `mergeable` null and `mergeable_state` `''`; `listComments` is oldest first by `created_at`, equal times in the order made; `listRepoLabels` is in the order added. | test |
| 15 | Changes: `updateIssue` `labels` replaces every label and `milestone: null` clears it; `closeIssue` on a PR closes it with `merged` false; `updateComment` keeps `created_at` and sets `updated_at`; `openPullRequest` refuses a second open PR with the same head and base (422); the seed defaults hold, and a seeded PR with `merged` and `state: 'open'` throws. | test |
| 16 | `decisions.md` holds the two draft decisions. | command: `grep -c "FakeGitHub" .hydraloop/specs/HL-316/decisions.md` and `grep -c "blockedBySummary" .hydraloop/specs/HL-316/decisions.md` each print 1 or more |

## Settled after the test spec

The tester listed eight gaps. Each is settled here; none changes a test.

1. The made-up sha counter is written in hex, padded to 40 digits (the 10th is `...000a`). A seed with its own `head_sha` does not use a counter value.
2. The array a list call or `ensureLabels` gives is a plain array, as the real client gives. Its items, and the arrays inside them, are frozen.
3. A seed call gives a frozen snapshot, like a client call.
4. The constructor's and `advance`'s `TypeError` messages are not pinned.
5. A PR number in `seedBlockedBy`, `blockedBySummary` or the blocked-by calls is not checked: it is treated as an issue.
6. Check order: the checks run in the order the spec lists them for each call; a bad argument comes before a 404.
7. A seed may set `author: ''`, so a test can reach the guard's empty-author case.
8. `createIssue` and `ensureLabels` cannot reject in the fake except through a failed copy.
