---
type: pattern
scope: [src/core/github/, src/core/]
anchor: [src/core/github/request.ts]
captured: 2026-12-11
source: run 20261211-1156-b370, PR #446
---
# A loop that follows links from GitHub needs a count cap, not only a repeat check
HL-303 first stopped a link loop only when a next link repeated a URL already asked for. The security reviewer sent empty pages whose next link was always new (`page=n+1`), and paginate ran 20,005 fetches; `limit` did not help, since empty pages add no items. The fix was `MAX_PAGES` (1000) with its own error and test. Any loop driven by GitHub's answers (next links, redirects, retries) needs a fixed upper count, and each link it follows needs the path rule checked after `URL` drops dot segments, since `/a/..//x` becomes `//x`.
