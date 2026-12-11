# Design: HL-208

Run 20261211-0516-3e9d. Depth small, with a design because it adds a file format and an API.

## The parts

- New: `src/core/config/repos.ts`. Reads, adds to and removes from `<home>/repos.yaml`. It uses the yaml document API, so a write keeps the owner's comments and order.
- Changed: `src/core/config/kinds.ts` gets three kinds: `repoName` (moved from `schema.ts`), `absolutePath` and `isoDate`.
- Changed: `src/core/config/schema.ts` uses `repoName` for `repo`. Same rule, same message; no behaviour change. It also exports `type Trigger = (typeof TRIGGERS)[number]`, so `repos.ts` and later commands name the type once.
- Changed: `src/core/config/parse-yaml.ts` exports `yamlLine` (today private) and takes `shownPath` from `load-global.ts`, so both files show the user's home as `~` the same way. `load-global.ts` imports it. No behaviour change.
- Changed: `src/core/index.ts` adds `export * from './config/repos.js'`.

## The file

`repos.yaml` sits in the HydraLoop home folder: `HYDRALOOP_HOME` (trimmed) when set and not blank, else `~/.hydraloop` (D-015). Its root is a YAML list, one item per repo:

~~~yaml
# Repos set up with hydraloop init.
- repo: son-nguyen-301/HydraLoop
  path: /home/son/code/HydraLoop
  trigger: claude-routine
  added: 2026-12-11
~~~

| Key | Rule | Message on a bad value |
| --- | --- | --- |
| `repo` | `owner/name`, the same rule as `repo` in `hydraloop.yaml`: letters, digits, `_`, `.`, `-`, and no part made only of dots. | `must be owner/name` |
| `path` | The folder of the local checkout. One line, no space at the start or end, and absolute (`path.isAbsolute` on this machine). | `must be an absolute path` |
| `trigger` | One of `TRIGGERS`: `claude-routine`, `github-actions`, `local`. | `must be one of: claude-routine, github-actions, local` |
| `added` | The UTC date the repo was added, `YYYY-MM-DD`, a real calendar date. The file is parsed with the YAML core schema (`schema: 'core'`), so `2026-12-11` is text, with no quotes, even under a `%YAML 1.1` line. | `must be a date such as 2026-12-11` |

All four keys are required. Each bad value gives one line (memory `config/name-kind-messages.md`): `absolutePath` and `isoDate` are a regex, then a refine marked `params: { phrase: true }` that passes any value the regex already rejects. So an empty value, a value of only spaces, spaces at the ends and a two-line value each give the one message above. A value of the wrong type gives the usual D-013 line, such as `[0].added must be text, not a number`. A null value gives `[0].added is empty; give it text`.

`path.isAbsolute` follows the platform, not the Node version. That is right here: the file belongs to one machine.

**Unknown keys** in an item are kept in the file and left out of the result, with one warning each: `<file>: unknown key [0].note; it is kept but not used` (the D-012 and D-013 phrase).

**Empty cases.** No file, no home folder, an empty file, a file of only comments, `[]`, and a root of `~` or `null` all mean no repos. None of them is an error. When an add replaces a `~` or `null` root, the comments on that root (above it and after it on its line) move to the top of the file, so none is lost.

**Errors.** Every problem is a `ConfigError` (`CONFIG_INVALID`, D-008), one line each, D-013 format, `<file>` being the path with the user's home shown as `~` (as the global loader does):

- YAML syntax error or more than one document: the `yamlLine` from `parse-yaml.ts`.
- A root that is not a list: `<file>: must be a list of repos, not <kind>` (`kindOf`, for example `a map of keys`).
- A bad item: the `issueLines` lines with the index in brackets, for example `<file>: [1].trigger must be one of: ...` and `<file>: [0] is empty; give it keys`.
- The same repo twice: `<file>: [2].repo is the same repo as [0].repo`. One line per later copy. This check runs only when every item passes the schema, so it never adds lines to schema lines.
- A value `toJS` cannot build after a clean parse (for example too many aliases): `<file>: <first line of the message>`, through `messageOf`, as `parseConfigText` does.
- A read error other than "not found": `<file>: cannot read it (<code>)`, as the global loader. A write error, a failed `mkdir` of the home folder included: `<file>: cannot write it (<code>)`.

**Same repo.** GitHub names ignore case, so two repos are the same when they match with A-Z folded to a-z. Nothing else is folded (memory `markers/ascii-login-fold.md`): the Kelvin sign U+212A never matches `k`. The rule already keeps `repo` ASCII, so this only matters for input that fails the rule.

## The interface

~~~ts
export const REPOS_FILE = 'repos.yaml'

export interface RepoEntry {
  repo: string
  path: string
  trigger: Trigger            // from schema.ts: (typeof TRIGGERS)[number]
  added: string               // YYYY-MM-DD
}

/** What addRepo takes. added defaults to today's UTC date. */
export interface NewRepoEntry {
  repo: string
  path: string
  trigger: Trigger
  added?: string
}

export interface ReposOptions {
  /** The HydraLoop home folder. Wins over the env, unless it is blank. */
  home?: string
  /** Default: process.env. Read only for HYDRALOOP_HOME. Env is imported from ../env.js, not exported again. */
  env?: Env
  /** The user's home, for ~/.hydraloop and for "~" in lines. Default: os.homedir(). */
  userHome?: string
  /** Today, for the default added date. Default: new Date(). */
  now?: () => Date
}

export interface RepoList {
  /** The entries in file order, each with exactly the four keys. */
  repos: RepoEntry[]
  /** YAML warnings, then unknown keys in file order. */
  warnings: string[]
  /** The absolute path of repos.yaml, whether or not it exists. */
  path: string
}

/** The absolute path of repos.yaml for these options. Reads nothing. */
export function reposFilePath(options?: ReposOptions): string

/** Reads repos.yaml. No file gives an empty list. Throws ConfigError. */
export async function listRepos(options?: ReposOptions): Promise<RepoList>

/** Appends one entry and writes the file. Refuses a repo already listed. Returns the entry written. */
export async function addRepo(entry: NewRepoEntry, options?: ReposOptions): Promise<RepoEntry>

/** Removes the entry for repo. True when one was removed; false, and no write, when none was listed. */
export async function removeRepo(repo: string, options?: ReposOptions): Promise<boolean>
~~~

The home rule is the same as `loadGlobalConfig`: `options.home` when not blank (trimmed, resolved), else `hydraloopHome(env, userHome)`.

### addRepo

1. Check the entry with the item schema. `added` left out (`undefined`) becomes today's UTC date from `now()`. A bad entry throws `ConfigError` with lines `<file> (new entry): <path> <phrase>`, for example `~/.hydraloop/repos.yaml (new entry): repo must be owner/name`. Only the four keys are written; other keys on the object are ignored.
2. Read and check the file as `listRepos` does. A bad file throws, and nothing is written.
3. If the repo is listed (same repo rule), throw `ConfigError`: `<file>: <repo> is already listed at [<i>] as <listed repo>; remove it first`. Nothing is written.
4. Append a block map with the keys in the order `repo`, `path`, `trigger`, `added`. An empty root (no list yet) becomes a block list; the file's comments stay. An empty flow list (`[]`) becomes a block list. A flow list with items stays flow, and the new item is added to it.
5. Make the home folder if it is missing (`mkdir` recursive) and write the file in place with `writeFile`. In place keeps a symlinked file a symlink and keeps the file's mode. A new file gets the default mode.

### removeRepo

1. Check `repo` with the `repoName` kind. A bad value throws `ConfigError`: `<file> (remove): repo must be owner/name`.
2. Read and check the file as `listRepos` does. No file: return false, write nothing, create nothing.
3. Not listed: return false, write nothing.
4. Remove the item. Comments on a key or value inside it (`repo: a/b # note`) go with it. Every comment line at the item level stays: the block right above it (its `commentBefore`), then the lines after it (its own `comment`), in that order. They move to the top of the next item, before that item's own `commentBefore`; when the item was the last of several, to the end of the file, before the file's end comment; when the list is left empty, to the top of the file (`doc.commentBefore`, after any comment already there), so they stay above the `[]`. Two probes showed why. A file's first comment, written right above the first item with no blank line, belongs to that item, so a plain remove drops the file's header. And when an item ends with an indented comment, yaml folds every comment line after it, up to the next item, into that item's `comment`, even a column-0 line after a blank line; so a plain remove drops the next item's comment or the file's end comment. The cost: an indented note that was only about the removed item stays in the file, and the owner may delete it by hand.
5. Write in place, as in `addRepo`. A list left empty is written as `[]`.

### Writing

`doc.toString({ lineWidth: 0 })`: no line folding, so a long path or comment is never wrapped. Entries not touched keep their comments, key order, quoting and blank lines. The library redraws indentation (a `-    repo:` item comes out as `- repo:`) and the space before an inline comment, so a write does not promise the same bytes for them.

Added in code review round 1:

- The file's line break stays: when its first line break is CRLF, the written file uses CRLF; else LF.
- Building the text is inside the same guard as the write. A text the library cannot build, such as an alias whose anchor was in the removed entry, throws `<file>: <first line of the message>`, and nothing is written.
- A UTF-8 BOM at the start of the file is dropped on a write. Nothing else is lost. Added in code review round 2.
- A known cost of an add: when the last entry ends with an indented comment, yaml folds every comment line after it into that entry, the file's end comment included. The new entry is added after it, so that end comment now sits above the new entry. No line is lost.

## What changes for other modules

- `init` (HL-1129) calls `addRepo`. Running `init` again on a listed repo gets the duplicate error; HL-1129 decides whether to skip or `removeRepo` first.
- `status` (E4), `sync` (E11) and `daemon` (E13) call `listRepos`.
- E11's "create an empty repos.yaml": an empty file is a valid empty list.

## Out of scope

- A cloud check. D-024 says the global files are for local runs. Like `loadGlobalConfig`, this module reads the file it is asked to read; the commands that call it run locally, and `loadConfig` stays the one place that skips global files on a cloud run.
- A lock between two writers. `init` is the only writer and runs by hand. Two writes at once can lose one.
- Any CLI command, and changing an entry in place.

## Options considered

- **Root: a list, or a map with a `repos:` key.** A map leaves room for more keys later. The plan says "a list of { repo, path, trigger, added }", and init's empty file fits both. Pick: a list, as the plan says. A later key can come with a new file format and a decision.
- **Unknown keys: error, drop, or keep with a warning.** Pick: keep with a warning, as D-012 does for `hydraloop.yaml`, so a newer file still works with an older core.
- **Write: in place, or a temp file and rename.** A rename is atomic but replaces a symlink with a plain file and resets the mode. Pick: in place; the file is small.
- **The same repo twice in the file: error, or first wins.** Pick: error. Two entries with two paths are ambiguous, and a daemon would run the repo twice.

## Draft decision

In `decisions.md`.
