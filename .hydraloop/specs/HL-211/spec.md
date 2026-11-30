# Spec: HL-211 - Read the old runner markers

Run 20261130-0838-9708. Depth small (label `size:small`), so this spec and the plan are self-checked. Son's answer in PR #424 (option a) gives the real comment text.

## Goal

`parseMarkers` reads the markers the old runner writes, maps each old kind to a hydraloop kind, and marks them `legacy: true`. The core never writes them.

## What the old markers look like

Son pasted three real comments from son-nguyen-301/hydrakit, PRs #192 and #196 (PR #424, 2026-11-30 02:32 UTC). Each ends with a marker that has a prefix, a kind and no fields:

- `<!-- hk-loop:claim -->`
- `<!-- hk-loop:review -->`
- `<!-- hk-loop:fixed -->`

The issue and the epics (E02 story 2.4, E05 HL-5xx claim-stale, E11 migrate guard, E12 HL-1206) call them `runner:` markers. The real prefix is `hk-loop:`. The section of the old LOOP.md that lists every old kind was not pasted (the answer still holds `<paste the section>`).

## In scope

1. `src/core/markers/legacy.ts`: the old prefixes, `hk-loop` and `runner`, and a table old kind to new kind, built from the real text: `claim` to `claim`, `review` to `review`, `fixed` to `fixed`. The table is a null-prototype lookup; prototype keys such as `__proto__`, `toString` and `constructor` are not old kinds.
2. `parseMarkers` finds old frames as well as `hydraloop:` frames, in one pass, in text order. An old frame has the same limits as a `hydraloop:` frame (D-019): lower-case prefix, a kind of 1 to 64 of `A-Z a-z 0-9 _ -`, a fields part of at most 1024 characters with no `<!--`, `-->` or `--!>`, ended by the first `-->`.
3. An old marker comes back as a frozen object `{ kind: <new kind>, run, legacy: true }`, plus any field its fields part carries that is valid for the new kind (same read rules as D-019). `run` is the marker's own `run=` when it is valid, else the fixed text `legacy` (`LEGACY_RUN`). An old `run=` that breaks the run rule gives `marker field dropped: <new kind> run is not valid`, and the marker is kept. The kind is checked first: an unknown old kind is skipped whatever its fields hold. Key order: `kind`, `run`, the kept fields in `MARKER_TABLE` order, then `legacy`.
4. An old kind that is not in the table is skipped with the debug line `marker skipped: unknown old kind <prefix>:<kind>`. An old marker whose fields part does not parse is skipped with `marker skipped: old <prefix>:<kind> fields do not parse`. A field that breaks its rule is dropped and an unknown key is ignored, with the same debug lines as a `hydraloop:` marker.
5. A `hydraloop:` marker never has `legacy`, and text cannot set it (`legacy=true` stays an ignored key).
6. `writeMarker` still writes only `hydraloop:` markers.
7. `src/core/index.ts` exports the legacy module.
8. A draft decision in `decisions.md`.

## Out of scope

- Old kinds Son did not paste. They are skipped until the table gets them; a backlog issue asks Son for the list.
- Filling `at` from the comment time (HL-212), the lock rules (E05), status counts.
- Upper-case or mixed-case prefixes (`HK-LOOP:`): the `hydraloop:` frame is lower-case only too. Like a broken `hydraloop:` frame, such text is not a frame and gives no debug line.

## Old tests that change

Two HL-210 tests in `test/core/markers/index-frame.test.ts` say `runner:` is not a frame: the `'runner:' is not matched` row (line 127) and the `runner:claim run=old` line of "text around markers" (line 158). This task makes `runner:` a frame on purpose. Both keep their intent with a prefix that is not one (`oldbot:`), and `legacy.test.ts` covers `runner:`.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/markers/legacy.test.ts` parses the real comment text in `test/fixtures/markers/runner-comments.txt` (Son's three comments, byte for byte) into `claim`, `review` and `fixed`, each with `run: 'legacy'` and `legacy: true`, frozen. |
| 2 | test | The same test parses `runner:` frames the same way as `hk-loop:` frames, and keeps a valid `run=` and valid own fields of the new kind (for example `round=2` on `review`). |
| 3 | test | Old and new markers in one body come back in text order; a `hydraloop:` marker has no `legacy` key. |
| 4 | test | An unknown old kind (`hk-loop:landed`, `hk-loop:__proto__`, `hk-loop:toString`, `hk-loop:constructor`), an upper-case prefix, a frame that holds `<!--`, `--!>` or a fields part over 1024 characters, and old fields that do not parse are skipped, each with its debug line where item 4 of the scope names one. `parseMarkers` still never throws. |
| 5 | test | The legacy table: the three pairs, nothing else; the lookup returns null for any other value of any type, and the exports are frozen. `src/core/index.ts` gives the same exports. |
| 6 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` all pass. |
| 7 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/markers/`, `src/core/index.ts`, `test/core/markers/`, `test/fixtures/markers/`, `.hydraloop/specs/HL-211/` and `.hydraloop/memory/` (never `archive/`). |

## Design notes

- One frame regex with the prefix as a group, `(hydraloop|hk-loop|runner):`, so the order of mixed markers stays the text order and both prefixes keep the D-019 limits by construction.
- The old markers carry no run. `ParsedMarker.run` is a string, so a fixed `LEGACY_RUN = 'legacy'` fills it. A real run ID always starts with a date, so it never equals `legacy`. Readers tell old from new by `legacy`, not by `run`.
- Only the kinds in Son's real text go in the table, so no old name maps by a guess.
