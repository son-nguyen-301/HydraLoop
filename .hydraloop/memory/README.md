# HydraLoop memory

One file per entry, in a folder per area, for example `github/rest-only.md`. Two PRs never edit the same file, so they never conflict. There is no index file: a run lists the folders and reads the front matter.

- `type: pattern` is what to do and why. `type: qa` is a saved answer from Son, with `captured`, `freshness` and `anchor`.
- A run applies an entry only when its `scope` or `anchor` matches the task, and names each entry it applies.
- A `qa` entry past its freshness, or whose anchor files changed since `captured`, is stale and is not used.
- `archive/` holds replaced entries. Runs never read it.

The full format and the rules for writing entries are in `.hydraloop/LOOP.md` section 14.
