---
type: pattern
scope: [scripts/, test/fixtures/github/, fixtures, scrubbing]
anchor: [scripts/smoke-github.ts]
captured: 2026-12-12
source: run 20261212-0922-e463, PR #485
---
# When you scrub logins from GitHub answers, keep the login github and bot logins
A real check-runs answer has `app.owner.login: "github"`. The first HL-318 scrub replaced every login as a word, so `api.github.com` became `api.fake-user-3.com` and `git@github.com` broke too. The tester found it before the build. `scrubAnswers` now keeps `github` and `[bot]` logins and replaces the rest in one regex pass, so a fake value is never replaced again. Also pick a rich issue and PR (`--issue 67 --pull 483`): the first open issue had no comments and no blockers, so its fixtures were empty lists.
