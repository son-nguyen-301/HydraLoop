---
type: pattern
scope: [src/core/config/, test/core/config/]
anchor: [src/core/config/index.ts]
captured: 2026-11-29
source: run 20261129-0611-c239, PR #401
---
# To prove a file is not read, spy on the reads, and prove the spy on the read case
HL-207 must not read the global file on a cloud run. The first tests only checked that a broken global file did not throw, and the test spec reviewer showed that a version that read the file and dropped the error still passed. The fix was `test/core/config/index-no-read.test.ts`: `vi.mock` wraps the read calls of `node:fs/promises` and `node:fs`, records each path and calls the real one. The same call on a local run must record the file, so the spy is proven to see the loader's reads. Use no FIFO: a blocked read can hang the test run.
