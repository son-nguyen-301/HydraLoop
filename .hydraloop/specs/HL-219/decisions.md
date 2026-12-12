# Draft decisions: HL-219

Each row gets a D-number when the task lands.

| Decision | Why |
| --- | --- |
| `nextFreeId(gh, config)` in `src/core/next-id.ts` gives the next free task ID: the highest number found plus one, as `formatTaskId` writes it, or `<id>-001` when there is none. It calls `gh.listIssues({ state: 'all' })`, then `gh.listPullRequests({ state: 'all' })`, once each, and reads the ID at the start of each title with `parseTaskId(title, config.id)`; nothing else counts. It uses no search call and no lock of its own. It does not read `found_id_start`. A highest number at the largest safe integer is a `RangeError`. A wrong argument is a `TypeError` with a fixed message, before any call. | Story 2.5 and HL-219: the next free ID is one more than the highest ID in any issue or PR title, open or closed. The issue asks for the list call with state all, not search, and says the run lock keeps two runs from numbering at once. From HL-219. |
