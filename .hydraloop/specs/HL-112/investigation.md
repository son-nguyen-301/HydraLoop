# Investigation: HL-112 Write CHANGELOG and the release steps

Run 20261212-0742-5d9d. Issue #18, story #16 (1.4 Packaging and the release process), epic #1.

## What exists today

- `CHANGELOG.md`: does not exist. `docs/` holds only `architecture.md`.
- `package.json`: name `hydraloop`, version `0.0.0`, no `private` field (D-072). `prepack` runs `npm run clean && npm run build` (D-070). `npm run pack:check` (`scripts/pack-check.sh`) packs into a temp folder, checks the file list, installs the tarball and runs `hydraloop --version` (D-072).
- `package-lock.json` holds the version twice. `npm version 0.1.0 --no-git-tag-version` changes both and makes no commit and no tag (tried in this run in a temp clone).
- `src/cli/version.ts`: `--version` and `version` read the version from `package.json`.
- CI (`.github/workflows/ci.yml`): lint, typecheck, test and build on Node 20 and 22, on every PR and on push to `main`. Nothing in CI packs or publishes.
- Releases: `planning/project.yaml` lists v0.1.0 to v1.1.0. The planning sync made one draft GitHub release per version (`v0.1.0 - Core foundation`, target `main`, tag `v0.1.0` not pushed yet) and one `release:<version>` label. `planning/README.md` maps a release to "Draft GitHub release, `release:<version>` label and the project's Release field". No tag exists in the repo.
- `.hydraloop/LOOP.md` section 15 step 7: when no open issue has the `release:<version>` label, the run says in its summary that the release is ready for Son. It never publishes or pushes a tag.
- `hydraloop.yaml`: `runbook: 0.1`. Story 1.4 says the runbook ships in the package and its version is pinned by `hydraloop.yaml`, so the release steps must show both versions. `runbook/` does not exist yet; E5 adds it.
- Hard rule 5 and the `never` list: a run never pushes tags, publishes releases or publishes to npm. D-046 has `tags-releases`.

## What the issue asks

1. `CHANGELOG.md` in the Keep a Changelog format.
2. `docs/releasing.md`: bump the version, update the changelog, tag on `main`, `npm publish` by the owner, publish the GitHub release that matches. The loop never pushes tags or publishes releases.
3. Proof (run): the owner reads `docs/releasing.md` and can follow it.

The issue says "the GitHub release that matches the milestone". Milestones here are sprints; a release is a draft GitHub release named by version plus a `release:<version>` label. The doc names the draft release for the version.

## Depth

small: the issue has `size:small`. Two new doc files, no code, no decision change.

## Open questions

- Who writes changelog lines: each task PR, or the owner at release time? A rule for task PRs would need a decision. The doc says the owner writes the release's section at release time from the merged PRs; no new rule for task PRs.
- The run proof can follow the steps only up to the parts that need Son's accounts (tag push, `npm publish`, publishing the release). Those stay a live check for Son.
