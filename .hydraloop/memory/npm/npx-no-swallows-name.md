---
type: pattern
scope: [package.json, .hydraloop/specs/]
anchor: []
captured: 2026-11-29
source: run 20261129-1036-eb19, PR #407
---
# With npm 10.9, `npx --no <tool>` does not run the tool; use `npx --no --offline <tool>`
In the cloud sandbox (npm 10.9.9), npm reads the tool name as the value of `--no`. So `npx --no prettier --version` prints npm's own version and runs no Prettier, and a proof built on it checks nothing. The HL-103 tester found this. Write `npx --no --offline <tool>` (or call `node_modules/.bin/<tool>`) in proofs, so the command never fetches from the registry and really runs the local tool.
