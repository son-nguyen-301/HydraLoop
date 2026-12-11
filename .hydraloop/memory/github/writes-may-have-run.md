---
type: pattern
scope: [src/core/github/]
anchor: [src/core/github/request.ts]
captured: 2026-12-11
source: run 20261211-1116-4b94, PR #443
---
# A GitHub write that failed on a 5xx may still have run, so callers read the state back
`request` (HL-302) does not retry a POST on a 5xx or a network error unless the caller passes `idempotent: true`, and any write whose try got one ends its error with "The change may have gone through; check before you try again." Design review round 1 found the case: a merge (`PUT /pulls/{n}/merge`) that worked behind a 502 gets a 405 on the retry, and a DELETE a 404. A caller that creates something (an issue, a comment, a PR) or merges must check for the result before it reports a failure or tries again. A POST that is safe to repeat, such as adding labels, passes `idempotent: true`.
