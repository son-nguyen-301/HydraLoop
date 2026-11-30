# Tests: HL-211

Run 20261130-0838-9708. The tester wrote these before the build. All tests are in `test/core/markers/legacy.test.ts` (164 tests, vitest). Items 6 and 7 are command proofs, not tests.

## The fixture

`test/fixtures/markers/runner-comments.txt` holds the three real comments Son pasted in PR #424 (comment 7267094379), from son-nguyen-301/hydrakit PRs #192 and #196. Each is the text inside its `~~~` fence, byte for byte, CRLF line ends kept. A line of `=====` splits them. Prettier and ESLint skip `test/fixtures/`, so the file stays as pasted. The top comment of the test file names the same source.

| Comment | Starts with | Marker |
| --- | --- | --- |
| 1 | `Claimed by a task runner run at 00:56 UTC.` | `<!-- hk-loop:claim -->` |
| 2 | `Review round 1 (general): approve.` | `<!-- hk-loop:review -->` |
| 3 | `Fixed in 5b0a107:` | `<!-- hk-loop:fixed -->` |

## Which test proves which item

`run legacy` below means `run: 'legacy'` (`LEGACY_RUN`). "No line" means the debug hook got nothing.

| Item | describe block (tests) | Input | Expected |
| --- | --- | --- | --- |
| 1 | `item 1: the real runner comments` (8) | The fixture: 3 parts, each with one `<!--` and one `-->`, the footer, CRLF line ends | The fixture is as pasted |
| 1 | same | Each comment alone | `[{ kind: 'claim' / 'review' / 'fixed', run: 'legacy', legacy: true }]`, `Object.keys` exactly `['kind', 'run', 'legacy']` in that order, frozen, no line |
| 1 | same | The whole file as one body | claim, review, fixed in that order, each frozen, no line |
| 1 | same | Each comment vs `<!-- hydraloop:<kind> run=legacy -->` | The same object plus `legacy: true` |
| 1 | same | The file with LF line ends, and with CRLF | Both give claim, review, fixed with `run: 'legacy'` and `legacy: true` |
| 2 | `item 2: runner: frames read like hk-loop: frames` (25) | `<!-- hk-loop:<k> -->` and `<!-- runner:<k> -->` for claim, review, fixed | `{ kind: k, run: 'legacy', legacy: true }`, frozen, no line |
| 2 | same | `<!--runner:claim-->`, tab, line feed and extra spaces, both prefixes | The same claim marker |
| 2 | same | `<!-- <prefix>:review run=20261130-0412-a3f9 round=2 -->` | `{ kind: 'review', run: '20261130-0412-a3f9', round: 2, legacy: true }`, keys `['kind', 'run', 'round', 'legacy']`, frozen, no line |
| 2 | same | `review stage=plan at=... round=3 run=...`; `fixed round=1`; `claim at=...` | Every valid own field kept, with `legacy: true`; the review keys are exactly `['kind', 'run', 'at', 'round', 'stage', 'legacy']` (kind, run, kept fields in `MARKER_TABLE` order, then legacy) |
| 2 | same | `review run=<bad> round=2`, bad = `"bad run"`, `-x`, `""`, 65 characters | Kept, with `run: 'legacy'` (`LEGACY_RUN`), `round: 2`, keys `['kind', 'run', 'round', 'legacy']`, frozen; lines exactly `['marker field dropped: review run is not valid']` |
| 2 | same | `<prefix>:claim run=-x` | `{ kind: 'claim', run: 'legacy', legacy: true }`; line `marker field dropped: claim run is not valid` |
| 2 | same | `review run=... at=... round=2 stage=spec` after `runner:` and after `hk-loop:` | Both give `{ kind: 'review', run, at, round: 2, stage: 'spec', legacy: true }` |
| 2 | same | `<prefix>:claim legacy=false kind=review run=...` | `{ kind: 'claim', run, legacy: true }`; lines `marker key ignored: claim legacy`, `marker key ignored: claim kind` |
| 3 | `item 3: old and new markers in one body` (6) | One body of `hydraloop:`, `hk-loop:` and `runner:` markers, two on one line | All 7 in text order; only the old ones have own `legacy`; all frozen; no line |
| 3 | same | `hydraloop:review ... legacy=true` then `hk-loop:review` | The first has no `legacy` key; line `marker key ignored: review legacy` |
| 3 | same | `<!-- hydraloop:claim run=legacy -->` | `{ kind: 'claim', run: 'legacy' }`, no `legacy` key |
| 3 | same | `<!-- hydraloop:claim -->` next to `<!-- hk-loop:claim -->` | Only the old one; line `marker skipped: claim has no valid run` |
| 3 | same | Skips, drops and ignores mixed across old and new | The 7 lines in text order (see the test) |
| 3 (scope 6) | same | `writeMarker` for claim, review, fixed | Text starts `<!-- hydraloop:`, never `hk-loop:` or `runner:`; parses back with no `legacy` |
| 4 | `item 4: what is skipped` (80) | `<prefix>:<k>` for k = landed, `__proto__`, toString, constructor, hasOwnProperty, valueOf, built, investigated, stop, Claim, CLAIM | `[]`; line `marker skipped: unknown old kind <prefix>:<k>` |
| 4 | same | `<prefix>:landed run="x` and `<prefix>:__proto__ round=1 round=2` (unknown kind and fields that do not parse) | `[]`; lines exactly `['marker skipped: unknown old kind <prefix>:<k>']`: the kind is checked first |
| 4 | same | `hk-loop:landed run=... pr=12` | `[]`; the same unknown old kind line |
| 4 | same | Prototype kinds with a `polluted=yes` field | `Object.prototype` keeps the same keys |
| 4 | same | `HK-LOOP:`, `Hk-Loop:`, `Runner:`, `RUNNER:`, `hk_loop:`, `hkloop:`, `runners:`, `xrunner:`, `old-runner:`, a word before the prefix, a space after the colon, no colon, no kind, `<--`, `claim/x`, a 65-character kind | `[]`, no line |
| 4 | same | `runner:` with a 64-character kind | `[]`; the unknown old kind line |
| 4 | same | `<!-- <prefix>:claim <!-- x -->`; the same before a good old marker | `[]`, no line; only the inner good marker |
| 4 | same | `<!-- <prefix>:claim --!> -->`; the same before a good old marker | `[]`, no line; only the good marker |
| 4 | same | `<!-- <prefix>:review --> round=2 -->` | The fields part ends at the first `-->`: no round |
| 4 | same | A fields part of 1024, 1025 and 5000 characters | 1024: kept, line `marker key ignored: claim probe`. 1025: skipped, the next good one found, no line. 5000: `[]` |
| 4 | same | Old fields that do not parse: unclosed quote (on run and on a field), no `=`, a key twice, an upper-case key, `\q`, a short `\u`, text after a closing quote, a quote in a bare value | `[]`; line `marker skipped: old <prefix>:<k> fields do not parse` |
| 4 | same | `review round=0 stage=build`; `claim at=2026-02-30T00:00:00Z` | Field dropped; lines `marker field dropped: review round is not valid`, `... review stage ...`, `marker field dropped: claim at is not valid` |
| 4 | same | `claim round=2 constructor=x tostring=y` | Keys not set; lines `marker key ignored: claim round`, `... constructor`, `... tostring` |
| 4 | same | Values `SECRET1` to `SECRET4` in an old marker | No line shows a value |
| 4 | same | All the bad bodies above, the fixture, non-string text, a debug hook that throws | Never throws; non-string gives `[]`; a throwing hook changes no result |
| 4 | same | 65,536-character bodies of old-frame starts | `[]` in under 1 second |
| 5 | `item 5: the legacy table and exports` (45) | `LEGACY_PREFIXES`, `LEGACY_RUN` | `['hk-loop', 'runner']`, frozen; `'legacy'` |
| 5 | same | `LEGACY_KINDS` | Exactly the pairs claim, review, fixed (each to itself), in any order; each new kind is a marker kind |
| 5 | same | Writes to the list, a pair and the prefixes | `Object.isFrozen` true; each write throws a TypeError; the lookups do not change |
| 5 | same | `legacyKind` of the three old kinds, and of each pair | The new kind |
| 5 | same | `legacyKind` of every other marker kind, other strings (case, spaces, prefixed), prototype keys, numbers, NaN, BigInt, booleans, null, undefined, objects (plain, no prototype, `toString` gives claim, cyclic), a String object, arrays (`['claim']` too), symbols, a function | `null` (never undefined) |
| 5 | same | `isLegacyPrefix` | true for `hk-loop` and `runner`; false for `hydraloop`, other case, with colon, prototype keys and non-strings |
| 5 | same | `src/core/index.ts` vs `src/core/markers/legacy.ts` | Each of the five exports is the same value (`toBe`); `core.parseMarkers` reads old markers |
| 6 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check` | All pass |
| 7 | command | `git diff --name-only origin/main...HEAD` | Only the paths spec item 7 names |

## Run before the build

`npx vitest run test/core/markers/legacy.test.ts` fails now, as it should. The suite does not load: `Error: Cannot find module '../../../src/core/markers/legacy.js'` (Test Files 1 failed, Tests: no tests). `npx prettier --check` passes. `npx eslint` fails only with `no-unsafe-*` errors that come from the missing module (its imports are error typed). `npx vitest run test/core/markers/index-frame.test.ts` passes with the `oldbot:` change (37 tests); prettier and eslint pass on it.

## An approved HL-210 test file changes

`test/core/markers/index-frame.test.ts` is HL-210's, already approved. Two spots in it used `runner:` as a prefix that is not a frame: the `'runner:' is not matched` row (line 127) and the `<!-- runner:claim run=old -->` line of "text around markers" (line 158). This task makes `runner:` a frame on purpose (spec, "Old tests that change"), so both now use `oldbot:`, which keeps their intent. Only those two lines change. `legacy.test.ts` covers `runner:`.

## Notes for the builder

- A bad old `run=` gives exactly `marker field dropped: <new kind> run is not valid`, and the marker is kept with `run: 'legacy'`. A missing old `run=` gives no line.
- The kind is checked before the fields: an unknown old kind gives only `marker skipped: unknown old kind <prefix>:<kind>`, even when its fields do not parse.
- The tests check the key order of an old marker: `kind`, `run`, the kept fields in `MARKER_TABLE` order, then `legacy`.
- The order of the pairs in `LEGACY_KINDS` is not fixed. The tests compare the pairs in any order.
- Before the build, the file does not load (no `legacy.ts`). The negative tests (not a frame, the large bodies, `hydraloop:` behaviour, `writeMarker`) pass once `legacy.ts` exists, and must still pass after the build.

## Approved test files

Approved by test spec review round 2 (run 20261130-0838-9708). `git hash-object` of each:

- `test/core/markers/legacy.test.ts`: `9bfd1691018a4ac5931b4efdb596f2836d1722cd`
- `test/core/markers/index-frame.test.ts`: `ec05d9766e8e6ed5c2f06ae172a9d76e75f3c91a`
- `test/fixtures/markers/runner-comments.txt`: `5f471be555fb9478f5bc3cbf9df959e51de29bcf`
