---
type: pattern
scope: [.hydraloop/specs/, shape, investigate, test/]
anchor: []
captured: 2026-12-12
source: run 20261212-1031-02b3, PR #495
---
# Before a bug fix, find the old tests that assert the bug
In HL-2001 the investigation said no old test would break, from a grep of two test files. The build then broke `test/cli/groups.test.ts`, which ran `version` with `runCli` given `9.9.9` and expected the package.json version: the very bug the task fixed. Changing it needed the code reviewer's OK. When a task fixes a behaviour, grep every test for the old output (here the version, through `PKG_VERSION`), name each hit in investigation.md, and tell the tester which old tests the fix must change.
