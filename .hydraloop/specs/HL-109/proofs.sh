#!/usr/bin/env bash
# Acceptance proofs for HL-109. Checks items 2 to 6 of spec.md (all command proofs).
# Run from anywhere: bash .hydraloop/specs/HL-109/proofs.sh
# Prints one line per item: PASS, FAIL or SKIP, then a docs: line and a tree: line.
# Saves each item's full output to $EVIDENCE/<n>-command.txt (default: evidence/ here).
# Exits 0 only when every item that ran passed and both end lines pass.
#
# Items 2, 3 and 4 read docs/architecture.md and README.md as committed at HEAD.
# Item 5 runs the npm scripts in the worktree; it never runs npm ci. The script calls
# only node, npm, git and coreutils. It never calls GitHub, the npm registry or a model.
#
# ONLY="2 3" runs those items and skips the rest. BASE (default main) names the base.
# Overrides, to run a check on other input (tests.md, bad cases):
#   DOC=<file>          items 2 and 3 read this file instead of docs/architecture.md at HEAD
#   README_FILE=<file>  item 4 reads this README instead of README.md at HEAD
#   README_DIFF=<file>  item 4 reads this diff instead of git diff BASE...HEAD -- README.md
#   NAMES=<file>        item 6 reads this path list instead of git diff --name-only
#   EVIDENCE=<dir>      where the evidence files go (default evidence/ here, or the temp
#                       folder when an override above is set)

set -u

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
cd "$ROOT" || exit 1

BASE="${BASE:-main}"
BASE_REF="origin/$BASE"
DOC_PATH="docs/architecture.md"
CHECK="$HERE/check-doc.mjs"

unset GITHUB_TOKEN GH_TOKEN PLANNING_TOKEN NPM_TOKEN NODE_AUTH_TOKEN FORCE_COLOR
export npm_config_audit=false npm_config_fund=false npm_config_update_notifier=false npm_config_offline=true
export NO_COLOR=1

FAILED=0
SCRATCH="$(mktemp -d "${TMPDIR:-/tmp}/hl109-proofs.XXXXXX")" || exit 1
trap 'rm -rf "$SCRATCH"' EXIT
trap 'exit 130' INT TERM

# Evidence goes to evidence/ here. A run on override input writes it to the temp folder
# instead, so a bad case never leaves a file in the worktree.
# KEPT says whether the evidence outlives the run, for the "see" pointer in a reason.
KEPT=1
if [ -z "${EVIDENCE:-}" ]; then
  if [ -n "${DOC:-}${README_FILE:-}${README_DIFF:-}${NAMES:-}" ]; then
    EVIDENCE="$SCRATCH/evidence"
    KEPT=0
  else
    EVIDENCE="$HERE/evidence"
  fi
fi
mkdir -p "$EVIDENCE" || exit 1

# The tree as found, without the evidence folder. Checked again at the end.
EV_REL="${EVIDENCE#"$ROOT"/}"
tree_state() {
  git status --porcelain --untracked-files=all | grep -v " $EV_REL/" || true
}
TREE_BEFORE="$(tree_state)"
DOCS_DIRTY="$(git status --porcelain --untracked-files=all -- "$DOC_PATH" README.md)"
HEAD_SHA="$(git rev-parse HEAD)"
HAVE_BASE=1
git rev-parse --verify --quiet "$BASE_REF^{commit}" >/dev/null || HAVE_BASE=0

# The inputs, from HEAD unless an override names a file.
HAVE_DOC=1
if [ -n "${DOC:-}" ]; then
  cp "$DOC" "$SCRATCH/doc.md" || HAVE_DOC=0
else
  git show "HEAD:$DOC_PATH" >"$SCRATCH/doc.md" 2>/dev/null || HAVE_DOC=0
fi
git ls-tree -r --name-only HEAD >"$SCRATCH/tracked.txt"
if [ -n "${README_FILE:-}" ]; then
  cp "$README_FILE" "$SCRATCH/README.md"
else
  git show HEAD:README.md >"$SCRATCH/README.md" 2>/dev/null || : >"$SCRATCH/README.md"
fi

# run <file> <command...>: print the command and its output to the file, return its exit code.
run() {
  local file="$1"; shift
  echo "\$ $*" >>"$file"
  "$@" >>"$file" 2>&1
  local code=$?
  echo "[exit $code]" >>"$file"
  return $code
}

# start <n> <title>: begin the item's evidence file and set F to it.
start() {
  F="$EVIDENCE/$1-command.txt"
  {
    echo "HL-109 item $1 (command): $2"
    echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "commit: $HEAD_SHA"
    echo "node: $(node -v 2>/dev/null)  npm: $(npm -v 2>/dev/null)"
    [ -n "${DOC:-}${README_FILE:-}${README_DIFF:-}${NAMES:-}" ] &&
      echo "overrides: DOC=${DOC:-} README_FILE=${README_FILE:-} README_DIFF=${README_DIFF:-} NAMES=${NAMES:-}"
    echo
  } >"$F"
  reason=""
}

result() {
  if [ -z "$reason" ]; then
    echo "item $1: PASS"
    echo "RESULT: PASS" >>"$F"
  else
    echo "item $1: FAIL - $reason"
    echo "RESULT: FAIL - $reason" >>"$F"
    FAILED=1
  fi
}

skip() {
  echo "item $1: SKIP - not in ONLY"
}

add() {
  reason="${reason:+$reason; }$1"
}

wanted() {
  [ -z "${ONLY:-}" ] || [[ " $ONLY " == *" $1 "* ]]
}

# helper <args...>: run check-doc.mjs into F; on a fault, add the first BAD line and a count.
helper() {
  local before bads first n
  before="$(wc -l <"$F")"
  if ! run "$F" node "$CHECK" "$@"; then
    bads="$(tail -n +"$((before + 1))" "$F" | grep '^BAD: ' | sed 's/^BAD: //')"
    first="$(echo "$bads" | head -1)"
    n="$(echo "$bads" | grep -c .)"
    if [ -z "$first" ]; then
      add "the check could not run"
    elif [ "$n" -gt 1 ]; then
      if [ "$KEPT" = 1 ]; then
        add "$first (and $((n - 1)) more, see ${F#"$ROOT"/})"
      else
        add "$first (and $((n - 1)) more; evidence is not kept on override runs, set EVIDENCE to keep it)"
      fi
    else
      add "$first"
    fi
  fi
}

# Item 2: a section per part, the triggers, the kept things, no model, two front doors.
if wanted 2; then
  start 2 "the doc has a section per part, names the three triggers and the three kept things, says the core never calls a model and the CLI and MCP server are two front doors to the same core"
  if [ "$HAVE_DOC" = 0 ]; then add "$DOC_PATH not found at HEAD"; else helper item2 "$SCRATCH/doc.md"; fi
  result 2
else
  skip 2
fi

# Item 3: links and backticked paths exist at HEAD (or the line says planned); no emoji.
if wanted 3; then
  start 3 "every relative link and backticked repo path in the doc is in the tree at HEAD, or its line says planned; no emoji"
  if [ "$HAVE_DOC" = 0 ]; then add "$DOC_PATH not found at HEAD"; else helper item3 "$SCRATCH/doc.md" "$SCRATCH/tracked.txt"; fi
  result 3
else
  skip 3
fi

# Item 4: README links the doc; its diff adds one non-blank line, the link line, and at
# most one blank line, and removes none.
if wanted 4; then
  start 4 "README.md links $DOC_PATH; git diff $BASE_REF...HEAD -- README.md adds one non-blank line, the link line, and at most one blank line, and removes none"
  if [ -n "${README_DIFF:-}" ]; then
    cp "$README_DIFF" "$SCRATCH/readme.diff"
    helper item4 "$SCRATCH/README.md" "$SCRATCH/readme.diff"
  elif [ "$HAVE_BASE" = 0 ]; then
    add "$BASE_REF not found (git fetch origin $BASE)"
  elif ! git diff --no-color --no-ext-diff "$BASE_REF...HEAD" -- README.md >"$SCRATCH/readme.diff"; then
    add "git diff failed"
  else
    { echo "git diff $BASE_REF...HEAD -- README.md:"; cat "$SCRATCH/readme.diff"; echo; } >>"$F"
    helper item4 "$SCRATCH/README.md" "$SCRATCH/readme.diff"
  fi
  result 4
else
  skip 4
fi

# Item 5: the other checks still pass in the worktree. No npm ci: node_modules must be there.
if wanted 5; then
  start 5 "npm run lint, typecheck, test and build in the worktree, and npm run check in planning/, each exit 0"
  if [ ! -d node_modules ] || [ ! -d planning/node_modules ]; then
    add "node_modules/ or planning/node_modules/ is missing; run npm ci there first"
  else
    echo "node_modules/ and planning/node_modules/ found; npm ci not run" >>"$F"
    run "$F" npm run lint || add "npm run lint exited non-zero"
    run "$F" npm run typecheck || add "npm run typecheck exited non-zero"
    run "$F" npm test || add "npm test exited non-zero"
    run "$F" npm run build || add "npm run build exited non-zero"
    run "$F" sh -c 'cd planning && npm run check' || add "npm run check in planning exited non-zero"
  fi
  result 5
else
  skip 5
fi

# Item 6: the diff touches only the doc, README, this spec folder and memory (not archive).
if wanted 6; then
  start 6 "git diff --name-only --no-renames $BASE_REF...HEAD lists only $DOC_PATH, README.md, .hydraloop/specs/HL-109/ and .hydraloop/memory/ (not archive/)"
  if [ -n "${NAMES:-}" ]; then
    cp "$NAMES" "$SCRATCH/names.txt"
    helper item6 "$SCRATCH/names.txt"
  elif [ "$HAVE_BASE" = 0 ]; then
    add "$BASE_REF not found (git fetch origin $BASE)"
  elif ! git diff --name-only --no-renames "$BASE_REF...HEAD" >"$SCRATCH/names.txt"; then
    add "git diff failed"
  else
    helper item6 "$SCRATCH/names.txt"
  fi
  result 6
else
  skip 6
fi

# The docs the proofs read are the committed ones.
if [ -z "$DOCS_DIRTY" ]; then
  echo "docs: PASS ($DOC_PATH and README.md match HEAD)"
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
