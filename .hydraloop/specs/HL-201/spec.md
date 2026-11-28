# Spec: HL-201

## Goal

One zod schema checks every block of `hydraloop.yaml` and gives the typed `RepoConfig`, so a bad config can stop a run before it touches GitHub.

## In scope

- `src/core/config/schema.ts` as `design.md` says, re-exported from `src/core/index.ts`.
- zod and yaml as dependencies.
- `test/core/config/schema.test.ts` and the fixture `test/fixtures/config/homereel.yaml`.

## Out of scope

- Reading the file and the error lines that name the field and the file (HL-202).
- The warning for an unknown top-level key (HL-202). Here the schema only lets it through.
- `hydraloop config check` (HL-203), the JSON Schema (HL-204), the global config (HL-205).
- Parsing durations, starting the app, the allow list matcher, model routing (HL-711, HL-706, HL-714, E14).

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | The Homereel-shaped fixture, with every block from story 2.1, parses. Where it leaves out limits, merge, memory and shape (or some of their keys), the result holds the defaults: daily 30, review_rounds 3, stale_lock_minutes 90, max_new_issues 3, merge.method squash, merge.wait_for_ci true, memory.dir `.hydraloop/memory`, shape.review_rounds 2, paused false. |
| 2 | test | This repo's own `hydraloop.yaml` parses with no change, and its values come through (for example limits.daily 30, planning sprint, runbook "0.1"). |
| 3 | test | A bad trigger value is rejected with an issue at path `trigger`. A missing owner is rejected with an issue at path `owner`. A missing repo and a missing id are rejected the same way. |
| 4 | test | id must be 2 to 5 capital letters (`HL`, `ABCDE` pass; `H`, `ABCDEF`, `hl`, `H1` fail). branch must be lower-case letters (`hl` passes; `HL`, `h l`, `hl/x`, empty fail). repo must be `owner/name`. |
| 5 | test | ops.allow takes only commands (one line, not empty, no space at the start or end); ops.never takes only lines. A two-line entry, an empty entry or a non-string fails in each. |
| 6 | test | planning, notify and after_merge.on_fail accept each allowed value and reject any other. |
| 7 | test | An unknown top-level key passes and stays in the result. An unknown key inside limits, merge, memory, shape, rules, run, ops or after_merge fails. An unknown key in models passes. |
| 8 | test | models is a checked shape: a model not written as `agent/model` fails; a wrong type for roles fails. |
| 9 | test | `RepoConfig` types the parsed config: a type test reads `config.limits.daily` as a number and `config.trigger` as the trigger union, under `npm run typecheck`. |
| 10 | command | `npm ls zod yaml` lists both, at the pinned ranges in `package.json`, and a plain `npm ci` works on the new lockfile. |
| 11 | command | The checks pass: `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`. `npm run lint` is not added yet. |
| 12 | live | Son checks that the design's own Homereel example passes the schema with no change. This session cannot read the design doc. |
