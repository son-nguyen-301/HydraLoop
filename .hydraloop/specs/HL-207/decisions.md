# Draft decisions: HL-207

These get D-numbers when the task lands.

| Date | Decision | Why | Replaces |
| --- | --- | --- | --- |
| 2026-11-29 | A run is a cloud run when `CLAUDE_CODE_REMOTE` or `GITHUB_ACTIONS` is `true` (trimmed, any case), unless `HYDRALOOP_LOCAL` is `true`, which forces a local run. Any other value counts as unset. A cloud run reads only `hydraloop.yaml`, never the global file, and `loadConfig` logs one line that says so, through its `log` option (default stderr). | A cloud session and a CI job have no owner's home folder, and a global file left there must not change a run. Tests and debugging need a way to force a local run. From HL-207 (PR #401). | — |
