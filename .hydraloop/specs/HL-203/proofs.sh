#!/usr/bin/env bash
# Proofs for HL-203. Run from the worktree root after npm ci.
# Writes one evidence file per item in .hydraloop/specs/HL-203/evidence/.
set -u
ROOT=$(pwd)
EV="$ROOT/.hydraloop/specs/HL-203/evidence"
mkdir -p "$EV"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
fail=0
pass() { echo "PASS: $1"; }
bad() { echo "FAIL: $1"; fail=1; }

npm run build >/dev/null 2>&1 || { echo "build failed"; exit 1; }
BIN="node $ROOT/dist/cli/main.js"
mkdir -p "$TMP/good" "$TMP/bad" "$TMP/home" "$TMP/user"
cp test/fixtures/config/homereel.yaml "$TMP/good/hydraloop.yaml"
cp test/fixtures/config/broken.yaml "$TMP/bad/hydraloop.yaml"

# run <dir> <env...> -- <args...>: sets OUT, ERR, CODE
run() {
  local dir=$1; shift
  local envs=()
  while [ "$1" != "--" ]; do envs+=("$1"); shift; done; shift
  OUT=$(cd "$dir" && env -i PATH="$PATH" HOME="$TMP/user" "${envs[@]}" $BIN "$@" 2>"$TMP/err"); CODE=$?
  ERR=$(cat "$TMP/err")
}

{
  echo "# Item 1: config check prints ok for the Homereel file"
  run "$TMP/good" HYDRALOOP_LOCAL=true HYDRALOOP_HOME="$TMP/home" -- config check
  echo "## local run: exit $CODE"; echo "stdout:"; echo "$OUT"; echo "stderr: [$ERR]"
  [ "$OUT" = "ok" ] && [ -z "$ERR" ] && [ $CODE -eq 0 ] && pass "local run prints exactly ok" || bad "local run"
  run "$TMP/good" CLAUDE_CODE_REMOTE=true -- config check
  echo "## cloud run: exit $CODE"; echo "stdout:"; echo "$OUT"; echo "stderr: [$ERR]"
  first=$(printf '%s\n' "$OUT" | sed -n 1p); second=$(printf '%s\n' "$OUT" | sed -n 2p)
  [ "$first" = "ok" ] && [[ "$second" == "note: cloud run (CLAUDE_CODE_REMOTE=true): "* ]] && [ -z "$ERR" ] && [ $CODE -eq 0 ] && pass "cloud run prints ok then the note" || bad "cloud run"
} > "$EV/1-command.txt" 2>&1

{
  echo "# Item 2: config check with broken.yaml exits with CONFIG_INVALID (20)"
  run "$TMP/bad" HYDRALOOP_LOCAL=true HYDRALOOP_HOME="$TMP/home" -- config check
  echo "exit $CODE"; echo "stdout: [$OUT]"; echo "stderr:"; echo "$ERR"
  lines=$(printf '%s\n' "$ERR" | wc -l)
  [ -z "$OUT" ] && [ $CODE -eq 20 ] && [ "$lines" -eq 1 ] && [[ "$ERR" == "hydraloop: CONFIG_INVALID: hydraloop.yaml: "* ]] && pass "exit 20, one CONFIG_INVALID line, empty stdout" || bad "broken.yaml"
} > "$EV/2-command.txt" 2>&1

{
  echo "# Item 8: the bin as users get it"
  PREFIX="$TMP/prefix"
  npm install -g --prefix "$PREFIX" --offline --install-links=false . >/dev/null 2>&1 && echo "installed to a temp prefix"
  HL="$PREFIX/bin/hydraloop"
  OUT=$(cd "$TMP/good" && env -i PATH="$PATH" HOME="$TMP/user" HYDRALOOP_LOCAL=true HYDRALOOP_HOME="$TMP/home" "$HL" config show 2>"$TMP/err"); CODE=$?
  echo "## config show: exit $CODE, stderr [$(cat "$TMP/err")]"; printf '%s\n' "$OUT" | head -5; echo "..."
  REPO=$(printf '%s\n' "$OUT" | node --input-type=module -e "import {parse} from '$ROOT/node_modules/yaml/dist/index.js'; let t='';process.stdin.on('data',d=>t+=d).on('end',()=>console.log(parse(t).repo))")
  echo "parsed repo: $REPO"
  [ $CODE -eq 0 ] && [ "$REPO" = "son-nguyen-301/homereel" ] && pass "config show prints YAML that parses" || bad "config show"
  OUT=$(cd "$TMP/good" && env -i PATH="$PATH" HOME="$TMP/user" HYDRALOOP_LOCAL=true HYDRALOOP_HOME="$TMP/home" "$HL" config check --json 2>"$TMP/err"); CODE=$?
  echo "## config check --json: exit $CODE"
  OK=$(printf '%s\n' "$OUT" | node -e "let t='';process.stdin.on('data',d=>t+=d).on('end',()=>{const l=t.trimEnd().split('\n');const j=JSON.parse(l[0]);console.log(l.length+' '+j.ok+' '+j.text+' '+typeof j.data.config)})")
  echo "lines ok text config: $OK"
  [ $CODE -eq 0 ] && [ "$OK" = "1 true ok object" ] && pass "config check --json prints one JSON line with ok true" || bad "config check --json"
} > "$EV/8-run.txt" 2>&1

{
  echo "# Item 9: the checks"
  for c in "npm run lint" "npm run typecheck" "npm test" "npm run build"; do
    out=$($c 2>&1); rc=$?
    echo "## $c: exit $rc"; printf '%s\n' "$out" | grep -E "Tests |Test Files|error|problem" | head -5
    [ $rc -eq 0 ] && pass "$c" || bad "$c"
  done
  out=$(cd planning && npm ci 2>&1 && npm run check 2>&1); rc=$?
  echo "## cd planning && npm ci && npm run check: exit $rc"; printf '%s\n' "$out" | tail -3
  [ $rc -eq 0 ] && pass "planning check" || bad "planning check"
} > "$EV/9-command.txt" 2>&1

{
  echo "# Item 10: diff scope and approved test files"
  git fetch -q origin main
  files=$(git diff --name-only origin/main...HEAD)
  printf '%s\n' "$files"
  out=$(printf '%s\n' "$files" | grep -vE '^(src/cli/|test/cli/|docs/architecture\.md$|\.hydraloop/specs/HL-203/)' | grep -vE '^\.hydraloop/memory/' )
  arch=$(printf '%s\n' "$files" | grep -E '^\.hydraloop/memory/archive/')
  [ -z "$out" ] && [ -z "$arch" ] && pass "diff touches only the allowed paths" || bad "diff scope: $out $arch"
  for row in "test/cli/config-check.test.ts ca18b5f41d7a8034abff9d3c2035f57735bde28a" "test/cli/config-show.test.ts a0d94d97ac796aba6edcdb2de43b91f6b3a82fe5" "test/cli/groups.test.ts 39a76a072453044aa66f0d64681afacd0fe0bc10"; do
    set -- $row; h=$(git hash-object "$1")
    [ "$h" = "$2" ] && pass "$1 unchanged ($h)" || bad "$1 changed: $h"
  done
} > "$EV/10-command.txt" 2>&1

grep -h -E "^(PASS|FAIL)" "$EV"/1-command.txt "$EV"/2-command.txt "$EV"/8-run.txt "$EV"/9-command.txt "$EV"/10-command.txt
exit $fail
