# Plan: HL-111

## Files

- `package.json` (change): `files`, `prepack`, `pack:check`.
- `LICENSE` (new): MIT text.
- `scripts/pack-check.sh` (new): the steps in spec "In scope".
- `tsconfig.json` (change): `inlineSources: true`.
- `CONTRIBUTING.md` (change): two rows in "Scripts".
- `test/package.test.ts` (new, by the tester): items 2, 3 and 4. It reads `package.json`, `LICENSE` and `tsconfig.json` from the repo root with `readFileSync`. No npm, no network.
- `.hydraloop/specs/HL-111/`: stage files, `proofs.sh`, `evidence/`.

## Steps

1. Tester writes `tests.md` and `test/package.test.ts`; the tests fail on the code as it is.
2. `package.json`: set `files`, add `prepack` and `pack:check`. Keep key order: the scripts go after `build`.
3. `LICENSE`: the standard MIT text with the copyright line.
4. `tsconfig.json`: add `inlineSources` after `sourceMap`.
5. `scripts/pack-check.sh`: `set -eu`; `root` from the script path; `tmp=$(mktemp -d)` and `trap 'rm -rf "$tmp"' EXIT`; `npm pack --pack-destination "$tmp"` with stdout to `/dev/null`; list with `tar -tzf`, strip `package/`, filter with one `grep -v -E` of the allowed paths; install in `$tmp/app` (a `package.json` of `{}`); compare `--version` with `node -p` of the repo version (path passed as an argument, not pasted in the code); print the version.
6. `CONTRIBUTING.md`: rows after `npm run build`.
7. `npm run format`, `npm run lint`, then all checks. Commit and push after each step that works.
8. `proofs.sh` in the spec folder runs items 1 and 5 to 12 and writes `evidence/`.

## Tests to add

- `test/package.test.ts`: the `package.json` fields, the LICENSE text, the `tsconfig.json` options.

## Risks

- `npm install` of the tarball needs the registry when the npm cache is cold. The script uses `--prefer-offline`. It is not part of `npm test`, so tests stay off the network.
- `inlineSources` makes the maps larger. The package has no size limit today.
- `prepack` cleans `dist/` before it builds, so a failed build leaves no `dist/`. That is wanted: a broken build must not pack.
- A user `.npmrc` with `ignore-scripts=true` would skip `prepack`. Then the file-list and version checks still run on the old `dist/`.
