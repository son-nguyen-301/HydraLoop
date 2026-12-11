---
type: pattern
scope: [src/core/config/, schema/, JSON Schema]
anchor: [src/core/config/json-schema.ts, package-lock.json]
captured: 2026-12-11
source: run 20261211-0603-0ba2, PR #434
---
# Make JSON Schema with zod's own z.toJSONSchema, in input mode, and check it against zod
zod-to-json-schema 3.25.2 gives only a `$schema` line for a zod 4 schema, so the HL-204 issue step to add it was wrong; `z.toJSONSchema` is built in. Use `io: 'input'`: the default output mode marks every key with a default as required, and an editor checks what the owner types. A refine does not reach JSON Schema, so check that the schema uses regex kinds only. Test each sample with ajv and with `safeParse` and expect the same verdict; the HL-204 tester found that a `line` value with spaces at the ends is valid in both, which the spec had called bad.
