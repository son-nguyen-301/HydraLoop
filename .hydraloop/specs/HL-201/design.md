# Design: HL-201

## Parts

One new file, `src/core/config/schema.ts`. It holds zod schemas and nothing else: no file reads, no YAML parsing, no output. HL-202 reads the file, parses the YAML and runs the schema. `src/core/index.ts` re-exports it.

## Exports

- `repoConfigSchema`: the schema for the whole repo file.
- `RepoConfig = z.infer<typeof repoConfigSchema>`: the parsed config, defaults filled.
- `RepoConfigInput = z.input<typeof repoConfigSchema>`: what a file may hold.
- `REPO_CONFIG_KEYS`: the top-level keys the schema knows. HL-202 warns on any other key.
- The value lists: `TRIGGERS`, `PLANNING_MODES`, `NOTIFY_CHANNELS`, `ON_FAIL_ACTIONS`, `MERGE_METHODS`, `WAIT_FOR_KINDS`.
- One sub-schema per block: `rulesSchema`, `limitsSchema`, `mergeSchema`, `modelsSchema`, `memorySchema`, `shapeSchema`, `runSchema`, `opsSchema`, `afterMergeSchema`. `smoke` and `before_build` are lists, so they have no object schema.

## Value kinds

- **line**: a string of one line, not empty.
- **command**: a line with no space at the start or end. ops.allow, ops.setup, before_build, setup, run.start, run.seed, run.stop and after_merge.poll are commands.
- **duration**: a whole number of seconds, or a string like `60s`, `30m` or `2h`. HL-711 turns it into a number.
- **model**: `agent/model`, for example `claude-code/sonnet`.

## The data

Top level (unknown keys are kept, so HL-202 can warn on them):

| Key | Kind | Required | Default |
| --- | --- | --- | --- |
| runbook | string or number, kept as a string | no | — |
| repo | `owner/name` | yes | — |
| runner, person, workdir, base | line | no | — |
| owner | line | yes | — |
| approvers | list of lines | no | — |
| notify | `agent-push`, `ntfy`, `telegram`, `none` | no | — |
| id | 2 to 5 capital letters | yes | — |
| branch | lower-case letters only | no | — |
| found_id_start | whole number, 1 or more | no | — |
| trigger | `claude-routine`, `github-actions`, `local` | no | — |
| setup, before_build | list of commands | no | — |
| checks, guard_paths, live, smoke, never | list of lines | no | — |
| rules, models, run, ops, after_merge | block | no | — |
| limits, merge, memory, shape | block | no | every inner default |
| planning | `queue`, `sprint` | no | — |
| paused | true or false | no | false |

Blocks (an unknown key inside a block is an error, except in `models`):

- **rules**: hard, conventions (lists of lines); design_system, principles (line or null).
- **limits**: daily 30, review_rounds 3, stale_lock_minutes 90 (each a whole number, 1 or more); max_new_issues 3 (0 or more).
- **merge**: method `squash` (or `merge`, `rebase`); wait_for_ci true; owner_paths [] (lines).
- **memory**: dir `.hydraloop/memory`.
- **shape**: ui_paths [] (lines); review_rounds 2; approver_approves [] (lines).
- **models** (checked shape only, E14 gives it meaning; unknown keys kept): default, advisor (model); effort (map of line to line); roles (map of line to model); escalate, fallback (any value).
- **run**: start (command, required); wait_for (line); timeout (duration); seed, stop (commands).
- **ops**: setup (command); ready_line (line); allow (list of commands, default []); never (list of lines).
- **after_merge**: wait_for (`release` or `deploy`, required); poll (command); every, timeout (durations); done_when (line or a map); on_fail (`stop-and-alert`, default `stop-and-alert`).

## Choices

- **Unknown keys.** Options: (a) keep them everywhere, (b) reject them everywhere, (c) keep them at the top level and in `models`, reject them inside other blocks. Pick (c). The story wants a warning, not an error, for an unknown top-level key, so a newer file loads in an older core. Inside a block, a typo like `limits.dailly` would silently lose a value, so it stops the run. `models` belongs to E14, which will add keys.
- **Block defaults.** zod 4 `.default(value)` returns the value as is and skips the inner defaults. A block uses `.prefault({})`, which parses `{}` and so fills each inner `.default()`.
- **Required inside optional blocks.** run.start and after_merge.wait_for are required only when their block is there. A repo with no server leaves ops, before_build and after_merge out.
- **No transforms beyond runbook.** Durations stay as written. HL-711 parses them.

## What changes for other modules

- `package.json`: zod and yaml as dependencies. yaml is used by the test here and by HL-202.
- HL-202 (loader) uses `repoConfigSchema`, `REPO_CONFIG_KEYS` and maps a failed parse to `CONFIG_INVALID`.
- HL-706, HL-711 and HL-715 extend `runSchema`, `afterMergeSchema` and `opsSchema`. E14 extends `modelsSchema`.

## Risk

The design's Homereel example could hold a key or a value this design does not know. The schema then rejects it. Son's live check catches it, and the fix is a small change to one sub-schema.
