#!/usr/bin/env bash
# Acceptance proofs for HL-112. Checks items 1 to 8 of spec.md.
# Run from anywhere in the worktree: bash .hydraloop/specs/HL-112/proofs.sh
# Prints one line per item: PASS, FAIL or SKIP, then a bad-cases line, a docs line and a
# tree line. Saves each item's output to evidence/<n>-<proof>.txt and the bad cases to
# evidence/bad-command.txt. Exits 0 only when every item that ran passed, the bad cases
# (when they ran) passed, the two docs have no change left out of HEAD, and git status is
# as it was found.
#
# The checks read CHANGELOG.md, docs/releasing.md and package.json as committed at HEAD.
# Item 1 reads the saved reader report evidence/1-run-reader.txt (tests.md has the brief).
# Item 7 runs the checks in the worktree; only its `cd planning && npm ci` uses the npm
# registry. Nothing calls GitHub or a model.
#
# ONLY="2 3" runs those items and skips the rest. ONLY=bad runs only the bad cases.
# BASE (default main) names the base branch; item 8 diffs origin/$BASE...HEAD.

set -u

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT" || exit 1

BASE="${BASE:-main}"
BASE_REF="origin/$BASE"
SPEC=".hydraloop/specs/HL-112"
EVIDENCE="$SPEC/evidence"
CHECK="$ROOT/$SPEC/check-docs.mjs"
READER="$ROOT/$EVIDENCE/1-run-reader.txt"
mkdir -p "$EVIDENCE"

unset GITHUB_TOKEN GH_TOKEN NPM_TOKEN NODE_AUTH_TOKEN PLANNING_TOKEN FORCE_COLOR
export npm_config_audit=false npm_config_fund=false npm_config_update_notifier=false
export NO_COLOR=1 NODE_DISABLE_COMPILE_CACHE=1

FAILED=0

SCRATCH="$(mktemp -d "${TMPDIR:-/tmp}/hl112-proofs.XXXXXX")" || exit 1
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
DOCS_DIRTY="$(git status --porcelain --untracked-files=all -- CHANGELOG.md docs/releasing.md)"

# The committed files the checks read. A file missing at HEAD is passed as "".
HEAD_SHA="$(git rev-parse HEAD)"
CL=""
git show HEAD:CHANGELOG.md >"$SCRATCH/CHANGELOG.md" 2>/dev/null && CL="$SCRATCH/CHANGELOG.md"
REL=""
git show HEAD:docs/releasing.md >"$SCRATCH/releasing.md" 2>/dev/null && REL="$SCRATCH/releasing.md"
git show HEAD:package.json >"$SCRATCH/package.json"
git show HEAD:planning/package.json >"$SCRATCH/planning-package.json"
git ls-tree -r --name-only HEAD >"$SCRATCH/tracked.txt"
# The commit that last changed docs/releasing.md, as HEAD sees it ("" when it is not there).
DOC_SHA=""
[ -n "$REL" ] && DOC_SHA="$(git log -1 --format=%H HEAD -- docs/releasing.md)"

# run <file> <command...>: print the command and its output to the file, return its exit code.
run() {
  local file="$1"; shift
  echo "\$ $*" >>"$file"
  "$@" >>"$file" 2>&1
  local code=$?
  echo "[exit $code]" >>"$file"
  return $code
}

# start <n> <proof> <title>: begin the item's evidence file and set F to it. An item
# that ONLY leaves out keeps the evidence file it has.
start() {
  reason=""
  if ! wanted "$1"; then
    F=/dev/null
    return
  fi
  F="$EVIDENCE/$1-$2.txt"
  {
    echo "HL-112 item $1 ($2): $3"
    echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "commit: $HEAD_SHA"
    echo "node: $(node -v 2>/dev/null)  npm: $(npm -v 2>/dev/null)"
    echo
  } >"$F"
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

# wanted <n>: whether ONLY (if set) names n.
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

# Item 1: the reader report. The reader run itself is not scripted (tests.md).
start 1 run "a fresh agent followed docs/releasing.md for 0.1.0 in a temp clone; its report names the commit it read and ends with \"Steps I could not follow: none\""
if ! wanted 1; then
  skip 1 "not in ONLY"
else
  echo "report: $READER" >>"$F"
  echo "HEAD: $HEAD_SHA; last commit of docs/releasing.md at HEAD: ${DOC_SHA:-none}" >>"$F"
  rep=""
  [ -f "$READER" ] && rep="$READER"
  helper item1 "$rep" "$HEAD_SHA" "$DOC_SHA"
  result 1
fi

# Item 2: CHANGELOG.md is in the Keep a Changelog form.
start 2 command "CHANGELOG.md: # Changelog, the two links, only ## [Unreleased], only the six headings, ### Added with a list line, ends with the [Unreleased] link"
if ! wanted 2; then
  skip 2 "not in ONLY"
else
  helper item2 "$CL"
  result 2
fi

# Item 3: every task ID has a spec folder; every Added line names one.
start 3 command "every HL-<n> in CHANGELOG.md has .hydraloop/specs/HL-<n>/ at HEAD; every ### Added list line names a task ID"
if ! wanted 3; then
  skip 3 "not in ONLY"
else
  helper item3 "$CL" "$SCRATCH/tracked.txt"
  result 3
fi

# Item 4: the release steps, in order.
start 4 command "docs/releasing.md holds npm version --no-git-tag-version, CHANGELOG.md, npm run pack:check, git tag -a v, git push origin v, npm publish and the draft release step, in this order; every npm version line has --no-git-tag-version"
if ! wanted 4; then
  skip 4 "not in ONLY"
else
  helper item4 "$REL"
  result 4
fi

# Item 5: the never sentence and the two versions.
start 5 command "docs/releasing.md: one sentence says the loop never pushes tags, publishes a release or publishes to npm; it names runbook: in hydraloop.yaml and version in package.json"
if ! wanted 5; then
  skip 5 "not in ONLY"
else
  helper item5 "$REL"
  result 5
fi

# Item 6: paths, links and npm scripts exist; no emoji.
start 6 command "in both files every relative link and backticked repo path exists at HEAD (apart from <...> and runbook/), every npm run <x> is a real script, no emoji"
if ! wanted 6; then
  skip 6 "not in ONLY"
else
  helper item6 "$SCRATCH/tracked.txt" "$SCRATCH/package.json" "$SCRATCH/planning-package.json" "$CL" "$REL"
  result 6
fi

# Item 7: the checks pass in the worktree.
start 7 command "npm run lint, npm run typecheck, npm test, npm run build, and cd planning && npm ci && npm run check, each exit 0"
if ! wanted 7; then
  skip 7 "not in ONLY"
else
  if [ ! -d node_modules ]; then
    add "node_modules/ is missing; run npm ci in the worktree first"
  else
    run "$F" npm run lint || add "npm run lint exited non-zero"
    run "$F" npm run typecheck || add "npm run typecheck exited non-zero"
    run "$F" npm test || add "npm test exited non-zero"
    run "$F" npm run build || add "npm run build exited non-zero"
  fi
  run "$F" sh -c 'cd planning && npm ci && npm run check' || add "cd planning && npm ci && npm run check exited non-zero"
  result 7
fi

# Item 8: the diff touches only the two new docs, this spec folder and memory.
start 8 command "git diff --name-status $BASE_REF...HEAD: CHANGELOG.md and docs/releasing.md (both A), $SPEC/, .hydraloop/memory/ (not archive/)"
if ! wanted 8; then
  skip 8 "not in ONLY"
else
  if ! git rev-parse --verify --quiet "$BASE_REF" >/dev/null; then
    add "$BASE_REF not found (git fetch origin)"
  elif ! git diff --name-status "$BASE_REF...HEAD" >"$SCRATCH/diff.txt" 2>>"$F"; then
    add "git diff failed"
  else
    { echo "\$ git diff --name-status $BASE_REF...HEAD"; cat "$SCRATCH/diff.txt"; echo; } >>"$F"
    helper item8 "$SCRATCH/diff.txt"
  fi
  result 8
fi

# The bad cases: the checker fails each small bad copy and passes the good one.
if wanted bad || [ -z "${ONLY:-}" ]; then
  F="$EVIDENCE/bad-command.txt"
  {
    echo "HL-112 bad cases: check-docs.mjs passes a good copy of each doc and fails each bad copy with its fault"
    echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "commit: $HEAD_SHA"
    echo
  } >"$F"
  if run "$F" node "$CHECK" bad "$SCRATCH/tracked.txt" "$SCRATCH/package.json" "$SCRATCH/planning-package.json"; then
    echo "bad: PASS - $(grep -c '^bad case .* fails as it must' "$F") bad copies each fail with their fault; the good copies pass"
    echo "RESULT: PASS" >>"$F"
  else
    echo "bad: FAIL - $(grep '^BAD: ' "$F" | head -1 | sed 's/^BAD: //') (see $F)"
    echo "RESULT: FAIL" >>"$F"
    FAILED=1
  fi
fi

# The docs the checks read are the committed ones.
if [ -z "$DOCS_DIRTY" ]; then
  echo "docs: PASS (CHANGELOG.md and docs/releasing.md match HEAD)"
else
  echo "docs: FAIL - changes not in HEAD, so the checks did not see them: $(echo "$DOCS_DIRTY" | tr '\n' ' ' | sed 's/ $//')"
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
