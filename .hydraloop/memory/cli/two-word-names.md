---
type: pattern
scope: [src/cli/, test/cli/]
anchor: [src/cli/run.ts, src/cli/registry.ts]
captured: 2026-11-29
source: run 20261129-1532-afcd, PR #421
---
# A two-word command is a group in commander, not a name with a space
Commander 14 reads `program.command('config check')` as a command `config` with a required argument `check`, so `config junk` ran the same handler. HL-203 found it with a 5-line probe before the design. Since PR #421, `runCli` builds a group for the first word and `Registry.group` sets its summary; a name is one or two words. A test that walks `defaultRegistry().list()` must split each name into argv words (`[...name.split(' '), '--help']`); two HL-106 tests broke on that. Probe commander with a throwaway script before you design on its parsing.
