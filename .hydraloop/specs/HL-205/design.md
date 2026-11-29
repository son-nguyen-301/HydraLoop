# Design: HL-205

The global file is the owner's own config on one machine: `~/.hydraloop/config.yaml`. This task checks and loads it. HL-206 merges it into the repo config, and HL-207 skips it in a cloud run. Neither is built here.

## Parts

| File | What it holds |
| --- | --- |
| `src/core/config/kinds.ts` (new) | The value kinds moved out of `schema.ts`: `line`, `command`, `duration`, `model`, `positiveInt`, `lines`, `commands`. Plus `login` (a GitHub login) and `timeZone`. Not exported from `src/core/index.ts`. |
| `src/core/config/schema.ts` | Imports the kinds from `kinds.ts`. No change to what it checks or exports. |
| `src/core/config/parse-yaml.ts` (new) | The YAML part of `parseRepoConfig`, moved out so both loaders share it: `parseConfigText(text, file, spec)`. Not exported from `src/core/index.ts`. |
| `src/core/config/load-repo.ts` | `parseRepoConfig` calls `parseConfigText`. Same lines, same warnings: every HL-202 test passes as is. |
| `src/core/config/global-schema.ts` (new) | `globalConfigSchema`, `GlobalConfig`, `GlobalConfigInput`, `GLOBAL_CONFIG_KEYS`, `GLOBAL_BLOCK_KEYS`. |
| `src/core/config/load-global.ts` (new) | `loadGlobalConfig`, `parseGlobalConfig`, `hydraloopHome`, `GLOBAL_CONFIG_FILE`, `LoadedGlobalConfig`. |
| `src/core/config/issue-lines.ts` | A `custom` issue (from `refine`) reads `<path> <message>`, like a pattern issue, with no colon. |
| `src/core/index.ts` | Re-exports `global-schema.js` and `load-global.js`. |

## The data

Every key is optional, and the schema fills no defaults. HL-206 records where each value came from (repo, global or default), so a default filled here would look like the owner's own value. Unknown keys are kept and warned on (D-012).

| Key | Kind | Notes |
| --- | --- | --- |
| `version` | whole number, 1 or more | The file format. 1 today. |
| `person.name` | line | The name used in `Ask <name>:`. |
| `person.github` | GitHub login | 1 to 39 letters, digits or single hyphens, not at the start or end. HL-206 maps it to `owner`. |
| `person.style` | line | Path to the style file. See "The style file". |
| `person.timezone` | time zone | Any zone `Intl.DateTimeFormat` takes: `UTC`, `Europe/Berlin`. |
| `approvers` | list of GitHub logins | Not in the issue's key list. The story asks for approvers set once on the machine, and E11 HL-1102 asks for them in `init --global`. |
| `notify` | the repo's `notifySchema` | A channel name or a block with `channel`, `server`, `topic`, `chat_id`. |
| `github.transport` | `rest` | The only transport (D-003, E3 story 3.1). |
| `defaults.review_rounds`, `defaults.daily_limit`, `defaults.stale_lock_minutes` | whole number, 1 or more | HL-206 maps them to `limits.*`. |
| `defaults.max_new_issues` | whole number, 0 or more | As in the repo `limits` block. |
| `agents` | map of agent name to `{ command }` | Name: lower-case letters, digits and hyphens, starting with a letter (`claude-code`). `command` is required and uses the `command` kind (`claude -p`). Each agent block keeps unknown keys. |
| `models` | the repo's `modelsSchema` | Same shape, so HL-206 can merge per key (E14 story 14.1). |
| `never` | list of lines | Extra never-rules. HL-206 joins them with the repo's. |

`GLOBAL_CONFIG_KEYS` lists the top-level keys. `GLOBAL_BLOCK_KEYS` lists the known keys of `person`, `notify` (block form), `github`, `defaults` and `models`. `agents` is a map, so its keys never warn.

## The interfaces

~~~ts
export const GLOBAL_CONFIG_FILE = "config.yaml";

export interface LoadedGlobalConfig {
  config: GlobalConfig;       // parsed, unknown keys kept, no defaults filled
  warnings: string[];         // YAML warnings, unknown keys in file order, then the style warning
  path: string;               // absolute path of config.yaml
  home: string;               // absolute path of the HydraLoop home folder
  style: string | null;       // style file text, or null when person.style is unset or unreadable
  stylePath: string | null;   // absolute style path, or null when person.style is unset
}

/** The HydraLoop home folder: HYDRALOOP_HOME when set and not blank, else ~/.hydraloop. */
export function hydraloopHome(env?: Readonly<Record<string, string | undefined>>): string;

/** Reads <home>/config.yaml. Null when it does not exist. Throws ConfigError on any other problem. */
export function loadGlobalConfig(options?: {
  home?: string;   // wins over env
  env?: Readonly<Record<string, string | undefined>>;  // default process.env
}): Promise<LoadedGlobalConfig | null>;

/** The same checks on text already read. Reads no style file. Throws ConfigError. */
export function parseGlobalConfig(text: string, file?: string): { config: GlobalConfig; warnings: string[] };
~~~

`parseConfigText` is internal:

~~~ts
interface ConfigSpec<S extends z.ZodType> {
  schema: S;
  keys: readonly string[];                               // top-level known keys
  blocks: Readonly<Record<string, readonly string[]>>;   // known keys per block
  empty: "error" | "empty-map";                          // what an empty file means
}
function parseConfigText<S extends z.ZodType>(text: string, file: string, spec: ConfigSpec<S>): { data: z.output<S>; warnings: string[] };
~~~

## Rules

- **Home folder.** `options.home`, else `HYDRALOOP_HOME` when it is set and not blank, else `<os.homedir()>/.hydraloop`. A relative value resolves against the current folder. Tests always pass `home` or `HYDRALOOP_HOME`, so they never read the real home folder.
- **Missing file.** Only `ENOENT` on `<home>/config.yaml` (no file, or no home folder) returns null. Any other read error (`EISDIR`, `ENOTDIR`, `EACCES`) throws `ConfigError` with `<label>: cannot read it (<code>)`, like the repo loader.
- **Label.** Each line starts with the path of the file, with the start shown as `~` when it is inside `os.homedir()`: `~/.hydraloop/config.yaml: defaults.daily_limit must be a whole number`. Else the absolute path. `parseGlobalConfig` uses the `file` it is given, `config.yaml` by default.
- **Empty file.** An empty file or a file of only comments is a valid empty config `{}` with no warnings. Every key is optional, and an owner may comment the whole file out. (The repo file keeps "the file is empty", since it needs `repo`, `owner` and `id`.)
- **Lines.** YAML errors, a non-map file, schema issues and unknown keys give the D-013 lines, through the same code as the repo loader.
- **The style file.** Only when `person.style` is set. `~` or `~/...` expands to `os.homedir()`. A relative path resolves against the home folder, so `style: style.md` means `<home>/style.md`. An absolute path stays. The text is read as UTF-8, as is. A missing file is a warning: `<label>: person.style file <shown path> is not found; no style is used`. Any other read error is a warning too: `<label>: person.style file <shown path> cannot be read (<code>); no style is used`. Then `style` is null. A style problem never throws.

## What changes for other modules

- `schema.ts` and `load-repo.ts` change inside only. Their exports and lines stay the same; the HL-201 and HL-202 tests prove it.
- `issue-lines.ts` gains one case. No repo schema field makes a `custom` issue today, so no repo line changes.
- HL-206 gets `GlobalConfig` with no defaults, and maps `person.github`, `approvers` and `defaults.*` to repo fields.
- HL-207 calls `loadGlobalConfig` only on a local run.
- HL-1103 writes this file and checks it with `globalConfigSchema`.

## Options

1. **Pick: share the YAML code.** Move it to `parse-yaml.ts` and call it from both loaders. One place gives the D-013 lines.
2. Copy the YAML code into `load-global.ts`. Two copies drift.
3. Make the global schema a part of the repo schema. The two files have different keys (`defaults` vs `limits`, `person.github` vs `owner`), and HL-206 maps between them.

On defaults: filling them here (option b) would make `config.defaults.daily_limit` always 30, and HL-206 could not tell "the owner set 30" from "nobody set it". The pick is no defaults.

## Drafts for decisions.md

1. The global file fills no defaults and every key is optional. An empty global file is a valid empty config.
2. The HydraLoop home folder is `HYDRALOOP_HOME` when set and not blank, else `~/.hydraloop`. A relative `person.style` resolves against it. A missing global file gives null, and a style file problem is only a warning.
