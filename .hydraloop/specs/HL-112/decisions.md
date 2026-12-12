# Draft decisions: HL-112

Numbered at Land.

| Decision | Why | Replaces |
| --- | --- | --- |
| Son cuts each release by hand, as `docs/releasing.md` says: a PR that bumps the version with `npm version <version> --no-git-tag-version` and moves the Unreleased lines of `CHANGELOG.md` to the new version; after the merge, an annotated tag `v<version>` on the merge commit on `main`; `npm publish` from that tag; then he publishes the draft GitHub release for the version. `CHANGELOG.md` follows Keep a Changelog 1.1.0. Son writes each release's section at release time; a task PR does not have to edit it. | Story 1.4: publishing is a manual step by the owner, and the release steps are written down. Hard rule 5 and D-046 `tags-releases` keep tags, releases and npm away from the loop. `--no-git-tag-version` stops npm from making its own commit and tag. The planning sync already made one draft release per version. From HL-112. | — |
