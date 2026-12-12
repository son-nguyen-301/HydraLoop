---
type: pattern
scope: [scripts/, .hydraloop/specs/, TMPDIR, temp folders]
anchor: []
captured: 2026-12-12
source: run 20261211-1850-fa6a, PR #461
---
# npm writes node-compile-cache/ into TMPDIR, so set NODE_DISABLE_COMPILE_CACHE=1 to prove a temp folder is left empty
In the cloud sandbox (npm 10.9.9), every npm call, even `npm --version`, writes a `node-compile-cache/` folder into `TMPDIR`. The HL-111 tester found that a proof "TMPDIR is empty after the run" could never pass for that reason alone. Set `NODE_DISABLE_COMPILE_CACHE=1` next to `TMPDIR` in such a proof; then npm writes nothing there and the folder shows only what the script under test left.
