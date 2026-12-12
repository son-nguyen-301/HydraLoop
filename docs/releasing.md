# Releasing HydraLoop

Only Son, the owner, cuts a release, by hand, with the steps below. The loop never pushes tags, never publishes a GitHub release and never publishes to npm. Hard rule 5 in [CLAUDE.md](../CLAUDE.md), the never-rule `tags-releases` (D-046) and the `never` list in [hydraloop.yaml](../hydraloop.yaml) forbid it.

The steps use `0.1.0` as the new version. Write your version in its place everywhere.

## The versions

A release has two versions. The release notes name both.

- **Package version**: `version` in `package.json`. It follows Semantic Versioning. Its tag is `v` and the version, for example `v0.1.0`. `hydraloop --version` prints it.
- **Runbook version**: `runbook:` in `hydraloop.yaml`, today `0.1`. It is the version of the loop runbook a repo runs. The package ships the runbook in `runbook/` once E5 adds it (planned). Until then, name the runbook version in the notes only.

## When a release is ready

Each release in `planning/project.yaml` has a draft GitHub release, named for example `v0.1.0 - Core foundation`, and a label, for example `release:v0.1.0`. The release is ready when no open issue has its label. A loop run says so in its summary ([.hydraloop/LOOP.md](../.hydraloop/LOOP.md) section 15). To check by hand:

```sh
gh api -X GET search/issues -f q='repo:son-nguyen-301/HydraLoop is:issue is:open label:"release:v0.1.0"' --jq .total_count
```

It prints `0` when the release is ready.

## What you need

- git, npm, and Node 20.19 or newer.
- Push rights on the repo, and the right to push a tag.
- An npm account that may publish `hydraloop`, with two-factor auth on. `npm whoami` prints your npm user name when you are logged in. If it fails, run `npm login`.
- A package name you own on npm. Today the name in `package.json`, `hydraloop`, belongs to another package on npm, so step 7 cannot run yet. [HL-2031](https://github.com/son-nguyen-301/HydraLoop/issues/479) asks Son to pick a name. Steps 1 to 6 and 8 do not depend on it.

## Steps

### 1. Make a release branch

```sh
git fetch origin
git switch -c release-v0.1.0 origin/main
```

### 2. Bump the version

```sh
npm version 0.1.0 --no-git-tag-version
```

It changes `version` in `package.json` and `package-lock.json` and prints `v0.1.0`. Always pass `--no-git-tag-version`. Without it, npm makes its own commit and tag.

### 3. Update the changelog

In `CHANGELOG.md`:

1. Add a heading `## [0.1.0] - <date>` right under `## [Unreleased]`, with the date as `YYYY-MM-DD`. Move every line from under Unreleased to under it, with its `###` headings. Unreleased stays, empty.
2. Read the merged PRs since the last release. Add a line for each change a user would notice and that is not there yet.
3. At the end of the file, set the link lines. The first release links its tag; a later one compares with the release before it:

```text
[Unreleased]: https://github.com/son-nguyen-301/HydraLoop/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/son-nguyen-301/HydraLoop/releases/tag/v0.1.0
```

For a later release, for example `0.2.0`, the new line is `[0.2.0]: https://github.com/son-nguyen-301/HydraLoop/compare/v0.1.0...v0.2.0`.

### 4. Run the checks

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npm run pack:check
```

Each must pass. `npm run pack:check` must print `0.1.0` as its last line.

### 5. Merge the release PR

```sh
git add package.json package-lock.json CHANGELOG.md
git commit -m "Release 0.1.0"
git push -u origin release-v0.1.0
```

Open a PR titled `Release 0.1.0` from `release-v0.1.0` to `main`. Wait for CI to go green, then squash-merge it.

### 6. Tag the merge commit on main

```sh
git fetch origin
git switch --detach origin/main
git log -1 --format=%s
node -p "require('./package.json').version"
git tag -a v0.1.0 -m "v0.1.0"
git push origin v0.1.0
```

Before you tag, check that `git log` prints the release PR's title and `node -p` prints `0.1.0`. Push only the one tag, never `--tags`.

### 7. Publish to npm

From a clean checkout of the tag:

```sh
git switch --detach v0.1.0
git status --short
npm ci
npm publish
```

`git status --short` must print nothing. `npm publish` runs `prepack`, which cleans and builds `dist/` and `schema/` first. npm asks for your two-factor code. Then check:

```sh
npm view hydraloop version
```

It prints `0.1.0`.

### 8. Publish the GitHub release

1. On GitHub, open Releases and edit the draft `v0.1.0 - Core foundation`.
2. Choose the tag `v0.1.0`, which you pushed in step 6.
3. Replace the notes with the `## [0.1.0]` section of `CHANGELOG.md`. Add a line with both versions, for example `Package 0.1.0, runbook 0.1.`
4. Leave "Set as a pre-release" off. Press "Publish release" to publish the draft GitHub release.

## When a step fails

- Before the tag is pushed (steps 1 to 5): fix it and go on.
- After the tag is pushed: never move or delete a pushed tag. Fix it on `main` and release the next patch version, for example `0.1.1`.
- After `npm publish`: npm never takes the same version twice. A bad package gets a new patch version. Use `npm deprecate hydraloop@0.1.0 "<why>"` to warn users of the bad one.
