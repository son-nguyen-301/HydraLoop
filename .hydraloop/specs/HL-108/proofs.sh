#!/usr/bin/env bash
# Acceptance proofs for HL-108. Checks items 1 to 7 of spec.md.
# Run from anywhere: bash .hydraloop/specs/HL-108/proofs.sh
# Prints one line per item: PASS, FAIL or SKIP. Saves each item's full output to
# evidence/<n>-<proof>.txt. Exits 0 only when every item that ran passed, README.md and
# CONTRIBUTING.md have no changes left out of HEAD, and the git tree is as it was found.
#
# The proofs read README.md, CONTRIBUTING.md and package.json as committed at HEAD.
# Items 1 and 5 clone HEAD into a temp folder, run npm ci there (this needs the npm
# registry) and follow the docs there, never in the worktree. The script never calls
# GitHub or a model. tests.md gives the conventions the docs must follow.
#
# ONLY="2 3 4" runs those items and skips the rest. BASE (default main) names the base.

set -u

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT" || exit 1

BASE="${BASE:-main}"
BASE_REF="origin/$BASE"
SPEC=".hydraloop/specs/HL-108"
EVIDENCE="$SPEC/evidence"
CHECK="$ROOT/$SPEC/check-docs.mjs"
READER="$EVIDENCE/1-run-reader.txt"
mkdir -p "$EVIDENCE"

unset GITHUB_TOKEN GH_TOKEN PLANNING_TOKEN NPM_TOKEN NODE_AUTH_TOKEN FORCE_COLOR
export npm_config_audit=false npm_config_fund=false npm_config_update_notifier=false
export NO_COLOR=1

FAILED=0

SCRATCH="$(mktemp -d "${TMPDIR:-/tmp}/hl108-proofs.XXXXXX")" || exit 1
cleanup() {
  rm -rf "$SCRATCH"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# The tree as found, without the evidence folder. Checked again at the end.
tree_state() {
  git status --porcelain --untracked-files=all | grep -v " $EVIDENCE/" || true
}
TREE_BEFORE="$(tree_state)"
DOCS_DIRTY="$(git status --porcelain --untracked-files=all -- README.md CONTRIBUTING.md)"

# The committed files the items read, and a bare repo that holds HEAD as its main
# branch, so every clone checks out exactly HEAD.
HEAD_SHA="$(git rev-parse HEAD)"
git show HEAD:README.md >"$SCRATCH/README.md" 2>/dev/null || : >"$SCRATCH/README.md"
HAVE_CONTRIB=0
git show HEAD:CONTRIBUTING.md >"$SCRATCH/CONTRIBUTING.md" 2>/dev/null && HAVE_CONTRIB=1
git show HEAD:package.json >"$SCRATCH/package.json"
git show HEAD:planning/package.json >"$SCRATCH/planning-package.json"
git ls-tree -r --name-only HEAD >"$SCRATCH/tracked.txt"
HAVE_BASE=0
git show "$BASE_REF:README.md" >"$SCRATCH/README.main.md" 2>/dev/null && HAVE_BASE=1
SRC="$SCRATCH/src.git"
git init -q --bare "$SRC" && git -C "$SRC" symbolic-ref HEAD refs/heads/main &&
  git -C "$SRC" fetch -q "$ROOT" "$HEAD_SHA:refs/heads/main" || { echo "could not make the source repo"; exit 1; }

# run <file> <command...>: print the command and its output to the file, return its exit code.
run() {
  local file="$1"; shift
  echo "\$ $*" >>"$file"
  "$@" >>"$file" 2>&1
  local code=$?
  echo "[exit $code]" >>"$file"
  return $code
}

# start <n> <proof> <title>: begin the item's evidence file and set F to it.
start() {
  F="$EVIDENCE/$1-$2.txt"
  {
    echo "HL-108 item $1 ($2): $3"
    echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "commit: $HEAD_SHA"
    echo "node: $(node -v 2>/dev/null)  npm: $(npm -v 2>/dev/null)"
    echo
  } >"$F"
  reason=""
}

result() {
  local n="$1"
  if [ -z "$reason" ]; then
    echo "item $n: PASS"
    echo "RESULT: PASS" >>"$F"
  else
    echo "item $n: FAIL - $reason"
    echo "RESULT: FAIL - $reason" >>"$F"
    FAILED=1
  fi
}

skip() {
  echo "item $1: SKIP - $2"
  echo "RESULT: SKIP - $2" >>"$F"
}

add() {
  reason="${reason:+$reason; }$1"
}

# wanted <n>: whether ONLY (if set) names item n.
wanted() {
  [ -z "${ONLY:-}" ] || [[ " $ONLY " == *" $1 "* ]]
}

# helper <args...>: run check-docs.mjs into F; on a fault, add the first BAD line and a count.
helper() {
  local before
  before="$(wc -l <"$F")"
  if ! run "$F" node "$CHECK" "$@"; then
    local bads first n
    bads="$(tail -n +"$((before + 1))" "$F" | grep '^BAD: ' | sed 's/^BAD: //')"
    first="$(echo "$bads" | head -1)"
    n="$(echo "$bads" | grep -c .)"
    if [ -z "$first" ]; then
      add "the check could not run"
    elif [ "$n" -gt 1 ]; then
      add "$first (and $((n - 1)) more, see $F)"
    else
      add "$first"
    fi
  fi
}

# Item 1: README's Build and test and Quick start commands run as written in a fresh clone.
start 1 run "README's Build and test and Quick start commands run in order in a fresh clone; each exits 0; Quick start prints what README shows"
if ! wanted 1; then
  skip 1 "not in ONLY"
else
  echo "README.md from HEAD; the git clone line clones HEAD from $SRC" >>"$F"
  helper item1 "$SCRATCH/README.md" "$SRC" "$SCRATCH/i1"
  result 1
fi

# Item 1, the reader part: a fresh agent follows README alone. Its report is saved by
# hand; this only reads it.
if wanted 1; then
  if [ ! -f "$READER" ]; then
    # A skip is not a pass: item 1 is not proven until the reader has run.
    echo "item 1 (reader): SKIP - a fresh agent follows README alone; save its report to $READER. Item 1 is not proven without it, so the script exits 1"
    FAILED=1
  else
    rc="$(sed -n 's/^commit: \([0-9a-f]\{40\}\)$/\1/p' "$READER" | head -1)"
    rr=""
    if [ -z "$rc" ]; then
      rr="$READER has no \"commit: <40-char sha>\" line"
    elif ! git cat-file -e "$rc^{commit}" 2>/dev/null; then
      rr="the reader's commit $rc is not in the local git"
    elif ! git diff --quiet "$rc" HEAD -- README.md; then
      rr="README.md changed after the reader's commit $rc; run the reader again"
    elif ! grep -qx 'STEPS NOT FOLLOWED: none' "$READER"; then
      rr="the reader report has no \"STEPS NOT FOLLOWED: none\" line"
    fi
    if [ -z "$rr" ]; then
      echo "item 1 (reader): PASS"
    else
      echo "item 1 (reader): FAIL - $rr"
      FAILED=1
    fi
  fi
fi

# Item 2: README sections and links.
start 2 command "README has the parts, install, build and test, quick start and the loop, links the design doc, planning/ and CONTRIBUTING.md, and keeps every link of the README on $BASE_REF"
if ! wanted 2; then
  skip 2 "not in ONLY"
elif [ "$HAVE_BASE" = 0 ]; then
  add "README.md on $BASE_REF not found (git fetch origin)"
  result 2
else
  helper item2 "$SCRATCH/README.md" "$SCRATCH/README.main.md"
  result 2
fi

# Item 3: CONTRIBUTING sections and npm scripts.
start 3 command "CONTRIBUTING has set up, scripts, add a command, tests and PR rules, names every package.json script, and every npm run in both files is a real script"
if ! wanted 3; then
  skip 3 "not in ONLY"
elif [ "$HAVE_CONTRIB" = 0 ]; then
  add "CONTRIBUTING.md not found on the branch"
  result 3
else
  helper item3 "$SCRATCH/CONTRIBUTING.md" "$SCRATCH/README.md" "$SCRATCH/package.json" "$SCRATCH/planning-package.json"
  result 3
fi

# Item 4: every relative link and backticked repo path exists; no emoji.
start 4 command "every relative link and repo path in backticks in both files exists on the branch (or is made by Add a command); no emoji"
if ! wanted 4; then
  skip 4 "not in ONLY"
else
  contrib_arg=""
  [ "$HAVE_CONTRIB" = 1 ] && contrib_arg="$SCRATCH/CONTRIBUTING.md"
  helper item4 "$SCRATCH/tracked.txt" "$SCRATCH/README.md" "$contrib_arg"
  result 4
fi

# Item 5: follow Add a command in a fresh clone; the checks pass and the new command runs.
start 5 run "following CONTRIBUTING's Add a command in a fresh clone: lint, typecheck, test and build pass; the new command runs and --help lists it"
if ! wanted 5; then
  skip 5 "not in ONLY"
elif [ "$HAVE_CONTRIB" = 0 ]; then
  add "CONTRIBUTING.md not found on the branch"
  result 5
else
  helper item5 "$SCRATCH/CONTRIBUTING.md" "$SRC" "$SCRATCH/i5" "$SCRATCH/tracked.txt"
  result 5
fi

# Item 6: the other checks still pass in the worktree.
start 6 command "npm run lint, typecheck, test and build, and the planning check, each exit 0"
if ! wanted 6; then
  skip 6 "not in ONLY"
else
  if [ ! -d node_modules ]; then
    run "$F" npm ci || add "npm ci failed"
  else
    echo "node_modules/ found; npm ci not run" >>"$F"
  fi
  if [ ! -d planning/node_modules ]; then
    run "$F" sh -c 'cd planning && npm ci' || add "npm ci in planning failed"
  else
    echo "planning/node_modules/ found; npm ci not run in planning" >>"$F"
  fi
  run "$F" npm run lint || add "npm run lint exited non-zero"
  run "$F" npm run typecheck || add "npm run typecheck exited non-zero"
  run "$F" npm test || add "npm test exited non-zero"
  run "$F" npm run build || add "npm run build exited non-zero"
  run "$F" sh -c 'cd planning && npm run check' || add "the planning check exited non-zero"
  result 6
fi

# Item 7: the PR diff touches only the two docs and this spec folder.
start 7 command "git diff --name-only $BASE_REF...HEAD lists only README.md, CONTRIBUTING.md and files under $SPEC/"
if ! wanted 7; then
  skip 7 "not in ONLY"
else
  if ! git rev-parse --verify --quiet "$BASE_REF" >/dev/null; then
    add "$BASE_REF not found (git fetch origin)"
  elif ! run "$F" git diff --name-only "$BASE_REF...HEAD"; then
    add "git diff failed"
  else
    others="$(git diff --name-only "$BASE_REF...HEAD" | grep -vxF README.md | grep -vxF CONTRIBUTING.md | grep -v "^$SPEC/")"
    echo "paths outside README.md, CONTRIBUTING.md and $SPEC/: ${others:-none}" >>"$F"
    [ -z "$others" ] || add "the diff touches $(echo "$others" | head -5 | tr '\n' ' ' | sed 's/ $//')"
  fi
  result 7
fi

# The docs the proofs read are the committed ones.
if [ -z "$DOCS_DIRTY" ]; then
  echo "docs: PASS (README.md and CONTRIBUTING.md match HEAD)"
else
  echo "docs: FAIL - changes not in HEAD, so the proofs did not see them: $(echo "$DOCS_DIRTY" | tr '\n' ' ' | sed 's/ $//')"
  FAILED=1
fi

# The tree is as found, apart from the evidence folder.
TREE_AFTER="$(tree_state)"
if [ "$TREE_BEFORE" = "$TREE_AFTER" ]; then
  echo "tree: PASS (unchanged apart from evidence/)"
else
  echo "tree: FAIL - git status changed:"
  diff <(echo "$TREE_BEFORE") <(echo "$TREE_AFTER")
  FAILED=1
fi

exit "$FAILED"
