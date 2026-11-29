---
type: pattern
scope: [src/, test/, eslint.config.js, .prettierrc]
anchor: [eslint.config.js, .prettierrc]
captured: 2026-11-29
source: run 20261129-1036-eb19, PR #407
---
# Run `npm run format` and `npm run lint` before each commit of code
Since HL-103, the code style is Prettier (single quotes, no semicolons, width 100), and lint uses the typescript-eslint type-checked rules on `src/` and `test/`. Older specs and memory show code with double quotes and semicolons; do not copy that style. When a test breaks a rule on purpose (it throws a non-Error, or reads a key with no prototype), turn the rule off on that one line with `-- <reason>`. A `@ts-expect-error` line must sit right above its code, so on such a line use a trailing `// eslint-disable-line <rule> -- <reason>`.
