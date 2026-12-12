#!/bin/sh
# npm run pack:check. Packs the package into a temp folder, checks the file
# list, installs the tarball in an empty project there and runs its bin.
# Prints the version on success. It never uploads the package, and it writes
# nothing in the repo apart from the dist/ and schema/ that prepack rebuilds.
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# npm pack runs prepack, which cleans and builds dist/ and schema/, even when
# the npm config sets ignore-scripts. Its output goes to stderr, so a build
# error shows and stdout holds only the version.
cd "$root"
npm pack --ignore-scripts=false --loglevel=warn --pack-destination "$tmp" >&2
tarball=$(find "$tmp" -maxdepth 1 -name '*.tgz')

# Every path must be under dist/, runbook/ or schema/, or be one of the three
# top-level files. The list goes to a file first, so a tar error stops the run.
tar -tzf "$tarball" >"$tmp/list"
bad=$(sed 's#^package/##' "$tmp/list" |
  grep -v -E '^(dist/|runbook/|schema/|package\.json$|README\.md$|LICENSE$)' || true)
if [ -n "$bad" ]; then
  echo 'pack:check: files outside the allowed list:' >&2
  echo "$bad" >&2
  exit 1
fi

mkdir "$tmp/app"
cd "$tmp/app"
echo '{}' >package.json
# Warnings and errors go to stderr, so a failed install says why.
npm install --prefer-offline --no-audit --no-fund --loglevel=warn "$tarball" >&2

version=$("$tmp/app/node_modules/.bin/hydraloop" --version)
expected=$(node -p 'require(process.argv[1]).version' "$root/package.json")
if [ "$version" != "$expected" ]; then
  echo "pack:check: hydraloop --version printed '$version', package.json says '$expected'" >&2
  exit 1
fi
echo "$version"
