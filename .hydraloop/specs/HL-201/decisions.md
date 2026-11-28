# Draft decisions: HL-201

These get D-numbers when the task lands.

1. **Use zod 4, pinned to `~4.6.7`, for config schemas, and yaml, pinned to `~2.9.1`, to parse YAML.** Why: one schema gives both the check and the `RepoConfig` type. Both have no dependencies and run on Node 20. From HL-201.
2. **The `hydraloop.yaml` schema keeps unknown keys at every level, and lists the keys it knows (`REPO_CONFIG_KEYS`, `BLOCK_KEYS`), so the loader warns on each unknown key with its path.** Why: a newer file still loads in an older core, later tasks add keys to the blocks, and a typo still gets a warning. From HL-201.
