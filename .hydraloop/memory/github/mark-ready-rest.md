---
type: pattern
scope: [src/core/github/, land, pr open, test/fakes/]
anchor: [src/core/github/rest-client.ts]
captured: 2026-12-11
source: run 20261211-1650-8d7b, PR #454
---
# The REST API cannot mark a draft PR ready, so open PRs as ready and let markReady fail loud
GitHub's REST update call (`PATCH /pulls/{n}`) has no `draft` key and leaves a draft a draft; only GraphQL can mark one ready, and hard rule 2 bans it. HL-309 made `openPullRequest` open a ready PR by default and made `markReady` reject with a fixed `GITHUB_ERROR` while the answer is still a draft. Any caller (pr open, land) must not open a draft it plans to merge, and the fake GitHub (HL-316) must refuse mark ready the same way, or tests pass against a GitHub that does not exist. A cloud session's proxy may offer its own ready route; it is not GitHub's API, so the core does not use it.
