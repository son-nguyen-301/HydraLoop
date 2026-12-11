# Investigation: HL-307 Label calls and ensureLabels

Issue #53. Story 3.2 (#50), epic E3 (#44), Sprint 2. Labels `P0`, `size:small`, `area:github`. Needs #52 (HL-306), closed.

## What exists today

- `src/core/github/client.ts` (D-056, D-059): the `GitHubClient` interface already has the four label calls: `addLabels(number, names)`, `removeLabel(number, name)`, `listRepoLabels()` and `ensureLabels(set)`, which gives the created names. `createClient` checks the options and builds `RestGitHubClient`.
- `src/core/github/rest-client.ts` (D-058, D-059): the five issue calls work. Its helpers `isObject`, `isNumber`, `readOwn`, `readNames`, `foldAscii`, `requestOptions`, `issuesPath` and `checkNumber` are module functions. The four label calls reject with `INTERNAL` `GitHubClient.<call> is not built yet (HL-307).` through `notBuilt`, and take no parameters.
- `src/core/github/types.ts` (D-057): `Label` is `{ name, color, description }`, readonly; `color` is six hex digits with no `#`, `description` is `''` when GitHub gives none.
- `src/core/github/request.ts` (D-052 to D-055): `request` and `paginate`. A POST is not retried on a 5xx unless `idempotent: true`. A failed call throws `GitHubApiError` with `status`. `fetch` gets the full URL as text, so a path segment `..` or `%2E%2E` is a dot segment the URL parser drops.
- `test/core/github/client.test.ts` (HL-305, changed in HL-306): items 6 and 7 still expect the four label calls to reject "not built yet". Once they work, these parts no longer hold.
- `src/core/index.ts`: the core barrel exports `github/types.js` and `github/client.js`.
- `docs/architecture.md` line 54: says the label calls reject with `INTERNAL` until HL-307.
- No HydraLoop label set exists in code. The repo has 12 of the 13 labels the story names (all but `parked`), with colors and descriptions.
- Backlog #451 (P3) holds the HL-306 review notes on a Proxy argument and a detached call. Memory `github/fixed-errors-cover-proxy-traps.md` says new argument checks should put the object check, the own-key check and the read in one `try`.

## What the issue asks

1. `addLabels(n, names)`, `removeLabel(n, name)`, `listRepoLabels()`, `ensureLabels(set)` in `rest-client.ts`.
2. The HydraLoop label set (name, color, description) in one file, `src/core/github/labels.ts`.
3. A 404 on `removeLabel` means the label was not there, and is fine.
4. `ensureLabels` lists the repo labels once and creates only the missing ones.
5. Acceptance: `test/core/github/labels.test.ts` checks that only missing labels are created and that an edited color is kept.

The story (3.2) adds: `addLabels` and `removeLabel` work on issues and PRs; `ensureLabels` never changes a label the owner edited; the set is loop-go, found-by-loop, task, manual, P0 to P3, pin, size:small, size:feature, size:full and parked, with fixed colors.

## Depth

**small** (the issue's `size:small` label). One area, `src/core/github/`. No new command or file format. The interface and the `Label` type are set by D-056 and D-057. One new file, `labels.ts`, holds data the issue names. Spec and plan are self-checked; the tester writes the tests and the code reviewers check them.

## Open questions, with the picks

- **What counts as "missing".** GitHub label names are unique without case. Pick: a set label is there when a repo label has the same name with only A-Z folded (D-039 fold). Two set items with the same folded name: the first one counts, the later one is skipped.
- **An empty name list in addLabels.** Pick: nothing is sent; it resolves.
- **Is addLabels safe to send twice.** Adding a label that is already there is a no-op, so pick `idempotent: true` (memory `github/writes-may-have-run.md` names adding labels). Creating a repo label is not: a second POST gets 422. It keeps the default (not retried on a 5xx).
- **The label name in the removeLabel path.** It goes through `encodeURIComponent`. A name of `.` or `..` would become a dot segment the URL parser drops, so the DELETE would hit another path. Pick: refuse `.` and `..` with a `TypeError`. A name with a lone surrogate cannot be encoded: also a `TypeError`.
- **Any 404 on removeLabel.** A missing issue also gives 404. The issue says a 404 is fine, so pick: any 404 resolves. Said in the decision.
- **The colors.** Pick the colors and descriptions the repo has today, and a gray for `parked`, which the repo does not have yet.
- **The barrel.** Pick: `src/core/index.ts` exports `labels.ts`, as it exports `types.ts`.
