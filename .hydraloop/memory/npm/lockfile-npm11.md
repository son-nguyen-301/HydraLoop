---
type: pattern
scope: [package.json, package-lock.json]
anchor: [package-lock.json]
captured: 2026-11-28
source: run 20261128-1708-3b97, PR #388
---
# Change the lockfile with npm 11, even when npm 10.9 does not crash
The lockfile was written by npm 11. In the cloud sandbox (npm 10.9.9), `npm install <pkg>` worked but removed the `libc` fields of the optional native packages (rollup and friends), which adds churn and can pick the wrong native build. Run `npx -y npm@11 install <pkg> --save` for every lockfile change, then check the diff only adds what you meant, and check that a plain `npm ci` still works.
