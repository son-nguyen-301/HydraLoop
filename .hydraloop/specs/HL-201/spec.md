# Spec: HL-201

## Goal

One zod schema checks every block of `hydraloop.yaml` and gives the typed `RepoConfig`, so a bad config can stop a run before it touches GitHub.

## In scope

- `src/core/config/schema.ts` as `design.md` says, re-exported from `src/core/index.ts`.
- zod and yaml as dependencies.
- `test/core/config/schema.test.ts` and the fixture `test/fixtures/config/homereel.yaml`.

## Out of scope

- Reading the file and the error lines that name the field and the file (HL-202).
- The warnings for unknown keys (HL-202). Here the schema only lets them through and lists the known keys.
- `hydraloop config check` (HL-203), the JSON Schema (HL-204), the global config and the merge (HL-205, HL-206).
- Parsing durations, starting the app, the allow list matcher, model routing (HL-711, HL-706, HL-714, E14).

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | (a) The Homereel-shaped fixture, with every block from story 2.1, parses. (b) A file with only repo, owner and id parses, and the result holds every default: limits daily 30, review_rounds 3, stale_lock_minutes 90, max_new_issues 3; merge.wait_for_ci true; memory.dir `.hydraloop/memory`; shape.review_rounds 2. Keys with no default (merge.method, paused, after_merge.on_fail and the rest) are absent. (c) A limits block with only daily 5 gets the other three limits defaults, and a merge block with only method merge gets wait_for_ci true. |
| 2 | test | This repo's own `hydraloop.yaml` parses with no change, and its values come through (limits.daily 30, planning sprint, runbook 0.1 as a number, trigger claude-routine). A file with `runbook: 1.0` gives the number 1, and one with `runbook: "1.0"` gives the string "1.0"; the test records both on purpose. |
| 3 | test | A bad trigger value is rejected with an issue at path `trigger`. A missing owner is rejected with an issue at path `owner`. A missing repo and a missing id are rejected the same way. |
| 4 | test | id: `HL`, `ABCDE` pass; `H`, `ABCDEF`, `hl`, `H1` fail. branch: `hl` passes; `HL`, `h l`, `hl/x`, `hl-2`, empty fail. repo: `son-nguyen-301/HydraLoop` passes; `HydraLoop`, `a/b/c`, `/x`, empty fail. |
| 5 | test | ops.allow, checks and before_build take only commands; ops.never takes only lines. In each, a two-line entry, an empty entry, an entry of only spaces and a non-string fail. In the command lists, an entry with a space at the start or end fails. |
| 6 | test | trigger, planning, notify (as a string and as a block's channel) and after_merge.on_fail accept each allowed value and reject any other. A notify block with no channel fails; one with channel ntfy, server and topic passes. |
| 6b | test | run without start fails. after_merge without wait_for fails; wait_for accepts release and deploy and rejects any other. Durations in run.timeout, after_merge.every and after_merge.timeout: `60s`, `30m`, `2h`, `120` pass; `1h30m`, `0`, `0s`, `-5`, `10d`, `1.5` fail. |
| 7 | test | Unknown keys are kept: an unknown top-level key and an unknown key inside limits, shape, run and models pass and stay in the result. `REPO_CONFIG_KEYS` is exactly the 26 block names from story 2.1 (runbook, repo, owner, approvers, notify, id, branch, trigger, setup, checks, rules, guard_paths, live, limits, planning, merge, models, memory, shape, run, smoke, ops, before_build, after_merge, never, paused) plus runner, person, workdir, base and found_id_start. Each object block's sub-schema keys equal its `BLOCK_KEYS` entry. `BLOCK_KEYS.limits` is exactly daily, review_rounds, stale_lock_minutes, max_new_issues; `BLOCK_KEYS.shape` is exactly review_rounds, ui_paths, approver_approves, migration_paths, service_paths; `BLOCK_KEYS.ops` is exactly setup, ready_line, allow, never. shape.migration_paths, shape.service_paths and rules.tool_check_after are known keys and are checked (a number in migration_paths fails). |
| 8 | test | models is a checked shape: a default, a role or a fallback entry not written as `agent/model` fails; roles as a list fails; advisor as a model and as a block (model, when, max_per_run) passes; advisor.max_per_run 0 fails; escalate with to `claude-code/opus` passes and with to `opus` fails. |
| 9 | test | The type test imports `repoConfigSchema`, `RepoConfig`, `limitsSchema`, `shapeSchema`, `opsSchema`, `afterMergeSchema` and `modelsSchema` from `src/core/index.ts`. `config.limits.daily` is typed `number`, and `config.trigger` is typed `"claude-routine" \| "github-actions" \| "local" \| undefined`. A `@ts-expect-error` line builds a `RepoConfig` with `limits: { ...config.limits, daily: "30" }`. `npm run typecheck` checks it. |
| 10 | command | `npm ls zod yaml` lists both, at the pinned ranges in `package.json`; the lockfile diff adds only zod and yaml; a plain `npm ci` works on the new lockfile. |
| 11 | command | The checks pass: `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`. `npm run lint` is not added yet. |
| 12 | live | Son pastes the design's own Homereel example over `test/fixtures/config/homereel.yaml` with no change, and `npm test` passes item 1 (a). This session cannot read the design doc. |
