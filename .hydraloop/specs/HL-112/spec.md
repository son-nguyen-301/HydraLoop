# Spec: HL-112 Write CHANGELOG and the release steps

## Goal

Son can cut a HydraLoop release by hand from one page, `docs/releasing.md`, and every release has its notes in `CHANGELOG.md`. The loop never pushes tags, publishes a release or publishes to npm.

## In scope

- `CHANGELOG.md`, new, in the Keep a Changelog 1.1.0 format:
  - `# Changelog`, a short intro that links Keep a Changelog 1.1.0 and Semantic Versioning 2.0.0.
  - `## [Unreleased]` as the only version section (nothing is released yet; `package.json` is `0.0.0`). Under it only the Keep a Changelog headings (`### Added`, `### Changed`, `### Deprecated`, `### Removed`, `### Fixed`, `### Security`). An `### Added` list says what `main` holds today, one line per part, each naming the task IDs that built it.
  - A link line `[Unreleased]: <url>` at the end.
- `docs/releasing.md`, new. It says, in this order:
  - who releases: only Son, by hand. The loop never pushes tags, publishes a GitHub release or publishes to npm (hard rule 5, D-046 `tags-releases`, the `never` list in `hydraloop.yaml`).
  - the versions: the package version in `package.json` (semver, tag `v<version>`) and the runbook version (`runbook:` in `hydraloop.yaml`). The release notes name both. The `runbook/` folder ships in the package once E5 adds it (planned).
  - when a release is ready: no open issue has its `release:v<version>` label. A loop run says so in its summary (LOOP.md section 15).
  - what Son needs first.
  - the steps, numbered, in this order: (1) a branch from `origin/main`; (2) bump the version with `npm version <version> --no-git-tag-version`; (3) update `CHANGELOG.md`: move the Unreleased lines to a new `## [<version>] - <date>` section and update the link lines; (4) run the checks, including `npm run pack:check`, which must print the new version; (5) commit, push, open a PR, wait for CI, merge; (6) tag the merge commit on `main` with `git tag -a v<version>` and `git push origin v<version>`; (7) `npm publish` from a clean checkout of the tag, then check the published version; (8) publish the draft GitHub release for that version, with the changelog section as its notes.
  - what to do when a step fails after the tag is pushed (never move a pushed tag, never reuse a published version).
- Draft decision in `.hydraloop/specs/HL-112/decisions.md`.

## Out of scope

- Any change to `package.json`, `package-lock.json`, `src/`, `test/`, `scripts/`, CI or any owner path. A release workflow. Publishing anything.
- A rule that task PRs edit `CHANGELOG.md`. Son writes each release's section at release time.
- Links to the new files from README or CONTRIBUTING.

## Acceptance items

| # | Proof | Item |
| --- | --- | --- |
| 1 | run | The issue's check: the owner reads `docs/releasing.md` and can follow it. A fresh agent that has read nothing else in the repo follows `docs/releasing.md` in a temp clone of the task branch, for a made-up version `0.1.0`, up to the steps that need Son's accounts: it makes the branch, bumps the version, updates `CHANGELOG.md`, runs the checks (`npm run pack:check` prints `0.1.0`), stands in for the PR and merge with a local `git merge --no-ff` into `main` in the clone, and tags that merge commit in the clone. It never runs `git push` (not even to the local origin), never runs `npm publish` (not even `--dry-run`) and never calls GitHub. It reports each step it could not follow, or that a command did not do what the doc says. It reports none. The steps that need Son's accounts (push the tag, `npm publish`, publish the release) are a live check. |
| 2 | command | `CHANGELOG.md` starts with `# Changelog`, links `https://keepachangelog.com/en/1.1.0/` and `https://semver.org/spec/v2.0.0.html`. Its only level-2 heading is `## [Unreleased]`. Every level-3 heading is one of the six Keep a Changelog headings, and `### Added` is there with at least one list line. The file ends with a line that starts `[Unreleased]: https://github.com/son-nguyen-301/HydraLoop/`. |
| 3 | command | Every task ID (`HL-<n>`) in `CHANGELOG.md` has a spec folder `.hydraloop/specs/HL-<n>/` on the branch. Every `### Added` list line names at least one task ID. |
| 4 | command | `docs/releasing.md` holds, in this order: `npm version` with `--no-git-tag-version`, `CHANGELOG.md`, `npm run pack:check`, `git tag -a v`, `git push origin v`, `npm publish`, and a step that publishes the draft GitHub release. Every `npm version` line in it has `--no-git-tag-version`. |
| 5 | command | `docs/releasing.md` says the loop never pushes tags, never publishes a release and never publishes to npm (one sentence naming all three), and names `runbook:` in `hydraloop.yaml` and the `version` in `package.json`. |
| 6 | command | In both files: every relative link and every repo path in backticks points to a file or folder that exists on the branch, apart from placeholders with `<...>` and `runbook/` (planned, E5). Every `npm run <x>` is a real script in `package.json`. Neither file holds an emoji. |
| 7 | command | The checks pass: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `cd planning && npm ci && npm run check`. |
| 8 | command | The diff touches only `CHANGELOG.md` and `docs/releasing.md` (both new, status `A`), files under `.hydraloop/specs/HL-112/`, and files under `.hydraloop/memory/` (not `archive/`). |
