# Spec: HL-111 Set package files, bin and LICENSE

## Goal

`npm pack` makes a tarball that holds only what a user needs: the built code, the schema, the runbook (once it exists), README and LICENSE. The package builds itself before it packs. One command, `npm run pack:check`, proves the tarball installs and its bin runs.

## In scope

- `package.json`:
  - `"files": ["dist/", "runbook/", "schema/", "README.md", "LICENSE"]`, in that order.
  - `"prepack": "npm run clean && npm run build"`.
  - `"pack:check": "sh scripts/pack-check.sh"`.
  - No `"private"` field. The other fields stay as they are.
- `LICENSE`: the MIT License text, `Copyright (c) 2026 Nguyen Hai Son`.
- `scripts/pack-check.sh` (POSIX `sh`, `set -eu`). It:
  1. runs `npm pack` from the repo root into a new temp folder (so `prepack` builds);
  2. lists the tarball and fails (exit not 0, one stderr line `pack:check: files outside the allowed list:` then one line per path) when a path is not under `dist/`, `runbook/` or `schema/` and is not `package.json`, `README.md` or `LICENSE`;
  3. installs the tarball with `npm install --prefer-offline --no-audit --no-fund` into a new empty project in the temp folder;
  4. runs that project's `node_modules/.bin/hydraloop --version`, and fails when the output is not the `version` in the repo's `package.json` (stderr names both);
  5. prints the version alone on stdout, exits 0, and removes the temp folder on every normal or error exit (not when a signal kills it: `sh` here is dash, which runs no EXIT trap then).
  It never runs `npm publish`. In the repo it writes only the `dist/` and `schema/` that `prepack` rebuilds (`npm pack` gets `--ignore-scripts=false`, so `prepack` runs even when the npm config sets `ignore-scripts`). Other writes go to the temp folder and the npm cache.
- `tsconfig.json`: `"inlineSources": true`, so every map in `dist/` holds its source.
- `CONTRIBUTING.md` "Scripts" table: rows for `npm run pack:check` and for `prepack` (runs on `npm pack` and `npm publish`).
- Draft decisions in `.hydraloop/specs/HL-111/decisions.md`.

## Out of scope

- CHANGELOG and the release steps (HL-112).
- The `runbook/` folder and its contents (E5).
- Any change to CI, `src/`, or an owner path. Running `pack:check` in CI.
- Publishing. A `"private"` flag.

## Acceptance items

| # | Proof | Item |
| --- | --- | --- |
| 1 | command | The issue's check: `npm run pack:check` prints the `version` from `package.json` as its last stdout line and exits 0. `git status --porcelain` (leaving out `.hydraloop/specs/HL-111/evidence/`) is the same before and after, no `hydraloop-*.tgz` is left in the repo root, and with `TMPDIR` set to a new empty folder (and `NODE_DISABLE_COMPILE_CACHE=1`, since npm itself writes `node-compile-cache/` there), that folder is empty again after the run. |
| 2 | test | `package.json` has the `files` list, the `prepack` script and the `pack:check` script exactly as "In scope" says, still has `"license": "MIT"` and `"bin": { "hydraloop": "dist/cli/main.js" }`, and has no `private` field. |
| 3 | test | `LICENSE` starts with `MIT License`, holds the line `Copyright (c) 2026 Nguyen Hai Son`, and holds the MIT grant ("Permission is hereby granted, free of charge") and the warranty text ("THE SOFTWARE IS PROVIDED \"AS IS\""). |
| 4 | test | `tsconfig.json` sets `compilerOptions.inlineSources` to `true` and still sets `sourceMap` and `declaration` to `true`. |
| 5 | command | After `npm run build`, every `dist/**/*.js.map` has a `sourcesContent` array with one non-empty string per entry in `sources`. |
| 6 | command | `npm pack --dry-run --json` lists only `package.json`, `README.md`, `LICENSE` and paths under `dist/` and `schema/` (`runbook/` does not exist yet). It holds `LICENSE`, `dist/cli/main.js` and `schema/hydraloop.schema.json`, and no path under `src/`, `test/`, `planning/`, `.hydraloop/` or `scripts/`. |
| 7 | command | Bad case: in a temp copy of the repo whose `files` list also has `scripts/`, `sh scripts/pack-check.sh` exits not 0, prints `pack:check: files outside the allowed list:` and `scripts/pack-check.sh` on stderr, and runs no install: an `npm` wrapper first on `PATH` logs each call, and the log has no `install` call. With `TMPDIR` set to a new empty folder (and `NODE_DISABLE_COMPILE_CACHE=1`), that folder is empty again after the run. |
| 8 | command | Bad case: a stale file put in `dist/` before `npm pack --dry-run` is gone from the list (the `prepack` clean works). |
| 9 | command | Nothing in `package.json` or `scripts/` runs `npm publish`: `grep -rn "publish"` over `package.json` and `scripts/` finds no line that runs it. (Docs and `decisions.md` may name it.) |
| 10 | command | `CONTRIBUTING.md` "Scripts" has a row whose first cell is `` `npm run pack:check` `` and a row whose first cell names `prepack`. |
| 11 | command | The checks pass: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `cd planning && npm ci && npm run check`. |
| 12 | command | The diff touches only `package.json`, `LICENSE`, `scripts/pack-check.sh`, `tsconfig.json`, `CONTRIBUTING.md`, new test files under `test/` (status `A`), files under `.hydraloop/specs/HL-111/`, and files under `.hydraloop/memory/` (not `archive/`). `package-lock.json` does not change. The `package.json` diff changes only the `files` list and adds the `prepack` and `pack:check` lines; the `tsconfig.json` diff only adds `inlineSources`. |
| 13 | command | Bad case: in a temp copy of the repo where `src/cli/version.ts` makes `--version` print `9.9.9-wrong`, `sh scripts/pack-check.sh` exits not 0 and its stderr line names both `9.9.9-wrong` and the `package.json` version. |
