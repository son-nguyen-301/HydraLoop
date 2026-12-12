---
type: pattern
scope: [test/support/, src/core/never/, scans, allow lists]
anchor: [test/support/no-graphql.ts]
captured: 2026-12-12
source: run 20261212-0553-7691, PR #469
---
# An allow-line rule for a text scan must say what may follow a closed block comment
In HL-304 the GraphQL scan allows a line whose comment starts with `no graphql:`. The security reviewer found that `/* no graphql: x */ fetch('/graphql')` also passes, since the rule excuses the whole line. When a scan excuses a line by its comment, decide in the spec whether code after a closed `*/` counts, and either check it or put it on the "does not see" list.
