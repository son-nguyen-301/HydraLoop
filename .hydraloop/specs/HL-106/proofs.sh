#!/usr/bin/env bash
# Acceptance proofs for HL-106. Checks items 7 and 8 of spec.md.
# Run from anywhere: bash .hydraloop/specs/HL-106/proofs.sh
# Prints one line per item. Saves each item's full output to evidence/<n>-command.txt.
# Exits 0 only when every item passes and the git tree is left as it was found.
# Network: only npm ci (audit, fund and update checks are off). No token is read or printed.
# Items 7 and 8 delete and rebuild the git-ignored dist/; item 8 reinstalls node_modules/.

set -u

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT" || exit 1

EVIDENCE=".hydraloop/specs/HL-106/evidence"
mkdir -p "$EVIDENCE"

# No step needs a token. Drop them so none can leak into the evidence.
unset GITHUB_TOKEN GH_TOKEN PLANNING_TOKEN NPM_TOKEN NODE_AUTH_TOKEN
export npm_config_audit=false npm_config_fund=false npm_config_update_notifier=false
# Plain output, so the checks can read it.
export NO_COLOR=1
unset FORCE_COLOR

FAILED=0

# Scratch state. cleanup removes it all.
SCRATCH="$(mktemp -d "${TMPDIR:-/tmp}/hl106-proofs.XXXXXX")" || exit 1
COPY="$SCRATCH/copy"

cleanup() {
  # The copy holds a link to this worktree's node_modules. Remove the link first,
  # so rm -rf can never follow it into the worktree.
  if [ -L "$COPY/node_modules" ]; then
    rm -f "$COPY/node_modules"
  fi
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
    echo "HL-106 item $n ($proof): $title"
    echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "commit: $(git rev-parse HEAD 2>/dev/null)"
    echo "node: $(node -v 2>/dev/null)  npm: $(npm -v 2>/dev/null)"
    echo
  } >"$file"
}

OUT="$SCRATCH/out"
ERR="$SCRATCH/err"

# CHECK_ERR: stderr (argv[1]) is exactly one line, starts with argv[2], and has no
# stack trace. Prints "BAD: <why>" and exits 1 when it is not.
CHECK_ERR='
const fs = require("fs");
const text = fs.readFileSync(process.argv[1], "utf8");
const prefix = process.argv[2];
const fail = (m) => { console.log("BAD: " + m); process.exit(1); };
if (!text.endsWith("\n") || text.slice(0, -1).includes("\n")) {
  fail("stderr is not exactly one line (" + (text.split("\n").length - 1) + " new lines)");
}
if (!text.startsWith(prefix)) fail("stderr does not start with " + JSON.stringify(prefix));
if (/^\s+at\s/m.test(text) || /\.(js|ts):\d+/.test(text)) fail("stderr has a stack trace");
console.log("stderr ok: one line, starts with " + JSON.stringify(prefix) + ", no stack trace");
'

# check_fail <file> <label> <want-exit> <prefix> <command...>: the command exits with
# <want-exit>, prints nothing on stdout and one line on stderr that starts with <prefix>.
# Prints a reason on stdout when it does not.
check_fail() {
  local file="$1" label="$2" want="$3" prefix="$4"; shift 4
  split "$file" "$OUT" "$ERR" "$@"
  local code=$?
  local why=""
  if [ "$code" -ne "$want" ]; then
    why="exited $code, want $want"
  fi
  if [ -s "$OUT" ]; then
    why="${why:+$why, }stdout is not empty"
  fi
  local said
  said="$(node -e "$CHECK_ERR" "$ERR" "$prefix")"
  local scode=$?
  echo "$said" >>"$file"
  if [ $scode -ne 0 ]; then
    why="${why:+$why, }${said#BAD: }"
  fi
  if [ -n "$why" ]; then
    echo "$label $why"
  fi
}

# Item 7: the built bin. version exits 0, nosuch exits 23, a broken package.json exits 22.
F="$EVIDENCE/7-command.txt"
start 7 command "npm run build; node dist/cli/main.js version exits 0, nosuch exits 23, a package.json with no version exits 22"
reason=""
VERSION="$(node -p "require('./package.json').version" 2>/dev/null)"
echo "package.json version: $VERSION" >>"$F"
# The build needs tsc. Install only when it is missing; item 8 runs npm ci anyway.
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
  # version: exit 0, the version and a new line on stdout, nothing on stderr.
  printf '%s\n' "$VERSION" >"$SCRATCH/want-version"
  if ! split "$F" "$OUT" "$ERR" node dist/cli/main.js version; then
    reason="${reason:+$reason; }version exited non-zero"
  elif ! cmp -s "$SCRATCH/want-version" "$OUT"; then
    reason="${reason:+$reason; }version printed $(head -c 80 "$OUT" | tr '\n' '|'), want $VERSION and a new line"
  elif [ -s "$ERR" ]; then
    reason="${reason:+$reason; }version wrote to stderr"
  fi

  # nosuch: exit 23 (USAGE), one stderr line.
  bad="$(check_fail "$F" "nosuch" 23 "hydraloop: USAGE: " node dist/cli/main.js nosuch)"
  [ -n "$bad" ] && reason="${reason:+$reason; }$bad"
  # nosuch --json: exit 23, one JSON line on stderr.
  bad="$(check_fail "$F" "nosuch --json" 23 '{"ok":false,' node dist/cli/main.js nosuch --json)"
  [ -n "$bad" ] && reason="${reason:+$reason; }$bad"

  # A copy of dist/ next to a scratch package.json with no version field. The
  # worktree's package.json is never touched.
  mkdir -p "$COPY"
  cp -R dist "$COPY/dist"
  ln -s "$ROOT/node_modules" "$COPY/node_modules"
  node -e '
    const fs = require("fs");
    const p = JSON.parse(fs.readFileSync("package.json", "utf8"));
    delete p.version;
    fs.writeFileSync(process.argv[1], JSON.stringify(p, null, 2) + "\n");
  ' "$COPY/package.json"
  echo "\$ (scratch) copy of dist/ next to a package.json with no version field" >>"$F"
  run "$F" cat "$COPY/package.json"
  for args in version --version; do
    bad="$(check_fail "$F" "$args on the copy with no version" 22 "hydraloop: INTERNAL: " node "$COPY/dist/cli/main.js" "$args")"
    [ -n "$bad" ] && reason="${reason:+$reason; }$bad"
  done
  bad="$(check_fail "$F" "--json version on the copy with no version" 22 '{"ok":false,' node "$COPY/dist/cli/main.js" --json version)"
  [ -n "$bad" ] && reason="${reason:+$reason; }$bad"
  rm -f "$COPY/node_modules"
  rm -rf "$COPY"
fi
result 7 command "$reason"

# Item 8: the checks.
F="$EVIDENCE/8-command.txt"
start 8 command "npm ci, npm run lint (if added), npm run typecheck, npm test, npm run build; planning npm ci and npm run check"
reason=""
if ! run "$F" npm ci; then
  reason="npm ci failed"
else
  LINT="$(node -p "require('./package.json').scripts?.lint ?? ''" 2>/dev/null)"
  if [ -z "$LINT" ]; then
    echo "npm run lint: not added yet" >>"$F"
  elif ! run "$F" npm run lint; then
    reason="${reason:+$reason; }npm run lint failed"
  fi
  for step in "npm run typecheck" "npm test" "npm run build"; do
    # shellcheck disable=SC2086
    if ! run "$F" $step; then
      reason="${reason:+$reason; }$step failed"
    fi
  done
fi
echo "\$ cd planning" >>"$F"
if ! (cd planning && run "../$F" npm ci && run "../$F" npm run check); then
  reason="${reason:+$reason; }planning npm ci or npm run check failed"
fi
result 8 command "$reason"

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
