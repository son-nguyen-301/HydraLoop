# Design: HL-201

## Parts

One new file, `src/core/config/schema.ts`. It holds zod schemas and nothing else: no file reads, no YAML parsing, no output. HL-202 reads the file, parses the YAML and runs the schema. `src/core/index.ts` re-exports it.

## Exports

- `repoConfigSchema`: the schema for the whole repo file.
- `RepoConfig = z.infer<typeof repoConfigSchema>`: the parsed config, defaults filled.
- `RepoConfigInput = z.input<typeof repoConfigSchema>`: what a file may hold.
- `REPO_CONFIG_KEYS`: the top-level keys the schema knows.
- `BLOCK_KEYS`: one entry per top-level object block (notify in its block form, rules, limits, merge, models, memory, shape, run, ops, after_merge), with the keys the schema knows. HL-202 warns on any key in neither list. Records (models.effort, models.roles, after_merge.done_when as a map) and nested blocks (models.advisor, models.escalate) take any key and are never warned on.
- The value lists: `TRIGGERS`, `PLANNING_MODES`, `NOTIFY_CHANNELS`, `ON_FAIL_ACTIONS`, `MERGE_METHODS`, `WAIT_FOR_KINDS`.
- One sub-schema per block: `rulesSchema`, `limitsSchema`, `mergeSchema`, `modelsSchema`, `memorySchema`, `shapeSchema`, `runSchema`, `smokeSchema`, `opsSchema`, `beforeBuildSchema`, `afterMergeSchema`, and `notifySchema`. Later tasks extend these by name.

## Value kinds

- **line**: a string of one line with at least one non-space character (`^[^\r\n]*\S[^\r\n]*$`).
- **command**: a line with no space at the start or end (`^\S(?:[^\r\n]*\S)?$`).
- **duration**: a whole number of seconds, 1 or more, or a string matching `^[1-9][0-9]*[smh]$` (`60s`, `30m`, `2h`; not `1h30m`). HL-711 turns it into seconds.
- **model**: `agent/model`, matching `^[^\s/]+/[^\s/]+$` (`claude-code/sonnet`).

## The data

Top level:

| Key | Kind | Required | Default |
| --- | --- | --- | --- |
| runbook | line or number, kept as YAML reads it | no | — |
| repo | `^(?!\.+/)[A-Za-z0-9_.-]+/(?!\.+$)[A-Za-z0-9_.-]+$` (no part made only of dots) | yes | — |
| owner | command (no space at the start or end) | yes | — |
| id | `^[A-Z]{2,5}$` | yes | — |
| runner, person, workdir, base | line | no | — |
| approvers | list of lines | no | — |
| notify | a channel, or a block with a required `channel` | no | — |
| branch | `^[a-z]+$` | no | — |
| found_id_start | whole number, 1 or more | no | — |
| trigger | `claude-routine`, `github-actions`, `local` | no | — |
| setup, checks, before_build | list of commands | no | — |
| guard_paths, live, smoke, never | list of lines | no | — |
| rules, models, run, ops, after_merge | block | no | — |
| limits, merge, memory, shape | block | no | the inner defaults below |
| planning | `queue`, `sprint` | no | — |
| paused | true or false | no | — |

Channels: `agent-push`, `ntfy`, `telegram`, `none`.

Blocks:

- **notify** (block form): channel (required); server, topic, chat_id (lines; E5 and E13 use them).
- **rules**: hard, conventions (lists of lines); design_system, principles (line or null); tool_check_after (whole number, 1 or more; E9 adds its default).
- **limits**: daily 30, review_rounds 3, stale_lock_minutes 90 (each a whole number, 1 or more); max_new_issues 3 (0 or more).
- **merge**: method (`squash`, `merge`, `rebase`); wait_for_ci, default true; owner_paths (lines).
- **memory**: dir `.hydraloop/memory`.
- **shape**: review_rounds, default 2; ui_paths, approver_approves, migration_paths, service_paths (lists of lines; HL-601 and HL-613 add their defaults).
- **models** (checked shape only; E14 gives it meaning): default (model); effort (map of line to line); roles (map of line to model); advisor (a model, or a block with model (model), when (lines) and max_per_run (whole number, 1 or more)); escalate (a block with to (model) and when (lines)); fallback (list of models). Every inner key is optional.
- **run**: start (command, required); wait_for (line); timeout (duration; HL-706 adds its default of 120s); seed, stop (commands).
- **ops**: setup (command); ready_line (line); allow (list of commands); never (list of lines). HL-715 sets what a missing allow means.
- **after_merge**: wait_for (`release` or `deploy`, required); poll (command); every, timeout (durations); done_when (line or a map); on_fail (`stop-and-alert`; HL-711 adds its default).

## Choices

- **Unknown keys are kept, at every level.** Options: (a) keep them everywhere, (b) reject them everywhere, (c) keep them only at the top level. Pick (a). The story wants a newer file to load in an older core, and the planning files already name keys that later tasks add (shape.migration_paths, rules.tool_check_after, notify.channel, models.advisor as a block). A typo still gets a word: HL-202 compares the file with `REPO_CONFIG_KEYS` and `BLOCK_KEYS` and warns on each unknown key with its path.
- **Block defaults.** zod 4 `.default(value)` returns the value as is and skips the inner defaults. A block uses `.prefault({})`, which parses `{}` and so fills each inner `.default()`. A block with some keys gets the rest from their inner defaults.
- **Required inside optional blocks.** run.start, after_merge.wait_for and notify.channel are required only when their block is there. A repo with no server leaves ops, before_build and after_merge out.
- **Defaults only where the issue names them.** limits (all four), merge.wait_for_ci, memory.dir and shape.review_rounds. The tasks that own the other keys add their defaults.
- **No transforms.** Durations stay as written; HL-711 parses them. runbook stays as YAML reads it: `0.1` is the number 0.1, and `1.0` (the form E5 story 5.1 uses) is the number 1. E5 (`loadRunbook`) must match a number against the shipped version names, or HL-202 must read the raw scalar text. With no transform, `z.toJSONSchema` can describe the schema.
- **The output type is open.** A loose object gives `RepoConfig` an index signature (`[key: string]: unknown`). A mistyped key reads as `unknown`, not as a block, so code that uses it does not compile without a check.

## What changes for other modules

- `package.json`: zod and yaml as dependencies. yaml is used by the test here and by HL-202.
- HL-202 (loader) uses `repoConfigSchema`, `REPO_CONFIG_KEYS` and `BLOCK_KEYS`, and maps a failed parse to `CONFIG_INVALID`. It reuses `test/fixtures/config/homereel.yaml` from this task.
- HL-206 (merge) must merge the raw YAML objects (`RepoConfigInput`) of the global and repo files before it runs `repoConfigSchema`. After a parse, a default cannot be told from a value the repo set. So HL-202 should expose the raw parse next to the checked config.
- `shape.approver_approves` is the key in use in this repo. HL-613 calls it `approves`. HL-613 keeps one name and sets its default.
- HL-204 should use zod 4's own `z.toJSONSchema(repoConfigSchema, { io: "input" })`; zod-to-json-schema does not support zod 4.
- HL-601, HL-613, HL-706, HL-711, HL-715, E9, E13 and E14 extend `shapeSchema`, `runSchema`, `afterMergeSchema`, `smokeSchema`, `opsSchema`, `beforeBuildSchema`, `rulesSchema`, `notifySchema` and `modelsSchema`.

## Risk

The design's Homereel example could hold a value this design does not know (an unknown key passes; a wrong value kind fails). Likely places: notify, models and the E7 blocks (run, ops, after_merge). Son's live check catches it, and the fix is a small change to one sub-schema.

## Changed in review

Review round 1 tightened three rows: runbook is a line or a number (not an empty string), repo has no part made only of dots, and owner has no space at its ends. `BLOCK_KEYS` is typed by `BlockName`.
