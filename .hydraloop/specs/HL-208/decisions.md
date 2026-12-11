# Draft decisions: HL-208

These get a D-number when the task lands.

| Date | Decision | Why | Replaces |
| --- | --- | --- | --- |
| 2026-12-11 | `repos.yaml` sits in the HydraLoop home folder (D-015). Its root is a YAML list; each item has `repo` (`owner/name`, the `hydraloop.yaml` rule), `path` (an absolute path), `trigger` (one of `TRIGGERS`) and `added` (a UTC date, `YYYY-MM-DD`), all required. No file, an empty file, a file of only comments and an empty list mean no repos. Two items are the same repo when they match with only A-Z folded; the same repo twice is an error. Unknown keys in an item are kept, with a warning each. `src/core/config/repos.ts` reads it with `listRepos`, and `addRepo` and `removeRepo` change it through the yaml document API and write it in place, so comments, order and quoting stay. `addRepo` refuses a repo already listed. `removeRepo` keeps the comment block above the removed item. Every problem is a `ConfigError` line in the D-013 format. | The plan says "a list of { repo, path, trigger, added }" and asks to keep the owner's comments. GitHub names ignore case. An item listed twice would make status and the daemon run a repo twice. Keeping unknown keys follows D-012. From HL-208 (PR #432). | — |
