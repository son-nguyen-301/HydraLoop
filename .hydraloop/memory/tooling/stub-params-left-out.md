---
type: pattern
scope: [src/, test/, .hydraloop/specs/]
anchor: [eslint.config.js]
captured: 2026-12-11
source: run 20261211-1520-5dc3, PR #449
---
# A stub method leaves out its unused parameters; an underscore does not pass lint
In HL-305 the plan said to name the unused parameters of the empty client's calls with `_` so lint passes. It does not: `eslint.config.js` sets no `argsIgnorePattern`, so `@typescript-eslint/no-unused-vars` gave 13 errors. A class method with fewer parameters still implements its interface, so leave the unused ones out and let the task that builds the call add them. Write this in the plan, not `_` names.
