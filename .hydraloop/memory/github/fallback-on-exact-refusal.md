---
type: pattern
scope: [src/core/github/, fallbacks, error handling]
anchor: [src/core/github/request.ts, src/core/github/rest-client.ts]
captured: 2026-12-12
source: run 20261212-0605-87bf, PR #470
---
# A fallback on a GitHub error must match the one refusal it is for, not "a 403 that is not a rate limit"
HL-308 first made `whoAmI` fall back to `GITHUB_ACTOR` on any 403 whose message did not start with `GitHub rate limit`. The security reviewer showed that `request` gives that prefix only for a wait of 5 minutes or more: a short rate limit that runs out of retries ends as `GitHub answered 403 to GET /user: API rate limit exceeded.`, and a secondary limit with no headers never counts as a limit. The fix matched the exact error `request` builds for GitHub's refusal (`... Resource not accessible by integration.`). When a caller turns one GitHub error into another path, match that error exactly and test a rate limit that ran out of retries.
