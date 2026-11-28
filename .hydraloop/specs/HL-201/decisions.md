# Draft decisions: HL-201

These get D-numbers when the task lands.

1. **Use zod 4, pinned to `~4.6.7`, for config schemas, and yaml, pinned to `~2.9.1`, to parse YAML.** Why: one schema gives both the check and the `RepoConfig` type. Both have no dependencies and run on Node 20. From HL-201.
2. **In `hydraloop.yaml`, an unknown top-level key is kept (the loader warns), and an unknown key inside a block is an error, except in `models`.** Why: a newer file still loads in an older core, but a typo inside a block never drops a value without a word. `models` is left open for E14. From HL-201.
