#!/usr/bin/env bash
# Acceptance proofs for HL-105. Checks items 8 to 11 of spec.md.
# Run from anywhere: bash .hydraloop/specs/HL-105/proofs.sh
# Prints one line per item. Saves each item's full output to evidence/<n>-<proof>.txt.
# Exits 0 only when every item passes and the git tree is left as it was found.
# Network: only npm ci (audit, fund and update checks are off). Item 10 links the
# local folder into a temp prefix with --offline. No token is read or printed.
# Items 8 and 11 delete and rebuild the git-ignored dist/ and node_modules/.

set -u

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT" || exit 1

EVIDENCE=".hydraloop/specs/HL-105/evidence"
mkdir -p "$EVIDENCE"

# No step needs a token. Drop them so none can leak into the evidence.
unset GITHUB_TOKEN GH_TOKEN PLANNING_TOKEN NPM_TOKEN NODE_AUTH_TOKEN
export npm_config_audit=false npm_config_fund=false npm_config_update_notifier=false
# Plain output, so the checks can read it.
export NO_COLOR=1
unset FORCE_COLOR

FAILED=0

# Scratch state. cleanup removes it all, item 10's temp prefix included.
SCRATCH="$(mktemp -d "${TMPDIR:-/tmp}/hl105-proofs.XXXXXX")" || exit 1
PREFIX=""

remove_prefix() {
  if [ -n "$PREFIX" ] && [ -d "$PREFIX" ]; then
    # The package in the prefix is a link to this worktree. Remove the link first,
    # so nothing can follow it into the worktree.
    if [ -L "$PREFIX/lib/node_modules/hydraloop" ]; then
      rm -f "$PREFIX/lib/node_modules/hydraloop"
    fi
    rm -rf "$PREFIX"
  fi
  PREFIX=""
}

cleanup() {
  remove_prefix
  rm -rf "$SCRATCH"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# The tree as found, without the evidence folder. Checked again at the end.
tree_state() {
  git status --porcelain --untracked-files=all | grep -vF " $EVIDENCE/" || true
}
TREE_BEFORE="$(tree_state)"

# run <file> <command...>: print the command and its output to the file, return its exit code.
run() {
  local file="$1"; shift
  echo "\$ $*" >>"$file"
  "$@" >>"$file" 2>&1
  local code=$?
  echo "[exit $code]" >>"$file"
  return $code
}

# split <file> <out> <err> <command...>: keep stdout in <out> and stderr in <err>,
# show both in the file, return the exit code.
split() {
  local file="$1" out="$2" err="$3"; shift 3
  echo "\$ $*" >>"$file"
  "$@" >"$out" 2>"$err"
  local code=$?
  echo "[stdout]" >>"$file"
  cat "$out" >>"$file"
  echo "[stderr]" >>"$file"
  cat "$err" >>"$file"
  echo "[exit $code]" >>"$file"
  return $code
}

result() {
  local n="$1" proof="$2" reason="$3"
  if [ -z "$reason" ]; then
    echo "item $n: PASS"
    echo "RESULT: PASS" >>"$EVIDENCE/$n-$proof.txt"
  else
    echo "item $n: FAIL - $reason"
    echo "RESULT: FAIL - $reason" >>"$EVIDENCE/$n-$proof.txt"
    FAILED=1
  fi
}

start() {
  local n="$1" proof="$2" title="$3"
  local file="$EVIDENCE/$n-$proof.txt"
  {
    echo "HL-105 item $n ($proof): $title"
    echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "commit: $(git rev-parse HEAD 2>/dev/null)"
    echo "node: $(node -v 2>/dev/null)  npm: $(npm -v 2>/dev/null)"
    echo
  } >"$file"
}

# The version field of package.json, plus a new line, as the bin must print it.
WANT="$SCRATCH/want-version"
VERSION="$(node -p "require('./package.json').version" 2>/dev/null)"
printf '%s\n' "$VERSION" >"$WANT"
OUT="$SCRATCH/out"
ERR="$SCRATCH/err"

# check_version <file> <label> <command...>: the command exits 0 and its stdout is
# exactly the version and a new line. Prints a reason on stdout when it is not.
check_version() {
  local file="$1" label="$2"; shift 2
  if ! split "$file" "$OUT" "$ERR" "$@"; then
    echo "$label exited non-zero"
  elif ! cmp -s "$WANT" "$OUT"; then
    echo "$label printed $(head -c 80 "$OUT" | tr '\n' '|'), want $VERSION and a new line"
  fi
}

# check_json <file> <label> <command...>: the command exits 0 and prints exactly one
# line that parses as JSON with ok true and data.version equal to the version.
CHECK_JSON='
const fs = require("fs");
const text = fs.readFileSync(process.argv[1], "utf8");
const want = process.argv[2];
const fail = (m) => { console.log("BAD: " + m); process.exit(1); };
if (!text.endsWith("\n") || text.slice(0, -1).includes("\n")) fail("stdout is not exactly one line");
let v;
try { v = JSON.parse(text); } catch { fail("stdout is not JSON"); }
if (!v || v.ok !== true) fail("ok is " + JSON.stringify(v && v.ok) + ", want true");
const got = v.data && v.data.version;
if (got !== want) fail("data.version is " + JSON.stringify(got) + ", want " + JSON.stringify(want));
console.log("JSON line ok: ok true, data.version " + JSON.stringify(got));
'
check_json() {
  local file="$1" label="$2"; shift 2
  if ! split "$file" "$OUT" "$ERR" "$@"; then
    echo "$label exited non-zero"
    return
  fi
  local said
  said="$(node -e "$CHECK_JSON" "$OUT" "$VERSION")"
  local code=$?
  echo "$said" >>"$file"
  if [ $code -ne 0 ]; then
    echo "$label: ${said#BAD: }"
  fi
}

# Item 8: after npm run build, node dist/cli/main.js --version and -V print the version.
F="$EVIDENCE/8-command.txt"
start 8 command "npm run build; node dist/cli/main.js --version and -V print exactly the version"
reason=""
echo "package.json version: $VERSION" >>"$F"
if [ -z "$VERSION" ]; then
  reason="package.json has no version"
else
  # The build needs tsc. Install only when it is missing; item 11 runs npm ci anyway.
  if [ ! -e node_modules/.bin/tsc ]; then
    run "$F" npm ci
  fi
  run "$F" rm -rf dist
  if ! run "$F" npm run build; then
    reason="npm run build failed"
  elif [ ! -f dist/cli/main.js ]; then
    echo "dist/cli/main.js not found" >>"$F"
    reason="dist/cli/main.js not written"
  else
    for flag in --version -V; do
      bad="$(check_version "$F" "node dist/cli/main.js $flag" node dist/cli/main.js "$flag")"
      [ -n "$bad" ] && reason="${reason:+$reason; }$bad"
    done
    # The version must come from package.json at run time, not a fixed string.
    # Run a copy of dist/ next to a scratch package.json with another version.
    # The worktree is not touched.
    COPY="$SCRATCH/copy"
    mkdir -p "$COPY"
    cp -R dist "$COPY/dist"
    ln -s "$ROOT/node_modules" "$COPY/node_modules"
    node -e '
      const fs = require("fs");
      const p = JSON.parse(fs.readFileSync("package.json", "utf8"));
      p.version = "7.7.7-hl105-probe";
      fs.writeFileSync(process.argv[1], JSON.stringify(p, null, 2) + "\n");
    ' "$COPY/package.json"
    echo "\$ (scratch) copy of dist/ next to a package.json with version 7.7.7-hl105-probe" >>"$F"
    printf '7.7.7-hl105-probe\n' >"$SCRATCH/want-probe"
    for args in --version version; do
      if ! split "$F" "$OUT" "$ERR" node "$COPY/dist/cli/main.js" $args; then
        reason="${reason:+$reason; }$args on the copy with another package.json version exited non-zero"
      elif ! cmp -s "$SCRATCH/want-probe" "$OUT"; then
        reason="${reason:+$reason; }$args does not follow package.json (the copy with version 7.7.7-hl105-probe printed $(head -c 80 "$OUT" | tr '\n' '|'))"
      fi
    done
    rm -f "$COPY/node_modules"
    rm -rf "$COPY"
  fi
fi
result 8 command "$reason"

# Item 9: the bin field, the commander pin, the lock and the shebang.
F="$EVIDENCE/9-command.txt"
start 9 command "package.json bin and commander pin; lock resolves commander 14.0.x; main.js shebang"
reason=""
# field <label> <want-regex> <command...>: the command's stdout must match the regex.
field() {
  local label="$1" want="$2"; shift 2
  if ! split "$F" "$OUT" "$ERR" "$@"; then
    echo "$label could not be read"
    return
  fi
  local got
  got="$(cat "$OUT")"
  if ! printf '%s' "$got" | grep -Eqx "$want"; then
    echo "$label is \"$got\", want $want"
  fi
}
bad="$(field "bin.hydraloop" 'dist/cli/main\.js' node -p "require('./package.json').bin?.hydraloop")"
[ -n "$bad" ] && reason="${reason:+$reason; }$bad"
bad="$(field "dependencies.commander" '~14\.0\.3' node -p "require('./package.json').dependencies?.commander")"
[ -n "$bad" ] && reason="${reason:+$reason; }$bad"
bad="$(field "lock commander version" '14\.0\.[0-9]+' node -p "require('./package-lock.json').packages['node_modules/commander']?.version")"
[ -n "$bad" ] && reason="${reason:+$reason; }$bad"
if [ ! -f dist/cli/main.js ]; then
  echo "dist/cli/main.js not found" >>"$F"
  reason="${reason:+$reason; }dist/cli/main.js not found (item 8 builds it)"
else
  bad="$(field "head -1 dist/cli/main.js" '#!/usr/bin/env node' head -1 dist/cli/main.js)"
  [ -n "$bad" ] && reason="${reason:+$reason; }$bad"
fi
result 9 command "$reason"

# Item 10: the bin works through a real npm bin link in a temp prefix.
F="$EVIDENCE/10-run.txt"
start 10 run "npm install -g --prefix <temp> . then hydraloop --version, --help and version --json"
reason=""
# The real global folder must not change. Note whether it has hydraloop before and after.
REAL_GLOBAL="$(npm prefix -g 2>/dev/null)/lib/node_modules/hydraloop"
real_before="absent"
[ -e "$REAL_GLOBAL" ] || [ -L "$REAL_GLOBAL" ] && real_before="present"
echo "real global hydraloop ($REAL_GLOBAL): $real_before" >>"$F"
if [ ! -f dist/cli/main.js ]; then
  echo "dist/cli/main.js not found" >>"$F"
  reason="dist/cli/main.js not found (item 8 builds it)"
else
  PREFIX="$(mktemp -d "${TMPDIR:-/tmp}/hl105-prefix.XXXXXX")" || exit 1
  echo "temp prefix: $PREFIX" >>"$F"
  # --install-links=false: link the folder, never pack it or fetch its dependencies.
  if ! run "$F" npm install -g --prefix "$PREFIX" --offline --install-links=false .; then
    reason="npm install -g --prefix failed"
  elif [ ! -x "$PREFIX/bin/hydraloop" ]; then
    run "$F" ls -la "$PREFIX/bin"
    reason="npm did not link bin/hydraloop"
  else
    run "$F" ls -la "$PREFIX/bin"
    BIN="$PREFIX/bin/hydraloop"
    bad="$(check_version "$F" "hydraloop --version" "$BIN" --version)"
    [ -n "$bad" ] && reason="${reason:+$reason; }$bad"
    if ! split "$F" "$OUT" "$ERR" "$BIN" --help; then
      reason="${reason:+$reason; }hydraloop --help exited non-zero"
    elif ! grep -Eq '^[[:space:]]+version\b' "$OUT"; then
      reason="${reason:+$reason; }hydraloop --help does not list version"
    fi
    bad="$(check_json "$F" "hydraloop version --json" "$BIN" version --json)"
    [ -n "$bad" ] && reason="${reason:+$reason; }$bad"
  fi
fi
real_after="absent"
[ -e "$REAL_GLOBAL" ] || [ -L "$REAL_GLOBAL" ] && real_after="present"
echo "real global hydraloop after: $real_after" >>"$F"
if [ "$real_before" != "$real_after" ]; then
  reason="${reason:+$reason; }the real global folder changed"
fi
remove_prefix
result 10 run "$reason"

# Item 11: the checks.
F="$EVIDENCE/11-command.txt"
start 11 command "npm ci, npm run typecheck, npm test, npm run build; planning npm ci and npm run check"
reason=""
for step in "npm ci" "npm run typecheck" "npm test" "npm run build"; do
  # shellcheck disable=SC2086
  if ! run "$F" $step; then
    reason="${reason:+$reason; }$step failed"
    [ "$step" = "npm ci" ] && break
  fi
done
echo "\$ cd planning" >>"$F"
if ! (cd planning && run "../$F" npm ci && run "../$F" npm run check); then
  reason="${reason:+$reason; }planning npm ci or npm run check failed"
fi
result 11 command "$reason"

# The tree must be as found, apart from evidence/ and ignored folders.
cleanup
TREE_AFTER="$(tree_state)"
if [ "$TREE_BEFORE" != "$TREE_AFTER" ]; then
  echo "tree: FAIL - git status changed during the run"
  diff <(echo "$TREE_BEFORE") <(echo "$TREE_AFTER")
  FAILED=1
else
  echo "tree: PASS (unchanged apart from evidence/)"
fi

exit $FAILED
