# Design: HL-206

On a local run the owner's global file fills what `hydraloop.yaml` leaves out. A repo value always wins. The never lists of both files are joined. The merge also says where each value came from, so `config show` (HL-203) can print it. HL-207 decides when the global file is read; this task does not.

## Parts

| File | What changes |
| --- | --- |
| `src/core/config/merge.ts` (new) | `CONFIG_FIELD_MAP` (the one table), `mergeConfig`, the types `ConfigSource`, `MergedConfig` and `ConfigFieldRow`. |
| `src/core/config/parse-yaml.ts` | `parseConfigText` also returns `input`: the YAML data the schema checked, before the defaults. |
| `src/core/config/load-repo.ts` | `parseRepoConfig` and `loadRepoConfig` also return `input: RepoConfigInput`. Nothing else changes. |
| `src/core/index.ts` | Re-exports `merge.js`. |

`load-global.ts` does not change. `GlobalConfig` already has no defaults (D-014), so it is the file as written.

## Why the repo input

`RepoConfig` has the defaults filled. `limits.daily` is 30 when the file says 30 and when it says nothing, so the merge cannot tell a repo value from a default. The merge works on the repo file as written, adds the global values, and runs `repoConfigSchema` once at the end. The schema then fills the defaults for whatever is still missing. Each value in the result has exactly one of three sources.

## The interfaces

~~~ts
export type ConfigSource = "repo" | "global" | "default";

export interface ConfigFieldRow {
  /** The path in the global file, as keys: ["defaults", "daily_limit"]. */
  global: readonly string[];
  /** The path in the repo config: ["limits", "daily"]. */
  repo: readonly string[];
  /** fill: the global value fills a gap. join: both lists are joined. */
  how: "fill" | "join";
}

/** Global field to repo field. The one table the merge reads. Deep frozen: the list, each row and each row's paths. */
export const CONFIG_FIELD_MAP: readonly ConfigFieldRow[];

export interface MergedConfig {
  /** The repo config with the global values and the defaults filled. */
  config: RepoConfig;
  /** Path (D-013 form) to where its value came from. */
  sources: Record<string, ConfigSource>;
}

/** Merges the global file into the repo file. A repo value wins. Pure: reads no file, changes neither input. */
export function mergeConfig(global: GlobalConfig | null, repo: RepoConfigInput): MergedConfig;
~~~

And in `load-repo.ts`:

~~~ts
export interface LoadedRepoConfig {
  config: RepoConfig;
  /** The file as written: the data the schema checked, before the defaults. */
  input: RepoConfigInput;
  warnings: string[];
  path: string;
}
export function parseRepoConfig(text: string, file?: string): { config: RepoConfig; input: RepoConfigInput; warnings: string[] };
~~~

HL-207's `loadConfig` will call `parseRepoConfig`, then `mergeConfig(global, loaded.input)` on a local run and `mergeConfig(null, loaded.input)` on a cloud run.

## The field map

| Global | Repo | How |
| --- | --- | --- |
| `person.name` | `person` | fill |
| `person.github` | `owner` | fill |
| `approvers` | `approvers` | fill |
| `notify` | `notify` | fill |
| `defaults.review_rounds` | `limits.review_rounds` | fill |
| `defaults.daily_limit` | `limits.daily` | fill |
| `defaults.stale_lock_minutes` | `limits.stale_lock_minutes` | fill |
| `defaults.max_new_issues` | `limits.max_new_issues` | fill |
| `models.<key>` | `models.<key>` | fill, one row per key in `BLOCK_KEYS.models` (`default`, `effort`, `roles`, `advisor`, `escalate`, `fallback`) |
| `never` | `never` | join |

Not mapped, since the repo config has no field for them: `version`, `person.style`, `person.timezone`, `github.transport`, `agents`. Unknown global keys (kept by D-012) are not mapped either. The caller still has the global config for all of these.

Every global kind is as strict as its repo field or stricter: a `login` goes into `owner` (`command`) and `approvers` (`lines`), a `line` into `person`, the same `positiveInt` and `notifySchema` and `modelsSchema`. So a merged input always passes the repo schema.

## Rules

- **A gap.** The repo leaves a field out when it has no own key there, or the key holds `undefined`, at the field's path. A missing parent block counts as a gap for every field in it: no `limits` block means `limits.daily` is a gap. A repo `limits: {}` leaves all four limits out.
- **Fill.** For a fill row, when the repo has a gap and the global file has the value (own key, not `undefined`), the global value goes in. Else the repo value stays. A whole value moves as one: a `notify` block is not merged per key, and an `approvers` list from the repo replaces the global one.
- **Models per key.** Each models key is its own row, so the repo can set `models.default` and the global file still fills `models.roles`. Inside a key there is no deeper merge: a repo `models.effort` map wins whole. HL-1401 may go deeper later.
- **Join.** `never` is the repo items in order, then the global items in order, with exact duplicates removed (the same text, compared with `===`; no trim, no case change). The first one stays. Duplicates inside one file are removed too. A repo `never: []` still gets the global items: lists are joined, so no never-rule is lost. When neither file has `never`, the merged config has no `never` key.
- **Defaults.** After the fill and the join, `repoConfigSchema.parse` runs once on the merged input. It fills the defaults and keeps unknown keys (D-012).
- **Inputs stay as they are.** The merge works on a `structuredClone` of the repo input and of each global value it copies. It never changes either input, and the result shares no object with them.
- **No throw on valid inputs.** Both inputs are already valid, and every global kind fits its repo field, so the parse cannot fail. If it ever does, the zod error is a bug, not a config problem.
- **A missing owner.** `RepoConfigInput` requires `owner`, and `parseRepoConfig` throws without it, so on a real file the `person.github` row never fires. A test proves the row with an input built in code with a cast. An input with no `owner` is outside the contract: when the global file has no `person.github` either, the final parse throws a zod error, and that is expected.
- **Global null.** `mergeConfig(null, repo)` gives the repo config with the defaults, and every source is `repo` or `default`. HL-207 uses it on a cloud run.

## The source map

One entry per value the merged config holds, keyed by its path in the D-013 form (`formatPath` from `issue-lines.ts`):

- `limits`, `merge`, `memory`, `shape` and `models`: one entry per key of the block in the merged config (`limits.daily`, `merge.method`, `models.roles`). These blocks mix sources: a repo key, a global key and a default can sit side by side.
- `never`: one entry per item (`never[0]`, `never[1]`). An item in both files is `repo`. An empty list gets one entry, `never`: `repo` when the repo holds the list, else `global` (review round 1). So `config show` can still say where it came from.
- An empty split block (`models: {}`) gets one entry for the whole block, like an empty `never` (review round 1).
- Every other top-level key: one entry for the whole value (`repo`, `checks`, `notify`, `rules`).
- Unknown keys the repo kept: `repo`, with the same rule (a top-level key is one entry; an unknown key in `limits` is `limits.weekly`). An odd key is written in brackets (`limits["a.b"]`).

The source is `repo` when the repo input has the value at that path, `global` when a fill row (or the join) put it there, and `default` when only the schema filled it. The map has no prototype, so a key such as `constructor` is safe. Its keys follow the order of the merged config. No key is listed for a value the config does not hold, and a key that holds `undefined` (only from an input built in code) holds no value (review round 1).

## What changes for other modules

- `parseRepoConfig` and `loadRepoConfig` return one more field. Every HL-202 test reads named fields, so they pass as is.
- `parseConfigText` returns one more field. `parseGlobalConfig` still returns only `{ config, warnings }`, so the HL-205 test that compares its whole result passes as is.
- HL-203 (`config show`) prints the merged config with its sources.
- HL-207 (`loadConfig`) calls the loaders and the merge.
- HL-1109 copies global values into `hydraloop.yaml` for a cloud trigger. It can read `CONFIG_FIELD_MAP` to know which ones.

## Options

1. **Pick: merge the repo input, then parse once.** One place fills the defaults, and each source is plain to compute.
2. Merge two parsed configs. The repo's defaults hide its gaps, so the global value could never fill `limits.*`.
3. A second repo schema with no defaults. Two schemas to keep in step.

On lists: join only `never`. The issue joins lists "so no never-rule is lost", which is a safety reason that holds for never-rules only. A repo that names its own `approvers` means that list, and a joined list would add approvers the repo did not want.

## Drafts for decisions.md

These are in `decisions.md`.

1. The merge takes `hydraloop.yaml` as written (before defaults), fills each gap from the global file by `CONFIG_FIELD_MAP`, then runs the repo schema once. A repo value wins whole, `models` merges per key, and only `never` is joined, repo items first, exact duplicates removed. Each value's source is `repo`, `global` or `default`, keyed by its D-013 path.
