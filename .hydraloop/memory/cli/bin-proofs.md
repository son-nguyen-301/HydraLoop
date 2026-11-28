---
type: pattern
scope: [src/cli/, package.json]
anchor: [package.json]
captured: 2026-11-28
source: run 20261128-1708-3b97, PR #388
---
# Prove the hydraloop bin through a real npm link, not a bare symlink
`tsc` writes `dist/cli/main.js` with mode 0644, so a plain symlink to it fails with "Permission denied". npm sets the exec bit when it links a bin. To run the bin the way users get it, use `tmp=$(mktemp -d) && npm install -g --prefix "$tmp" --offline --install-links=false .` and run `"$tmp/bin/hydraloop"`. It needs no registry and touches no real global folder. `node dist/cli/main.js` needs no exec bit.
