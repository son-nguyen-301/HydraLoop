---
type: qa
scope: [src/core/markers/, old runner, legacy markers]
anchor: [src/core/markers/legacy.ts]
captured: 2026-11-30
freshness: 180d
source: run 20261130-0838-9708, Son's answer in PR #424
---
# The old runner writes <!-- hk-loop:<kind> --> with no fields, not runner:
Son answered in PR #424 with three real comments from son-nguyen-301/hydrakit PRs #192 and #196. The markers are `<!-- hk-loop:claim -->`, `<!-- hk-loop:review -->` and `<!-- hk-loop:fixed -->`, at the end of the comment, with no run, time or round. The plan calls them `runner:`, so `parseMarkers` reads both prefixes. Son's list of every old kind was not pasted; #425 asks for it. Do not ask again where to get old runner text: the fixture `test/fixtures/markers/runner-comments.txt` has it, with CRLF line ends.
