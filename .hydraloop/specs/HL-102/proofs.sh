#!/usr/bin/env bash
# Acceptance proofs for HL-102. Checks items 1 to 7 of spec.md.
# Run from anywhere: bash .hydraloop/specs/HL-102/proofs.sh
# Prints one line per item. Saves each item's full output to evidence/<n>-command.txt.
# Exits 0 only when every item passes and the git tree is left as it was found.
# Network: only npm ci (audit, fund and update checks are off). npx runs only when
# vitest is installed, with --no and --offline. No token is read or printed.
# Items 4 and 5 change files for a moment. A trap puts them back on any exit.

set -u

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT" || exit 1

EVIDENCE=".hydraloop/specs/HL-102/evidence"
mkdir -p "$EVIDENCE"

# No step needs a token. Drop them so none can leak into the evidence.
unset GITHUB_TOKEN GH_TOKEN PLANNING_TOKEN NPM_TOKEN NODE_AUTH_TOKEN
export npm_config_audit=false npm_config_fund=false npm_config_update_notifier=false
# Plain output, so the checks can read it.
export NO_COLOR=1
unset FORCE_COLOR

FAILED=0

# Scratch state for items 4 and 5. cleanup puts it all back.
SCRATCH="$(mktemp -d "${TMPDIR:-/tmp}/hl102-proofs.XXXXXX")" || exit 1
CORE="src/core/index.ts"
CORE_BACKUP="$SCRATCH/core-index.ts"
CORE_BROKEN=0
PROBE="test/typecheck-probe.test.ts"
PROBE_MADE=0
TEST_DIR_MADE=0

restore_core() {
  if [ "$CORE_BROKEN" = 1 ]; then
    cp -p "$CORE_BACKUP" "$CORE" && CORE_BROKEN=0
  fi
}

remove_probe() {
  if [ "$PROBE_MADE" = 1 ]; then
    rm -f "$PROBE" && PROBE_MADE=0
  fi
  if [ "$TEST_DIR_MADE" = 1 ]; then
    rmdir test 2>/dev/null
    TEST_DIR_MADE=0
  fi
}

cleanup() {
  restore_core
  remove_probe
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

# capture <file> <out> <command...>: like run, and also keep the output (no colour codes) in <out>.
capture() {
  local file="$1" out="$2"; shift 2
  echo "\$ $*" >>"$file"
  "$@" >"$out" 2>&1
  local code=$?
  sed 's/\x1b\[[0-9;]*m//g' "$out" >"$out.plain"
  mv "$out.plain" "$out"
  cat "$out" >>"$file"
  echo "[exit $code]" >>"$file"
  return $code
}

result() {
  local n="$1" reason="$2"
  if [ -z "$reason" ]; then
    echo "item $n: PASS"
    echo "RESULT: PASS" >>"$EVIDENCE/$n-command.txt"
  else
    echo "item $n: FAIL - $reason"
    echo "RESULT: FAIL - $reason" >>"$EVIDENCE/$n-command.txt"
    FAILED=1
  fi
}

start() {
  local n="$1" title="$2"
  local file="$EVIDENCE/$n-command.txt"
  {
    echo "HL-102 item $n: $title"
    echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "commit: $(git rev-parse HEAD 2>/dev/null)"
    echo "node: $(node -v 2>/dev/null)  npm: $(npm -v 2>/dev/null)"
    echo
  } >"$file"
}

# Item 1: after npm ci, npm test exits 0 and says 1 test passed.
F="$EVIDENCE/1-command.txt"
OUT="$SCRATCH/out"
start 1 "npm ci, then npm test exits 0 and says Tests 1 passed (1)"
reason=""
if ! run "$F" npm ci; then
  reason="npm ci failed"
elif ! capture "$F" "$OUT" npm test; then
  reason="npm test exited non-zero"
elif ! grep -Eq '^ *Tests +1 passed \(1\) *$' "$OUT"; then
  reason="npm test output does not say Tests 1 passed (1)"
fi
result 1 "$reason"

# Item 2: after rm -rf coverage, npx vitest run --coverage exits 0 and writes coverage/index.html.
F="$EVIDENCE/2-command.txt"
start 2 "rm -rf coverage, then npx vitest run --coverage writes coverage/index.html"
reason=""
run "$F" rm -rf coverage
# npx looks up a missing package on the registry. Check it is installed first, and run offline.
if [ ! -e node_modules/.bin/vitest ]; then
  echo "node_modules/.bin/vitest not found; npx not run" >>"$F"
  reason="vitest is not installed"
elif ! run "$F" npx --no --offline vitest run --coverage; then
  reason="npx vitest run --coverage exited non-zero"
elif [ ! -s coverage/index.html ]; then
  reason="coverage/index.html not written"
fi
run "$F" ls -la coverage
result 2 "$reason"

# Item 3: package.json scripts and dev dependencies; package-lock.json resolves both to 4.1.x.
F="$EVIDENCE/3-command.txt"
start 3 "package.json scripts and Vitest pins; package-lock.json resolves 4.1.x"
reason=""
CHECK3='
const fs = require("fs");
const bad = [];
const show = (k, v) => console.log(k + " = " + JSON.stringify(v));
const p = JSON.parse(fs.readFileSync("package.json", "utf8"));
const s = p.scripts || {};
const dev = p.devDependencies || {};
const deps = p.dependencies || {};
for (const [k, got, want] of [
  ["scripts.test", s.test, "vitest run"],
  ["scripts.test:watch", s["test:watch"], "vitest"],
  ["devDependencies.vitest", dev.vitest, "~4.1.12"],
  ["devDependencies[@vitest/coverage-v8]", dev["@vitest/coverage-v8"], "~4.1.12"],
]) {
  show(k, got);
  if (got !== want) bad.push(k + " is " + JSON.stringify(got) + ", want " + JSON.stringify(want));
}
for (const name of ["vitest", "@vitest/coverage-v8"]) {
  if (name in deps) bad.push(name + " is in dependencies, want devDependencies only");
}
if (!fs.existsSync("package-lock.json")) bad.push("package-lock.json not found");
else {
  const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
  const pk = lock.packages || {};
  for (const name of ["vitest", "@vitest/coverage-v8"]) {
    const v = (pk["node_modules/" + name] || {}).version;
    show("package-lock node_modules/" + name, v);
    if (typeof v !== "string" || !/^4\.1\.\d+$/.test(v)) bad.push("lock resolves " + name + " to " + JSON.stringify(v) + ", want 4.1.x");
  }
}
if (bad.length) { console.log("BAD: " + bad.join("; ")); process.exit(1); }
'
if [ ! -f package.json ]; then
  echo "package.json not found" >>"$F"
  reason="package.json not found"
elif ! run "$F" node -e "$CHECK3"; then
  reason="$(grep '^BAD: ' "$F" | tail -1 | sed 's/^BAD: //')"
  [ -n "$reason" ] || reason="the field check could not run"
fi
result 3 "$reason"

# Item 4: the sample test really loads src/core. Make src/core/index.ts throw on import:
# npm test must fail with that error. Put it back byte for byte: npm test must pass.
F="$EVIDENCE/4-command.txt"
start 4 "a src/core/index.ts that throws on import makes npm test fail; restored, it passes"
reason=""
MARK="HL-102 probe: src/core was loaded"
if [ ! -f test/sample.test.ts ]; then
  echo "test/sample.test.ts not found" >>"$F"
  reason="test/sample.test.ts not found"
elif [ ! -f "$CORE" ]; then
  echo "$CORE not found" >>"$F"
  reason="$CORE not found"
else
  cp -p "$CORE" "$CORE_BACKUP" || { echo "could not back up $CORE" >&2; exit 1; }
  CORE_BROKEN=1
  printf 'export {};\nthrow new Error("%s");\n' "$MARK" >"$CORE"
  echo "\$ (scratch) $CORE now throws: $MARK" >>"$F"
  if capture "$F" "$OUT" npm test; then
    reason="npm test passed with a broken src/core"
  elif ! grep -qF "$MARK" "$OUT"; then
    reason="npm test failed, but not on the src/core import"
  fi
  restore_core
  if [ "$CORE_BROKEN" = 1 ]; then
    echo "could not restore $CORE" >&2
    exit 1
  fi
  if run "$F" cmp "$CORE_BACKUP" "$CORE"; then
    echo "$CORE restored byte for byte" >>"$F"
  else
    reason="${reason:+$reason; }$CORE not restored byte for byte"
  fi
  if [ -z "$reason" ] && ! run "$F" npm test; then
    reason="npm test failed after the restore"
  fi
fi
result 4 "$reason"

# Item 5: npm run typecheck exits 0, and a type error in a scratch test file makes it fail.
F="$EVIDENCE/5-command.txt"
start 5 "npm run typecheck exits 0; a type error in $PROBE makes it fail"
reason=""
if ! run "$F" npm run typecheck; then
  reason="npm run typecheck failed"
elif [ -e "$PROBE" ]; then
  echo "$PROBE already exists; not touched" >>"$F"
  reason="$PROBE already exists"
else
  if [ ! -d test ]; then
    mkdir test && TEST_DIR_MADE=1
  fi
  PROBE_MADE=1
  printf 'const n: number = "not a number";\nexport { n };\n' >"$PROBE"
  echo "\$ (scratch) wrote $PROBE with a type error" >>"$F"
  if capture "$F" "$OUT" npm run typecheck; then
    reason="npm run typecheck does not check test files (passed with a type error in $PROBE)"
  elif ! grep -qF "typecheck-probe.test.ts" "$OUT"; then
    reason="npm run typecheck failed, but not on $PROBE"
  fi
  remove_probe
  if [ -e "$PROBE" ]; then
    echo "could not remove $PROBE" >&2
    exit 1
  fi
  echo "$PROBE removed" >>"$F"
fi
result 5 "$reason"

# Item 6: npm run build exits 0; dist/ holds no test code and no vitest config; dist/core runs.
F="$EVIDENCE/6-command.txt"
start 6 "npm run build exits 0; dist/ has no test/ and no vitest.config.*; node dist/core/index.js exits 0"
reason=""
run "$F" rm -rf dist
if ! run "$F" npm run build; then
  reason="npm run build failed"
elif [ ! -d dist ]; then
  reason="dist/ not written"
else
  run "$F" find dist -type f
  stray="$(find dist \( -type d -name test \) -o -name 'vitest.config.*' -o -name '*.test.*' | sort)"
  echo "\$ find dist for test/, vitest.config.*, *.test.*" >>"$F"
  echo "${stray:-(none)}" >>"$F"
  if [ -n "$stray" ]; then
    reason="dist/ holds test output: $(echo "$stray" | tr '\n' ' ' | sed 's/ $//')"
  elif [ ! -f dist/core/index.js ]; then
    reason="dist/core/index.js not written"
  elif ! run "$F" node dist/core/index.js; then
    reason="node dist/core/index.js exited non-zero"
  fi
fi
result 6 "$reason"

# Item 7: the planning check still passes.
F="$EVIDENCE/7-command.txt"
start 7 "cd planning && npm ci && npm run check exits 0"
reason=""
echo "\$ cd planning" >>"$F"
if ! (cd planning && run "../$F" npm ci && run "../$F" npm run check); then
  reason="planning npm ci or npm run check failed"
fi
result 7 "$reason"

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
