---
type: pattern
scope: [src/core/config/]
anchor: [src/core/config/issue-lines.ts, package-lock.json]
captured: 2026-11-29
source: run 20261129-0412-ddaf, PR #394
---
# Probe zod's issue and schema fields before you design on them
The HL-202 design said `_zod.optin` is "optional" for default and prefault keys; in zod 4.6.7 it is "defaulted", and the tester caught it. A union's root issue says `expected: "number"` for a whole-number branch, so take the kind from the branch schema, and an enum branch reports `invalid_value`, not `invalid_type`. The safe-integer bound has `origin: "int"`. Before a design names a zod field, print the real issues for each case with `safeParse`, and keep reading zod internals in `issue-lines.ts` only.
