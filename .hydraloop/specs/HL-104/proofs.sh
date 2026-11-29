#!/usr/bin/env bash
# Acceptance proofs for HL-104. Checks items 1 to 5 of spec.md.
# Run from anywhere: bash .hydraloop/specs/HL-104/proofs.sh
# Prints one line per item: PASS, FAIL or SKIP. Saves each item's full output to
# evidence/<n>-<proof>.txt. Exits 0 only when every item that ran passed, the git
# tree is left as it was found, and no token is in the evidence.
#
# Items 1 and 2 read check runs from GitHub with gh api REST (never GraphQL). They
# take the commit SHAs from the env, and each is a SKIP when its SHA is not set:
#   GREEN_SHA  item 1: the PR head commit; both checks must be success.
#   PROBE_SHA  item 2: the commit with the lint error; both checks must be failure.
#   FIXED_SHA  item 2: the commit that takes it back out; both checks must be success.
# Each SHA must be in the local git: run git fetch origin first.
# Items 3 to 5 run locally. The only network use there is npm ci, and only when a
# node_modules folder is missing. BASE (default main) names the base branch.

set -u

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT" || exit 1

BASE="${BASE:-main}"
BASE_REF="origin/$BASE"
REPO="son-nguyen-301/HydraLoop"
SPEC=".hydraloop/specs/HL-104"
EVIDENCE="$SPEC/evidence"
WORKFLOW=".github/workflows/ci.yml"
mkdir -p "$EVIDENCE"

# gh needs a token for items 1 and 2. Keep it in a shell variable that is not
# exported, hand it to gh alone, and drop every token from the env.
GH_AUTH="${GH_TOKEN:-${GITHUB_TOKEN:-}}"
unset GITHUB_TOKEN GH_TOKEN PLANNING_TOKEN NPM_TOKEN NODE_AUTH_TOKEN
export npm_config_audit=false npm_config_fund=false npm_config_update_notifier=false
export GH_NO_UPDATE_NOTIFIER=1 GH_PROMPT_DISABLED=1
export NO_COLOR=1
unset FORCE_COLOR

FAILED=0

SCRATCH="$(mktemp -d "${TMPDIR:-/tmp}/hl104-proofs.XXXXXX")" || exit 1
OUT="$SCRATCH/out"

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

# run <file> <command...>: print the command and its output to the file, return its exit code.
run() {
  local file="$1"; shift
  echo "\$ $*" >>"$file"
  "$@" >>"$file" 2>&1
  local code=$?
  echo "[exit $code]" >>"$file"
  return $code
}

# ghapi <file> <out> <path>: GET one REST path into <out>. The token goes to gh only.
ghapi() {
  local file="$1" out="$2" api="$3"
  echo "\$ gh api $api" >>"$file"
  GH_TOKEN="$GH_AUTH" gh api -X GET "$api" >"$out" 2>"$SCRATCH/gh.err"
  local code=$?
  cat "$SCRATCH/gh.err" >>"$file"
  echo "[exit $code]" >>"$file"
  return $code
}

# start <n> <proof> <title>: begin the item's evidence file and set F to it.
start() {
  F="$EVIDENCE/$1-$2.txt"
  {
    echo "HL-104 item $1 ($2): $3"
    echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "commit: $(git rev-parse HEAD 2>/dev/null)"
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

# add <reason>: append to the item's reason list.
add() {
  reason="${reason:+$reason; }$1"
}

# bad_line <file>: the last BAD: line a node check printed, without the prefix.
bad_line() {
  grep '^BAD: ' "$1" | tail -1 | sed 's/^BAD: //'
}

# commit_of <sha>: print the full SHA if it names a commit in the local git.
commit_of() {
  [[ "$1" =~ ^[0-9a-f]{7,40}$ ]] || return 1
  git rev-parse --verify --quiet "$1^{commit}"
}

# The helper that reads the saved REST answers for items 1 and 2.
RUNS_CHECK="$SPEC/check-runs.mjs"

# checks_for <sha> <want> <label>: read the commit's check runs and add a reason on any
# fault. With want failure, also check that lint is the step that failed.
checks_for() {
  local sha="$1" want="$2" label="$3" ids id
  echo "== $label $sha: want $want" >>"$F"
  if [ -z "$GH_AUTH" ]; then
    add "$label: no GH_TOKEN or GITHUB_TOKEN for gh"
    return
  fi
  if ! ghapi "$F" "$SCRATCH/cr.json" "repos/$REPO/commits/$sha/check-runs?per_page=100"; then
    add "$label: gh api could not read the check runs"
    return
  fi
  if ! ghapi "$F" "$SCRATCH/wr.json" "repos/$REPO/actions/runs?head_sha=$sha&per_page=100"; then
    add "$label: gh api could not read the workflow runs"
    return
  fi
  if ! run "$F" node "$RUNS_CHECK" runs "$SCRATCH/cr.json" "$SCRATCH/wr.json" "$want"; then
    local r
    r="$(bad_line "$F")"
    add "$label: ${r:-the check run check could not run}"
  fi
  if [ "$want" = failure ]; then
    ids="$(sed -n "/^== $label /,\$p" "$F" | sed -n 's/^JOB \([0-9][0-9]*\)$/\1/p')"
    for id in $ids; do
      if ! ghapi "$F" "$SCRATCH/job.json" "repos/$REPO/actions/jobs/$id"; then
        add "$label: gh api could not read job $id"
        continue
      fi
      : >"$OUT"
      if ! run "$OUT" node "$RUNS_CHECK" lint "$SCRATCH/job.json"; then
        add "$label: $(bad_line "$OUT")"
      fi
      cat "$OUT" >>"$F"
    done
  fi
}

# Item 1: the PR head commit has both checks green.
start 1 run "on the PR head commit, check (node 20) and check (node 22) finish with success"
if [ -z "${GREEN_SHA:-}" ]; then
  skip 1 "GREEN_SHA not set"
else
  echo "GREEN_SHA=$GREEN_SHA" >>"$F"
  green="$(commit_of "$GREEN_SHA")"
  if [ -z "$green" ]; then
    add "GREEN_SHA $GREEN_SHA is not a commit in the local git (git fetch origin)"
  else
    # The green commit is HEAD, or HEAD adds only spec files on top of it.
    if [ "$green" != "$(git rev-parse HEAD)" ]; then
      if ! git merge-base --is-ancestor "$green" HEAD; then
        add "GREEN_SHA is not HEAD and not an ancestor of HEAD"
      else
        later="$(git diff --name-only "$green" HEAD | grep -v "^$SPEC/")"
        echo "files changed after GREEN_SHA, outside $SPEC/ (first 20):" >>"$F"
        echo "${later:-none}" | head -20 | sed 's/^/    /' >>"$F"
        [ -z "$later" ] || add "HEAD changes files after GREEN_SHA: $(echo "$later" | head -3 | tr '\n' ' ' | sed 's/ $//')"
      fi
    fi
    checks_for "$green" success GREEN_SHA
  fi
  result 1
fi

# Item 2: the lint-error commit fails both checks at lint; the fix makes both green.
start 2 run "a lint error makes both checks fail at the lint step; the next commit makes both pass"
if [ -z "${PROBE_SHA:-}" ] || [ -z "${FIXED_SHA:-}" ]; then
  miss=""
  [ -z "${PROBE_SHA:-}" ] && miss="PROBE_SHA"
  [ -z "${FIXED_SHA:-}" ] && miss="${miss:+$miss and }FIXED_SHA"
  skip 2 "$miss not set"
else
  echo "PROBE_SHA=$PROBE_SHA FIXED_SHA=$FIXED_SHA" >>"$F"
  probe="$(commit_of "$PROBE_SHA")"
  fixed="$(commit_of "$FIXED_SHA")"
  [ -n "$probe" ] || add "PROBE_SHA $PROBE_SHA is not a commit in the local git (git fetch origin)"
  [ -n "$fixed" ] || add "FIXED_SHA $FIXED_SHA is not a commit in the local git (git fetch origin)"
  if [ -n "$probe" ] && [ -n "$fixed" ]; then
    if [ "$probe" = "$fixed" ] || ! git merge-base --is-ancestor "$probe" "$fixed"; then
      add "FIXED_SHA does not come after PROBE_SHA"
    fi
    git merge-base --is-ancestor "$fixed" HEAD || add "FIXED_SHA is not HEAD or an ancestor of HEAD"
    # The probe ran the workflow as it is now, and the fix put back every file it touched.
    git diff --quiet "$probe" HEAD -- "$WORKFLOW" || add "$WORKFLOW at PROBE_SHA differs from HEAD"
    touched="$(git diff-tree --no-commit-id --name-only -r "$probe")"
    echo "files the probe commit changed:" >>"$F"
    echo "${touched:-none}" | sed 's/^/    /' >>"$F"
    if [ -z "$touched" ]; then
      add "the probe commit changes no file"
    else
      # shellcheck disable=SC2086
      git diff --quiet "$probe^" "$fixed" -- $touched || add "FIXED_SHA does not put back every file the probe changed"
    fi
    checks_for "$probe" failure PROBE_SHA
    checks_for "$fixed" success FIXED_SHA
  fi
  result 2
fi

# Item 3: the workflow file has the shape in scope, and the checker fails broken copies.
start 3 command "$WORKFLOW has the shape in scope; broken copies fail the same check"
CHECKER="$SPEC/check-ci.mjs"
MUTATOR="$SPEC/mutate-ci.mjs"
if [ ! -f "$WORKFLOW" ]; then
  echo "$WORKFLOW not found" >>"$F"
  add "$WORKFLOW not found"
elif [ ! -f node_modules/yaml/package.json ]; then
  echo "node_modules/yaml not found; run npm ci" >>"$F"
  add "the yaml package is not installed"
else
  echo "yaml: $(node -p 'require("./node_modules/yaml/package.json").version')" >>"$F"
  echo "-- the file:" >>"$F"
  sed 's/^/    /' "$WORKFLOW" >>"$F"
  echo "-- the check on $WORKFLOW:" >>"$F"
  if ! run "$F" node "$CHECKER" "$WORKFLOW"; then
    r="$(bad_line "$F")"
    add "${r:-the check could not run}"
  fi
  echo "-- broken copies:" >>"$F"
  BROKEN="$SCRATCH/broken"
  if ! run "$F" node "$MUTATOR" "$WORKFLOW" "$BROKEN"; then
    add "the broken copies could not be made"
  elif [ ! -f "$BROKEN/control.yml" ]; then
    add "no control copy was made"
  else
    : >"$OUT"
    if ! run "$OUT" node "$CHECKER" "$BROKEN/control.yml" >/dev/null; then
      add "the control copy (no change) fails the check: $(bad_line "$OUT")"
    fi
    echo "control: exit $(tail -1 "$OUT" | tr -dc 0-9)" >>"$F"
    n=0
    for copy in "$BROKEN"/*.yml; do
      name="$(basename "$copy" .yml)"
      [ "$name" = control ] && continue
      n=$((n + 1))
      if cmp -s "$copy" "$BROKEN/control.yml"; then
        echo "$name: the copy is the same as the control" >>"$F"
        add "the $name copy has no change"
        continue
      fi
      : >"$OUT"
      if run "$OUT" node "$CHECKER" "$copy"; then
        echo "$name: PASSED the check (should fail)" >>"$F"
        add "the $name copy passes the check"
      else
        echo "$name: fails: $(bad_line "$OUT")" >>"$F"
      fi
    done
    echo "broken copies tried: $n" >>"$F"
    [ "$n" -ge 2 ] || add "fewer than two broken copies"
  fi
fi
result 3

# Item 4: the other checks still pass locally.
start 4 command "npm run lint, typecheck, test and build, and the planning check, each exit 0"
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
result 4

# Item 5: the PR diff touches only the workflow file and this spec folder.
start 5 command "git diff --name-only $BASE_REF...HEAD lists only $WORKFLOW and files under $SPEC/"
if ! git rev-parse --verify --quiet "$BASE_REF" >/dev/null; then
  add "$BASE_REF not found (git fetch origin)"
elif ! run "$F" git diff --name-only "$BASE_REF...HEAD"; then
  add "git diff failed"
else
  others="$(git diff --name-only "$BASE_REF...HEAD" | grep -vxF "$WORKFLOW" | grep -v "^$SPEC/")"
  echo "paths outside $WORKFLOW and $SPEC/: ${others:-none}" >>"$F"
  [ -z "$others" ] || add "the diff touches $(echo "$others" | head -5 | tr '\n' ' ' | sed 's/ $//')"
fi
result 5

# The tree is as found, apart from the evidence folder.
TREE_AFTER="$(tree_state)"
if [ "$TREE_BEFORE" = "$TREE_AFTER" ]; then
  echo "tree: PASS (unchanged apart from evidence/)"
else
  echo "tree: FAIL - git status changed:"
  diff <(echo "$TREE_BEFORE") <(echo "$TREE_AFTER")
  FAILED=1
fi

# No token in the evidence. A file that holds one is removed.
leak=""
if [ -n "$GH_AUTH" ]; then
  leak="$(grep -rlF -- "$GH_AUTH" "$EVIDENCE" 2>/dev/null)"
fi
if [ -z "$leak" ]; then
  echo "token: PASS (not in evidence/)"
else
  echo "token: FAIL - removed $(echo "$leak" | tr '\n' ' ')"
  echo "$leak" | while IFS= read -r f; do rm -f "$f"; done
  FAILED=1
fi

exit "$FAILED"
