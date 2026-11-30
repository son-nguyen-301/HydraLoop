# Spec: HL-212 - Find the latest marker of a kind in a comment list

Run 20261130-0905-3af3. Depth small (label `size:small`), so this spec and the plan are self-checked. The design (`design.md`) was approved in round 2.

## Goal

The core can ask a comment list "what is the latest marker of this kind" and "what is the last approved stage", counting only markers from trusted authors, so a stranger cannot fake a claim or a stage.

## In scope

1. `src/core/markers/query.ts`, pure, with `MarkerComment`, `MarkerQueryOptions`, `FoundMarker`, `APPROVED_STAGES`, `ApprovedStage`, `latestMarker` and `lastApprovedStage`, as `design.md` says.
2. Trust: only comments whose `author` is in `trustedAuthors` count. Logins are compared without ASCII case (only A-Z fold, so U+212A is not `k`; review round 1) and are not trimmed: ` son ` is not `son`. An entry that is not a non-blank string is ignored. No valid entry trusts nobody. A list that throws when read, at any entry, trusts nobody (fail closed).
3. Latest: the newest comment by `created_at`, compared in milliseconds; a tie goes to the later comment in the list; in one comment, the last marker of the kind in text order.
4. `at`: a chosen marker with no `at` gets the comment's `created_at`, with `atFromComment: true`; one with its own `at` keeps it, with `atFromComment: false`. Keys in `parseMarkers` order. The result and its marker are frozen; `comment` is the object given.
5. `lastApprovedStage`: the kind of the newest marker of a kind in `APPROVED_STAGES`, or `none`.
6. Old markers (D-038) count, with `legacy: true`.
7. Never throws. Bad `comments`, `kind` or `options` give `null` or `none`. A bad comment is skipped: not an object, a blank or non-string `author`, a `created_at` that breaks the time rule, a `body` that is not a string, or a getter that throws.
8. `src/core/markers/index.ts` exports its time rule as `isMarkerTime`: the same rule as before, plus a `typeof` string check, so a String object is not a time. `created_at` must be a string itself. `src/core/index.ts` exports the query module.
9. The draft decision in `decisions.md`.

## Out of scope

- Fetching comments (HL-310), the bot login (HL-308), the lock and its race check (HL-506, HL-510), the PR state (HL-405).
- `updated_at`, markers inside code spans, review verdicts from comment text.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/markers/query.test.ts`: latest wins. Across comments by `created_at` (in any list order), a time with milliseconds against one without, a tie goes to the later comment in the list, and in one comment the last marker in text order. The result has the marker and the same comment object, frozen. |
| 2 | test | The same file: an untrusted author's marker is ignored, even when it is the newest. Login case does not matter. An empty or bad `trustedAuthors` trusts nobody. `__proto__`, `toString` and `constructor` as logins or authors trust nothing by accident. A login with `[bot]` works. |
| 3 | test | The same file: `at` is filled from `created_at` with `atFromComment: true` when the marker has none (an old `hk-loop:claim` and a `hydraloop:` marker with no `at`), keys in `parseMarkers` order; a marker's own `at` is kept with `atFromComment: false`. Old markers come back with `legacy: true`. |
| 4 | test | The same file: `lastApprovedStage` gives the newest of the five resume kinds (not the furthest), ignores other kinds and untrusted authors, and gives `none` when there is none. |
| 5 | test | The same file: bad input never throws: `comments`, `kind` and `options` of wrong types, bad comments (each kind of bad field, a throwing getter) are skipped and good ones still count. |
| 6 | test | `src/core/index.ts` gives the same `latestMarker`, `lastApprovedStage`, `APPROVED_STAGES` and `isMarkerTime`; `APPROVED_STAGES` is frozen and in stage order; `isMarkerTime` keeps the old rule. |
| 7 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` all pass. |
| 8 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/markers/`, `src/core/index.ts`, `test/core/markers/`, `.hydraloop/specs/HL-212/` and `.hydraloop/memory/` (never `archive/`). |
