---
type: pattern
scope: [package.json, package-lock.json]
anchor: [package-lock.json]
captured: 2026-11-28
source: run 20261128-1653-68eb, PR #387
---
# npm 10.9 crashes on npm install of Vitest; use npm 11 for the install
In the cloud sandbox (npm 10.9.9), `npm install` of vitest and @vitest/coverage-v8 4.1.x fails with "Cannot read properties of null (reading 'edgesOut')". Vite 8 has optional peers that pull in vitest 5, and npm 10.9 trips on that peer set. Run `npx -y npm@11 install` (or `npm install --legacy-peer-deps` for that one install) to change the lockfile. Then check that a plain `npm ci` with the sandbox npm still works on the new lockfile; it did here.
