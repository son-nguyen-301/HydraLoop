---
type: pattern
scope: [src/core/github/, scripts/, cloud session, proxy, fetch]
anchor: [src/core/github/request.ts]
captured: 2026-12-12
source: run 20261212-0903-f12f, PR #483
---
# Node's fetch in a cloud session needs NODE_USE_ENV_PROXY=1, or GitHub answers 401
In a Claude Code cloud session, `gh` and git go through the agent proxy, which adds the real token. Node's global `fetch` does not read `HTTPS_PROXY`, so a call from the core goes direct and GitHub answers 401 "Bad credentials". Run any Node code that calls GitHub with `NODE_USE_ENV_PROXY=1` (Node 22.21 or newer); Node then prints an UNDICI-EHPA warning, which is harmless. HL-315 found it with `npm run smoke:github`; #484 tracks a fix in the core.
