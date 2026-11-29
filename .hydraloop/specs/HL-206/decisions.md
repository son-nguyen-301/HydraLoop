# Draft decisions: HL-206

No numbers yet. The run gives each one the next D-number when the task lands.

1. **The merge takes `hydraloop.yaml` as written (before defaults), fills each gap from the global file by `CONFIG_FIELD_MAP`, then runs the repo schema once. A repo value wins whole, `models` merges per key, and only `never` is joined, repo items first, exact duplicates removed. Each value's source is `repo`, `global` or `default`, keyed by its D-013 path.** Why: the parsed repo config has its defaults filled, so it cannot show a gap; never-rules must never be lost, while a repo list such as `approvers` means what it says. From HL-206.
