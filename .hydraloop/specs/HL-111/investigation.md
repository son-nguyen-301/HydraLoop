# Investigation: HL-111 Set package files, bin and LICENSE

Run 20261211-1850-fa6a. Issue #17, story #16 (1.4 Packaging and the release process), epic #1.

## What exists today

- `package.json`: name `hydraloop`, version `0.0.0`, `"license": "MIT"`, `"bin": { "hydraloop": "dist/cli/main.js" }`, `"files": ["dist/", "schema/"]` (D-045, from HL-204). No `prepack` script, no `pack:check` script, no `"private"` field.
- `LICENSE`: does not exist. `package.json` already says MIT.
- `scripts/`: only `build-schema.mjs` (`npm run build` runs it after `tsc` and writes `schema/hydraloop.schema.json`).
- `runbook/`: does not exist. E5 (story "Runbook v1 shipped in the package") adds `runbook/1.0/LOOP.md` and checks it is packed. A `files` entry that matches nothing is fine: `npm pack --dry-run` with `runbook/` in the list packs the same files and gives no error (tried in this run).
- `tsconfig.json`: `sourceMap: true`, `declaration: true`, no `inlineSources`. So each `dist/**/*.js.map` points at `../src/**/*.ts`, which the package does not hold.
- `src/cli/version.ts`: `readVersion` reads `../../package.json` from `dist/cli/`. npm always packs `package.json`, so `--version` works from an install.
- `npm run clean` removes `dist/`. `npm run build` does not clean first, so a file left in `dist/` from an older build would ship.
- CI (`.github/workflows/ci.yml`, D-022) runs lint, typecheck, test and build. It does not pack.
- `CONTRIBUTING.md` "Scripts" lists every npm script in a table.

## Notes on the issue

- #17, run 20261128-1640-639a (HL-101, PR #386): no `"private": true`; an accidental `npm publish` would ship `hydraloop@0.0.0`. Decide whether to keep the package private until the first release.
- #17, run 20261211-0603-0ba2 (HL-204, PR #434): keep `schema/` in the list; the source maps point at `src/` files the package does not hold, so pick `inlineSources: true` or leave the maps out; `npm run build` also writes `schema/`, so `prepack` builds both.

## What the issue asks

1. `files`: dist, runbook, README.md, LICENSE. Keep `schema/` (D-045).
2. A `prepack` script that runs the build.
3. A `pack:check` script (`scripts/pack-check.sh`) that packs, installs the tarball in a temp folder and runs `--version`.
4. `LICENSE` (MIT).
5. Proof: `npm run pack:check` prints the version and exits 0.

## Tried in this run

- Pack into a temp folder, then `npm install --offline <tarball>` in an empty project: fails with `ENOTCACHED` for `commander`. The npm cache here does not hold the runtime dependencies.
- Same with `--prefer-offline`: installs 5 packages in about 1 s, and `node_modules/.bin/hydraloop --version` prints `0.0.0`. npm sets the bin link, so no exec-bit problem (memory `cli/bin-proofs.md`).

So `pack:check` uses the registry when the cache is cold. It is a script Son or a run calls by hand, not a test in `npm test`, so hard rule 4 (tests never call real services) does not cover it. It never publishes.

## Depth

small: the issue has the `size:small` label. One area (packaging), no new module or command, no file format change. It replaces D-045 with a wider `files` list; D-045 already says HL-111 owns the rest of the list, so this is not a change of direction.

## Choices

- Source maps: `inlineSources: true` in `tsconfig.json`. Each map then holds its source, so a debugger shows the TypeScript, and no map points at a missing file. Leaving the maps out would keep a `sourceMappingURL` line in each `.js` that points at a missing map.
- `private`: not set. Only Son publishes, by hand (story 1.4, HL-112), and a private flag would make him edit `package.json` before each publish. Hard rule 5 and the `never` list already forbid a run from publishing.
- `prepack` runs `npm run clean && npm run build`, so a stale file in `dist/` never ships.
- `pack:check` also checks the packed file list against the allowed list, which is story 1.4's first acceptance line.

## Open questions

None that block. The `private` choice is a draft decision Son sees at review time.
