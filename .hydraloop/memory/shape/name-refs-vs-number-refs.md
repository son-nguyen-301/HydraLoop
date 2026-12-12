---
type: pattern
scope: [test/support/, .hydraloop/specs/, shape]
anchor: [test/support/scene.ts]
captured: 2026-12-12
source: run 20261212-0724-4814, PR #476
---
# A builder that checks names first cannot promise a bad number seeds nothing
In HL-317 the plan said "refs are resolved before any seed, so a bad ref seeds nothing". The reviewer showed that a blocker given as an unknown number seeds the issue, then the fake throws, because a number goes to the fake unchecked. Only a bad name fails before the seed. When a builder takes a name or a number, say in the spec which errors come before any seed and which come from the fake after it.
