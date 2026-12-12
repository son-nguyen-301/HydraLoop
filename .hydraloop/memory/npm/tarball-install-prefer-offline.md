---
type: pattern
scope: [scripts/pack-check.sh, package.json, npm pack]
anchor: [scripts/pack-check.sh]
captured: 2026-12-12
source: run 20261211-1850-fa6a, PR #461
---
# Install a packed tarball with --prefer-offline, not --offline, and pass --ignore-scripts=false to npm pack
In the cloud sandbox, `npm install --offline <tarball>` fails with ENOTCACHED for `commander`: `npm ci` there does not fill the npm cache with the runtime dependencies. `--prefer-offline` works and uses the registry only when the cache is cold. Review round 1 of HL-111 also found that `ignore-scripts=true` in the npm config skips `prepack`, so `npm pack` would ship an old `dist/`; `npm pack --ignore-scripts=false` makes `prepack` run anyway (checked: without the flag `dist/` stayed missing).
