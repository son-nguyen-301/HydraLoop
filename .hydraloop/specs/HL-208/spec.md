# Spec: HL-208

Depth small: self-checked, no stage reviewer (LOOP.md section 8). The design is approved by a fresh reviewer.

## Goal

The core can read `~/.hydraloop/repos.yaml`, add a repo to it and remove one, and a write keeps the owner's comments and order. A repo already listed is refused with a clear line.

## In scope

- `src/core/config/repos.ts`: `REPOS_FILE`, `reposFilePath`, `listRepos`, `addRepo`, `removeRepo` and their types, as in `design.md`.
- The kinds `repoName`, `absolutePath` and `isoDate` in `src/core/config/kinds.ts`; `schema.ts` uses `repoName`.
- `yamlLine` and `shownPath` shared from `src/core/config/parse-yaml.ts`.
- The export in `src/core/index.ts`.

## Out of scope

- A cloud check, a lock between writers, a CLI command, changing an entry in place (`design.md`, "Out of scope").
- Any change to the behaviour of `hydraloop.yaml` or the global config loading.

## Acceptance items

Every test uses its own temp home folder and user home. No test reads `process.env`, `os.homedir()` or the real `~/.hydraloop`.

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | The issue's proof: starting from a file with a header comment and a comment above one entry, add two repos, remove one, and the file still holds both comments; `listRepos` gives the remaining entries in file order. |
| 2 | test | Read: `listRepos` gives each entry with exactly `repo`, `path`, `trigger`, `added`, in file order, and `path` is `<home>/repos.yaml`. No file, no home folder, an empty file, a file of only comments, `[]`, `~` and `null` each give no repos and no warnings, and create nothing. |
| 3 | test | The home folder: `home` wins when not blank (trimmed); a blank `home` falls back; `HYDRALOOP_HOME` in `env` is used when set and not blank; else `<userHome>/.hydraloop`. `reposFilePath` gives the same path and reads nothing. |
| 4 | test | Bad file (the same-repo check runs only when every item passes): YAML syntax error (with line and column), more than one document, a root that is a map or text, a null item, an item that is text, a missing key, a value `toJS` cannot build (too many aliases), and a bad value for each key each throw `ConfigError` (`CONFIG_INVALID`) with the exact lines in `design.md`, the file shown with `~` for the user's home. |
| 5 | test | Value rules: for `repo`, `path` and `added`, an empty value, a value of only spaces, spaces at the ends and a two-line value each give exactly one line with the design's message. `repo` with a part made only of dots, `path` that is relative or starts with `~`, and `added` that is not a real date (`2026-02-30`, `2026-13-01`) or not `YYYY-MM-DD` (`2026-1-5`) are rejected. A number for `added` gives the wrong-type line. Under a `%YAML 1.1` line, `added: 2026-12-11` is still read as text and passes. |
| 6 | test | Unknown keys: an item key not in the four is kept in the file after an add or a remove, not in the result, and gives the warning `<file>: unknown key [i].<key>; it is kept but not used`. |
| 7 | test | Same repo: a file listing one repo twice, with only case different, throws `<file>: [j].repo is the same repo as [i].repo`. A name with the Kelvin sign U+212A in place of `k` is not the same repo as one with `k` (it fails the `repo` rule instead). |
| 8 | test | Add: `addRepo` appends a block entry with keys in the order `repo`, `path`, `trigger`, `added`, returns it, and makes the home folder and the file when missing. `added` left out is today's UTC date from `now`. An add to an empty file, a file of only comments, and `[]` works and keeps the comments. Earlier entries keep their comments, key order, quoting and blank lines (indentation may be redrawn). A long path is not wrapped. An add to a `~` root with a comment on it keeps the comment. An add to a flow list with items keeps it flow. |
| 9 | test | Add refused: a repo already listed (also with other case) throws `ConfigError` with `<file>: <repo> is already listed at [i] as <listed>; remove it first`, and the file is unchanged byte for byte. A bad new entry throws with lines `<file> (new entry): <key> <phrase>` and writes nothing. A bad file throws its own lines and is unchanged. |
| 10 | test | Remove: `removeRepo` removes the entry (any case of A-Z), returns true, and keeps the comment block above it and the comment lines after it (moved to the next entry, or to the end when it was last). Removing an entry that ends with an indented comment followed by a column-0 comment about the next entry keeps both lines; the same with a column-0 end-of-file comment. Comments inside the removed entry go with it. A repo not listed returns false and leaves the file unchanged; no file returns false and creates nothing. Removing the only entry, with the header comment right above it, leaves the comment above an empty list that `listRepos` reads as no repos. A bad repo throws `<file> (remove): repo must be owner/name`. |
| 11 | test | A write keeps the file's mode, and a symlinked `repos.yaml` stays a symlink with the target changed. A read error other than not found (the path is a folder) throws `<file>: cannot read it (EISDIR)`. |
| 12 | test | `src/core/index.ts` exports `REPOS_FILE`, `reposFilePath`, `listRepos`, `addRepo` and `removeRepo`. Every earlier test passes as is. |
| 13 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` pass. |
