# Draft decisions: HL-218

Each row gets a D-number when the task lands.

| Decision | Why |
| --- | --- |
| A task's branch, spec folder and PR title come from `src/core/ids.ts`. `branchFor(config, id, title)` gives `<prefix>/<digits>-<slug>`, at most 50 characters. The prefix is the config `branch`, else `id` in lower case (as `hydraloop push`, D-073). The digits are the ID's number as written (`031`). The slug is the title with a leading head of the same ID dropped, accents stripped (NFKD, combining marks dropped, then a fixed table for letters such as `đ` and `ß`), lower case, ASCII letters and digits only, words joined by `-`. It keeps the most whole words that fit; when the first word alone does not fit, it is cut to fit; with no word, the branch is `<prefix>/<digits>`. `specDir(id)` gives `.hydraloop/specs/<id>` (D-025). `prTitle(issue)` gives the issue title in the first form, `<id> - <title>`, whichever of the three heads the issue used. A wrong argument is a `TypeError` with a fixed message that never echoes the value. | Story 2.5 and HL-218: an owner finds a task's issue, branch, PR and spec folder from its ID. Story 2.5 names `hr/031-add-a-link-checker` and a PR title the same as the issue title; epic E5 (story on `pr open`) says the PR title is `<ID> - <issue title>`. The same prefix rule as push means push takes every branch the core makes. From HL-218. |
