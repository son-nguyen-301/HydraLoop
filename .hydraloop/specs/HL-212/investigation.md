# Investigation: HL-212

Run 20261130-0905-3af3. Issue #34, story #30 (2.4), epic #19 (E2), Sprint 1. Needs #32 (HL-210, closed). No blocked-by link is open.

## What exists today

- `src/core/markers/index.ts` (HL-210, D-019): `parseMarkers(text, { debug })` returns every marker in one body, in text order, each a frozen `ParsedMarker`. It never throws. Its top comment says "the latest marker of a kind is HL-212's". The time rule `isTime` (strict UTC ISO 8601, a real time) is private to the module.
- `src/core/markers/kinds.ts` (HL-209, D-018): `ParsedMarker<K>` has `kind`, `run`, an optional `at`, an optional `legacy` and the kind's own fields. `COMMON_MARKER_FIELDS` says of `at`: "on read, the comment time fills a gap (HL-212)". The five resume kinds (`investigated` and the four `*-approved`) name the reader "resume, last approved stage (hydraloop queue)".
- `src/core/markers/legacy.ts` (HL-211, D-038): old `hk-loop:` and `runner:` markers map to `claim`, `review` and `fixed`, carry no `at`, and come back with `legacy: true`.
- `src/core/index.ts`: the barrel exports `markers/kinds.js`, `markers/index.js` and `markers/legacy.js`.
- `.hydraloop/specs/HL-209/design.md` line 111 and 207, `.hydraloop/specs/HL-210/design.md` line 117, 159 and 168: HL-212 calls `parseMarkers` per comment, fills `at` from `created_at`, and counts only trusted authors (markers in code spans are not skipped by the parser, so trust is the guard).
- No `src/core/github/` yet. HL-310 (Sprint 2) will return comments with author, created_at, updated_at and body, oldest first. HL-308 (Sprint 2) gives the bot login.
- Callers later: HL-405 (`src/core/queue/pr-state.ts` uses `latestMarker` and `lastApprovedStage`), HL-406 (claim from PR or issue comments), HL-510 (`newestClaim`, old claims count, comment time when the marker has none).

## What the issue asks

1. `latestMarker(comments, kind, { trustedAuthors })`: the latest marker of a kind and the comment it came from. A comment is (author, created_at, body).
2. `lastApprovedStage(comments)`: `investigated`, `design-approved`, `spec-approved`, `plan-approved`, `tests-approved` or `none`.
3. Markers from authors not in `trustedAuthors` are ignored, so a stranger cannot fake a marker.
4. File: `src/core/markers/query.ts`. Proof: `test/core/markers/query.test.ts` checks latest wins and an untrusted author's marker is ignored.

## Depth

small, from the `size:small` label. One area (`src/core/markers/`), no new command or file format, no decision change. It adds an API that E4 and E5 build on, so, as HL-209 and HL-210 did, this run writes a short design and has it reviewed. Spec and plan are short and self-checked.

## Open questions, with the pick

1. **Trust for `lastApprovedStage`.** The issue's signature has no options, but item 3 says untrusted markers are ignored. Pick: it takes the same `{ trustedAuthors }`, so a stranger cannot move a task's stage.
2. **What "latest" means.** Pick: the newest comment by its `created_at` (server time), and in one comment the last marker in text order. The marker's own `at` is written by the run and can be missing (old markers); the comment time is always there.
3. **Bad input.** Pick: never throw, like `parseMarkers`. A comment with a bad author, time or body is skipped. No trusted author means nothing counts (fail closed).
4. **Login case.** GitHub logins are not case sensitive. Pick: compare them without case.
