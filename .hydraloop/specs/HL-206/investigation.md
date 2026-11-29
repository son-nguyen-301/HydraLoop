# Investigation: HL-206

Run 20261129-0544-8487. Issue #27, story #25 (2.2), epic #19 (E2), Sprint 1.

## What exists today

- `src/core/config/schema.ts` (HL-201): `repoConfigSchema`. It fills defaults: `limits` (daily 30, review_rounds 3, stale_lock_minutes 90, max_new_issues 3), `merge.wait_for_ci` (true), `memory.dir` (`.hydraloop/memory`), `shape.review_rounds` (2). The blocks use `prefault({})`, so a missing block still gets its defaults. `repo`, `owner` and `id` are required. `RepoConfig` is the output type, `RepoConfigInput` the input type. `BLOCK_KEYS.models` lists the six models keys.
- `src/core/config/load-repo.ts` (HL-202): `parseRepoConfig(text, file)` returns `{ config, warnings }`, and `loadRepoConfig(dir)` adds `path`. Only the parsed config comes back, with the defaults filled.
- `src/core/config/parse-yaml.ts` (HL-205): `parseConfigText(text, file, spec)` parses the YAML, runs the schema and returns `{ data, warnings }`. The YAML data before the schema stays inside it.
- `src/core/config/global-schema.ts` and `load-global.ts` (HL-205): `GlobalConfig` has every key optional and no defaults (D-014). `loadGlobalConfig` gives null when the file is missing.
- `src/core/config/issue-lines.ts`: `formatPath(path)` writes a path in the D-013 form (`limits.daily`, `checks[1]`, `models.effort["a.b"]`). Internal to the core.
- `src/core/index.ts` re-exports the config modules. `test/core/config/exports.test.ts` and `global-exports.test.ts` check which helpers stay inside.
- No `merge.ts` and no `merge.test.ts` yet.

## The problem the issue hides

The merge must fill "only the values the repo leaves out". The parsed `RepoConfig` cannot say that: `limits.daily` is 30 whether the file says 30 or says nothing. So the merge needs the repo file as written, before the defaults. Today no loader returns it.

## Probes (zod 4.6.7)

- `repoConfigSchema.parse` puts the known keys in schema order, then the unknown keys in input order. A block keeps the same rule: `limits: { weekly: 2, daily: 5 }` comes out as `daily, review_rounds, stale_lock_minutes, max_new_issues, weekly`.
- A missing `limits`, `merge`, `memory` or `shape` block comes out with its defaults.
- A top-level `__proto__` key from YAML (`parseDocument(...).toJS()` makes it an own key) is dropped by the loose object. So it never reaches the merged config.

## What the issue asks

1. `src/core/config/merge.ts` with `mergeConfig(global, repo)` and the field map in one table.
2. Map global fields to repo fields: `person.github` to `owner`, `defaults.review_rounds` to `limits.review_rounds`, `defaults.daily_limit` to `limits.daily`, "and so on". Fill only what the repo leaves out. A repo value always wins.
3. Join the `never` lists of both files and remove exact duplicates.
4. Return the merged config plus a map of field to source: repo, global or default.
5. Proof: `test/core/config/merge.test.ts` checks repo wins, global fills gaps and never lists are joined.

## Depth

small, from the `size:small` label. One area (`src/core/config/`), no new command, no change to a decision in force. It adds a new API (`mergeConfig`) and a change to what `parseRepoConfig` returns, so this run writes a short design and has it reviewed (LOOP.md section 1, phase 7: "when data or an API changes"). Spec and plan are short and self-checked (section 8).

## Open questions

None that stop the task. Choices made in `design.md`:

- **"And so on".** The rest of the map comes from the HL-205 design ("HL-206 maps `person.github`, `approvers` and `defaults.*` to repo fields"; `models` has the repo shape "so HL-206 can merge per key"), story 2.2 (name, approvers, alert channel, default limits) and E14 HL-1401 ("repo values win, per key").
- **`owner` is required in `hydraloop.yaml`** (HL-201). So on a real file the repo always sets it, and the `person.github` row only fills `owner` for an input that lacks it. The row stays in the table, as the issue asks. Whether a local repo file may leave `owner` out is not this task.
- **Only `never` is joined.** The issue says "lists such as never are joined", and gives the reason: no never-rule is lost. `approvers` is a list too, but a repo that names its own approvers means them, so the repo list wins whole. `design.md` says why.
- **Global-only keys** (`version`, `person.style`, `person.timezone`, `github.transport`, `agents`) have no repo field. They are not in the merged config. The caller still holds the global config for them.
