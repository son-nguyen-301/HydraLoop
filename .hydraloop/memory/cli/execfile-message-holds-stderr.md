---
type: pattern
scope: [src/cli/, src/core/, child processes, error lines]
anchor: [src/cli/commands/push.ts]
captured: 2026-12-12
source: run 20261212-0310-e43f, PR #462
---
# The error of a failed execFile holds the child's whole stderr in its message
In HL-215 the git runner rejected with `error.message` when git was killed by a signal. For `execFile` that message is `Command failed: <command>` plus the full stderr, so a URL credential reached the log unmasked. Review round 2 showed it with a stub git on PATH that prints a token and kills itself. Build the reason from `error.signal` or a string `error.code` only, and test it with a stub on PATH (no git, and a git killed by SIGKILL).
