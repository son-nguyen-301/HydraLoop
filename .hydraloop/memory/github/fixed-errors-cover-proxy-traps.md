---
type: pattern
scope: [src/core/, .hydraloop/specs/]
anchor: [src/core/github/client.ts, src/core/github/rest-client.ts]
captured: 2026-12-11
source: run 20261211-1544-0c53, PR #450
---
# "A read that throws" must cover the object check and own-key check, not only the getter
HL-306 wrapped each property read in a `try` so a getter that throws gives the fixed `TypeError`. Both round 1 reviewers then showed that a Proxy whose `getOwnPropertyDescriptor` trap throws, or a revoked Proxy, still leaks its own error, because `Array.isArray` and `Object.hasOwn` ran outside the `try`. The fix needed a new test file the spec's diff-scope item did not list, so it went to backlog #451. When a spec says a read that throws gives a fixed message, write it as "any step on the argument that throws": put the object check, `Object.hasOwn` and the read in one `try`, and name a Proxy and a revoked Proxy in the test cases.
