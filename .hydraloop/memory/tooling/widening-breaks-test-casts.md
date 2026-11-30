---
type: pattern
scope: [src/, test/, review]
anchor: [eslint.config.js]
captured: 2026-11-30
source: run 20261130-0905-3af3, PR #427
---
# Widening a parameter type in src can make an approved test's cast fail lint
In HL-212, a review nit asked to type `isMarkerTime(text: string)` as `unknown`. The approved test file casts the function to `(value: unknown) => boolean`, and with the wider type that cast became unneeded, so `@typescript-eslint/no-unnecessary-type-assertion` failed `npm run lint`. An approved test file must not change without the code reviewer's OK. Before you change a type an approved test casts, grep the tests for the name; when a nit would force a test edit, keep the type and say why in the fixed comment.
