# Investigation: HL-211

Run 20261129-1600-16b1. Issue #33, story #30 (2.4), epic #19 (E2), Sprint 1.

## What exists today

- `src/core/markers/index.ts` (HL-210, D-019): `FRAME` (line 37) matches only lower-case `hydraloop:`. `parseMarkers` (line 377) never throws and skips an unknown kind. `splitMarkerFields` (line 183) is exported for this task to reuse.
- `src/core/markers/kinds.ts` (HL-209, D-018): `ParsedMarker<K>` (line 351) already has `legacy?: true` for this task. The 14 kinds are the design's.
- `.hydraloop/specs/HL-209/design.md`, "Write rule and read rule": it assumes the old `runner:` markers write only `run=`.
- `.hydraloop/specs/HL-210/design.md` line 158: "HL-211 adds the `runner:` prefix to the frame and maps old kinds, using `splitMarkerFields`, and sets `legacy`."
- Epics that read old markers: E05 line 313 (`runner:claim` counts for the lock), E11 line 617 (migrate guard), E12 line 200 (`runner:review` per PR for review rounds).
- `test/fixtures/` has no `markers/` folder yet.

## What the issue asks

1. A table old kind to new kind in `src/core/markers/legacy.ts`.
2. `parseMarkers` uses it when the prefix is `runner:`.
3. Old markers come back with `legacy: true`.
4. The core never writes old markers.
5. Proof: `test/core/markers/legacy.test.ts` parses real comment text copied from a current runner PR, kept in `test/fixtures/markers/runner-comments.txt`.

## Depth

small, from the `size:small` label. One area, no new command, no decision change.

## Open questions

1. **What do the old markers look like?** The current runners run in Son's other repos (Hydrakit and the others named in E12). No comment in this repo has a `runner:` marker (all issue, PR and review comments checked). The design doc is in Claude Docs, which this session cannot read. This run may not read another repo (hard rule 5, and the session's GitHub scope is this repo only). So the old kind names, their fields and the real comment text are not known. The epics name only `runner:claim` and `runner:review`.
2. Without real text the acceptance check ("parses real comment text copied from a current runner PR") cannot be met, and a made-up kind table would map the wrong names. This is an Ask Son (LOOP.md section 20: the task needs data from another repo).
