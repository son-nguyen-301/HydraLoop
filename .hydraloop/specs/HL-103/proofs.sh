#!/usr/bin/env bash
# Acceptance proofs for HL-103. Checks items 1 to 8 of spec.md.
# Run from anywhere: bash .hydraloop/specs/HL-103/proofs.sh
# Prints one line per item. Saves each item's full output to evidence/<n>-command.txt.
# Exits 0 only when every item passes and the git tree is left as it was found.
# Network: only npm ci (audit, fund and update checks are off). npx runs only with
# --no and --offline, so it never fetches a package. No token is read or printed.
# Items 3 and 4 write probe files, item 5 runs npm run format, and item 7 adds a
# temporary git worktree of the base. A trap undoes all of it on any exit.
# BASE (default main) names the base branch. The script does not fetch: run
# git fetch origin first if origin/<BASE> may be stale.

set -u

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT" || exit 1

BASE="${BASE:-main}"
BASE_REF="origin/$BASE"
EVIDENCE=".hydraloop/specs/HL-103/evidence"
mkdir -p "$EVIDENCE"

# No step needs a token. Drop them so none can leak into the evidence.
unset GITHUB_TOKEN GH_TOKEN PLANNING_TOKEN NPM_TOKEN NODE_AUTH_TOKEN
export npm_config_audit=false npm_config_fund=false npm_config_update_notifier=false
# Plain output, so the checks can read it.
export NO_COLOR=1
unset FORCE_COLOR

FAILED=0

SCRATCH="$(mktemp -d "${TMPDIR:-/tmp}/hl103-proofs.XXXXXX")" || exit 1
OUT="$SCRATCH/out"

# Probe files for items 3 and 4. Each is removed only if this script made it.
LINT_SRC="src/hl103-lint-probe.ts"
LINT_TEST="test/hl103-lint-probe.ts"
FMT_SRC="src/hl103-format-probe.ts"
FMT_TEST="test/hl103-format-probe.ts"
MADE=()

# Item 5: a backup of every non-ignored file, put back if npm run format changed one.
FORMAT_BACKUP="$SCRATCH/format-backup.tar"
FORMAT_DIRTY=0

# Item 7: a worktree of the base, removed on exit.
BASE_TREE="$SCRATCH/base"
BASE_TREE_MADE=0

remove_probes() {
  local p
  for p in "${MADE[@]}"; do
    rm -f "$p"
  done
  MADE=()
}

restore_format() {
  if [ "$FORMAT_DIRTY" = 1 ]; then
    tar -xf "$FORMAT_BACKUP" -C "$ROOT" && FORMAT_DIRTY=0
  fi
}

# A stop in the middle of git worktree add can leave a half-made worktree. Remove the
# folder, then prune, but only when the entry for this folder is still listed.
remove_base_tree() {
  if [ "$BASE_TREE_MADE" = 1 ]; then
    git worktree remove --force "$BASE_TREE" >/dev/null 2>&1
    rm -rf "$BASE_TREE"
    if git worktree list --porcelain | grep -qxF "worktree $BASE_TREE"; then
      git worktree prune >/dev/null 2>&1
    fi
    BASE_TREE_MADE=0
  fi
}

cleanup() {
  remove_probes
  restore_format
  remove_base_tree
  rm -rf "$SCRATCH"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# The tree as found, without the evidence folder. Checked again at the end.
tree_state() {
  git status --porcelain --untracked-files=all | grep -v " $EVIDENCE/" || true
}
TREE_BEFORE="$(tree_state)"

# Every file git does not ignore, with its hash, without the evidence folder.
file_hashes() {
  git ls-files -z --cached --others --exclude-standard |
    grep -zv "^$EVIDENCE/" |
    xargs -0 sha1sum 2>/dev/null |
    sort -k 2
}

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
    echo "HL-103 item $n: $title"
    echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "commit: $(git rev-parse HEAD 2>/dev/null)"
    echo "node: $(node -v 2>/dev/null)  npm: $(npm -v 2>/dev/null)"
    echo
  } >"$file"
}

# add <reason>: append to the item's reason list.
add() {
  reason="${reason:+$reason; }$1"
}

# make_probe <file> <evidence> <content>: write a probe. Fails if the path is already there.
make_probe() {
  local path="$1" file="$2" content="$3"
  if [ -e "$path" ]; then
    echo "$path already exists; not touched" >>"$file"
    return 1
  fi
  if [ ! -d "$(dirname "$path")" ]; then
    echo "$(dirname "$path")/ not found; probe not written" >>"$file"
    return 1
  fi
  MADE+=("$path")
  printf '%s' "$content" >"$path"
  echo "\$ (probe) wrote $path:" >>"$file"
  sed 's/^/    /' "$path" >>"$file"
  return 0
}

# probes_gone <evidence>: remove the probes this script made and stop if one is still there.
probes_gone() {
  local made=("${MADE[@]}") p
  remove_probes
  for p in "${made[@]}"; do
    [ -e "$p" ] && { echo "could not remove $p" >&2; exit 1; }
    echo "probe $p removed" >>"$1"
  done
  return 0
}

have_bin() {
  [ -e "node_modules/.bin/$1" ]
}

# Item 1: after npm ci, npm run lint exits 0.
F="$EVIDENCE/1-command.txt"
start 1 "npm ci, then npm run lint exits 0"
reason=""
if ! run "$F" npm ci; then
  reason="npm ci failed"
elif ! run "$F" npm run lint; then
  reason="npm run lint exited non-zero"
fi
result 1 "$reason"

# Item 2: npx prettier --check . exits 0.
F="$EVIDENCE/2-command.txt"
start 2 "npx prettier --check . exits 0"
reason=""
if ! have_bin prettier; then
  echo "node_modules/.bin/prettier not found; npx not run" >>"$F"
  reason="prettier is not installed"
elif ! run "$F" npx --no --offline prettier --check .; then
  reason="npx prettier --check . exited non-zero"
fi
result 2 "$reason"

# Item 3: a floating promise in src/ and in test/ makes npm run lint fail on that
# file with @typescript-eslint/no-floating-promises. Only a type-checked config reports it.
F="$EVIDENCE/3-command.txt"
start 3 "a floating promise in $LINT_SRC and $LINT_TEST makes npm run lint fail with @typescript-eslint/no-floating-promises on each"
reason=""
RULE="@typescript-eslint/no-floating-promises"
LINT_PROBE='export function hl103Probe(): Promise<number> {
  return Promise.resolve(1)
}

hl103Probe()
'
made=1
make_probe "$LINT_SRC" "$F" "$LINT_PROBE" || { add "$LINT_SRC already exists or src/ is missing"; made=0; }
make_probe "$LINT_TEST" "$F" "$LINT_PROBE" || { add "$LINT_TEST already exists or test/ is missing"; made=0; }
if [ "$made" = 1 ]; then
  if capture "$F" "$OUT" npm run lint; then
    add "npm run lint exited 0 with the probes"
  fi
  # ESLint's default output prints a file path, then its messages, then a blank line.
  for p in "$LINT_SRC" "$LINT_TEST"; do
    if ! awk -v p="/$p" -v rule="$RULE" '
      /^$/ { cur = "" }
      /^[^ \t]/ { cur = $0 }
      index($0, rule) && length(cur) >= length(p) && substr(cur, length(cur) - length(p) + 1) == p { found = 1 }
      END { exit !found }' "$OUT"; then
      add "npm run lint does not report $RULE in $p"
    fi
  done
fi
probes_gone "$F"
result 3 "$reason"

# Item 4: double quotes and semicolons in src/ and test/ make prettier --check fail and
# name each file. A sample formats to single quotes, no semicolons, width 100.
F="$EVIDENCE/4-command.txt"
start 4 "probes in $FMT_SRC and $FMT_TEST make npx prettier --check . fail and name them; a sample formats with singleQuote, no semi, printWidth 100"
reason=""
FMT_PROBE='export const hl103Probe = "double quotes";
'
if ! have_bin prettier; then
  echo "node_modules/.bin/prettier not found; npx not run" >>"$F"
  add "prettier is not installed"
else
  made=1
  make_probe "$FMT_SRC" "$F" "$FMT_PROBE" || { add "$FMT_SRC already exists or src/ is missing"; made=0; }
  make_probe "$FMT_TEST" "$F" "$FMT_PROBE" || { add "$FMT_TEST already exists or test/ is missing"; made=0; }
  if [ "$made" = 1 ]; then
    if capture "$F" "$OUT" npx --no --offline prettier --check .; then
      add "npx prettier --check . exited 0 with the probes"
    fi
    for p in "$FMT_SRC" "$FMT_TEST"; do
      grep -qF "$p" "$OUT" || add "npx prettier --check . does not name $p"
    done
  fi
  probes_gone "$F"

  # The sample: line 1 has double quotes and a semicolon. Line 2 is 90 wide once
  # formatted, so it stays on one line at width 100 (80 would break it). Line 3 is
  # 118 wide, so it must break.
  SAMPLE='const greeting = "hello";
export const fits = ["aaaaaaaaaa", "bbbbbbbbbb", "cccccccccc", "dddddddddd", "eeeeeeeeee"];
export const long = ["aaaaaaaaaa", "bbbbbbbbbb", "cccccccccc", "dddddddddd", "eeeeeeeeee", "ffffffffff", "gggggggggg"];
'
  printf '%s' "$SAMPLE" >"$SCRATCH/sample.ts"
  echo "\$ (sample) input:" >>"$F"
  sed 's/^/    /' "$SCRATCH/sample.ts" >>"$F"
  if ! capture "$F" "$SCRATCH/formatted.ts" npx --no --offline prettier --stdin-filepath src/hl103-format-sample.ts <"$SCRATCH/sample.ts"; then
    add "prettier could not format the sample"
  else
    CHECK4='
const fs = require("fs");
const lines = fs.readFileSync(process.argv[1], "utf8").replace(/\n$/, "").split("\n");
const bad = [];
const want1 = "const greeting = '"'"'hello'"'"'";
const want2 = "export const fits = ['"'"'aaaaaaaaaa'"'"', '"'"'bbbbbbbbbb'"'"', '"'"'cccccccccc'"'"', '"'"'dddddddddd'"'"', '"'"'eeeeeeeeee'"'"']";
if (lines[0] !== want1) bad.push("line 1 is " + JSON.stringify(lines[0]) + ", want " + JSON.stringify(want1));
if (lines[1] !== want2) bad.push("the 90 wide line is " + JSON.stringify(lines[1]) + ", want it on one line with single quotes and no semicolon");
const rest = lines.slice(2);
if (rest.length < 2) bad.push("the 118 wide line was not broken");
const wide = lines.filter((l) => l.length > 100);
if (wide.length) bad.push("a formatted line is longer than 100: " + JSON.stringify(wide[0]));
if (lines.some((l) => l.includes("\""))) bad.push("a formatted line still has double quotes");
if (lines.some((l) => /;\s*$/.test(l))) bad.push("a formatted line still ends with a semicolon");
console.log("formatted lines: " + lines.length);
if (bad.length) { console.log("BAD: " + bad.join("; ")); process.exit(1); }
'
    if ! run "$F" node -e "$CHECK4" "$SCRATCH/formatted.ts"; then
      r="$(grep '^BAD: ' "$F" | tail -1 | sed 's/^BAD: //')"
      add "${r:-the sample check could not run}"
    fi
  fi
fi
result 4 "$reason"

# Item 5: Prettier and ESLint skip the listed paths, and npm run format changes no file.
F="$EVIDENCE/5-command.txt"
start 5 "Prettier and ESLint skip the listed paths; npm run format changes no file"
reason=""
PRETTIER_IGNORED=(hydraloop.yaml .hydraloop/LOOP.md .hydraloop/ROUTINE.md .github/hydraloop/sweep.mjs test/fixtures/config/broken.yaml CLAUDE.md)
while IFS= read -r f; do PRETTIER_IGNORED+=("$f"); done < <(git ls-files planning)
PRETTIER_CHECKED=(src/core/index.ts test/sample.test.ts)
# Real JS files where they exist; made-up .js and .ts paths show the whole folder is skipped.
ESLINT_IGNORED=(planning/scripts/project.mjs planning/scripts/sync.mjs planning/hl103-probe.ts
  .github/hydraloop/sweep.mjs .github/hl103-probe.ts
  .hydraloop/hl103-probe.js .hydraloop/specs/HL-103/hl103-probe.ts)
ESLINT_CHECKED=(src/core/index.ts test/sample.test.ts)
if ! have_bin prettier; then
  echo "node_modules/.bin/prettier not found; npx not run" >>"$F"
  add "prettier is not installed"
else
  for p in "${PRETTIER_IGNORED[@]}" "${PRETTIER_CHECKED[@]}"; do
    capture "$F" "$OUT" npx --no --offline prettier --file-info "$p"
    got="$(node -e 'try { const j = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); console.log(j.ignored === true ? "ignored" : "checked") } catch { console.log("unreadable") }' "$OUT")"
    want="checked"
    for q in "${PRETTIER_IGNORED[@]}"; do [ "$q" = "$p" ] && want="ignored"; done
    echo "prettier $p: $got (want $want)" >>"$F"
    [ "$got" = "$want" ] || add "prettier: $p is $got, want $want"
  done
fi
if [ ! -d node_modules/eslint ]; then
  echo "node_modules/eslint not found; ESLint API not run" >>"$F"
  add "eslint is not installed"
else
  CHECK5='
import { ESLint } from "eslint";
const [ignored, checked] = process.argv.slice(1).join(" ").split(" :: ").map((s) => s.split(" ").filter(Boolean));
const eslint = new ESLint();
const bad = [];
for (const [list, want] of [[ignored, true], [checked, false]]) {
  for (const p of list) {
    const got = await eslint.isPathIgnored(p);
    console.log("eslint " + p + ": " + (got ? "ignored" : "checked") + " (want " + (want ? "ignored" : "checked") + ")");
    if (got !== want) bad.push("eslint: " + p + " is " + (got ? "ignored" : "checked") + ", want " + (want ? "ignored" : "checked"));
  }
}
if (bad.length) { console.log("BAD: " + bad.join("; ")); process.exit(1); }
'
  if ! run "$F" node --input-type=module -e "$CHECK5" "${ESLINT_IGNORED[@]}" :: "${ESLINT_CHECKED[@]}"; then
    r="$(grep '^BAD: ' "$F" | tail -1 | sed 's/^BAD: //')"
    add "${r:-the ESLint API check could not run}"
  fi
fi
# npm run format: back up every non-ignored file, run it, compare hashes and git status.
STATUS_BEFORE="$(tree_state)"
HASH_BEFORE="$(file_hashes)"
git ls-files -z --cached --others --exclude-standard | grep -zv "^$EVIDENCE/" |
  xargs -0 sh -c 'for f; do [ -e "$f" ] && printf "%s\0" "$f"; done' sh |
  tar -cf "$FORMAT_BACKUP" --null -T - || { echo "could not back up the tree" >&2; exit 1; }
FORMAT_DIRTY=1
if ! run "$F" npm run format; then
  add "npm run format exited non-zero"
fi
HASH_AFTER="$(file_hashes)"
STATUS_AFTER="$(tree_state)"
if [ "$HASH_BEFORE" = "$HASH_AFTER" ] && [ "$STATUS_BEFORE" = "$STATUS_AFTER" ]; then
  echo "npm run format changed no file" >>"$F"
  FORMAT_DIRTY=0
else
  changed="$(diff <(echo "$HASH_BEFORE") <(echo "$HASH_AFTER") | sed -n 's/^> [0-9a-f]*  //p' | sort -u)"
  echo "npm run format changed files:" >>"$F"
  echo "${changed:-(see git status)}" >>"$F"
  diff <(echo "$STATUS_BEFORE") <(echo "$STATUS_AFTER") >>"$F"
  add "npm run format changed $(echo "$changed" | grep -c .) file(s): $(echo "$changed" | head -5 | tr '\n' ' ' | sed 's/ $//')"
  restore_format
  [ "$FORMAT_DIRTY" = 1 ] && { echo "could not restore the tree after npm run format" >&2; exit 1; }
  echo "tree restored from the backup" >>"$F"
fi
result 5 "$reason"

# Item 6: package.json scripts and pins, .prettierrc options, lockfile, npm ci.
F="$EVIDENCE/6-command.txt"
start 6 "package.json scripts and pins; .prettierrc options; lockfile resolves each tool; npm ci works"
reason=""
CHECK6='
import fs from "node:fs";
import path from "node:path";
const bad = [];
const show = (k, v) => console.log(k + " = " + JSON.stringify(v));
const p = JSON.parse(fs.readFileSync("package.json", "utf8"));
const s = p.scripts || {};
const dev = p.devDependencies || {};
const deps = p.dependencies || {};
for (const [k, got, want] of [
  ["scripts.lint", s.lint, "eslint ."],
  ["scripts.format", s.format, "prettier --write ."],
  ["devDependencies.typescript", dev.typescript, "~6.0.3"],
]) {
  show(k, got);
  if (got !== want) bad.push(k + " is " + JSON.stringify(got) + ", want " + JSON.stringify(want));
}
const tools = { eslint: 10, "@eslint/js": 10, "typescript-eslint": 8, prettier: 3, "eslint-config-prettier": 10 };
const lock = fs.existsSync("package-lock.json") ? JSON.parse(fs.readFileSync("package-lock.json", "utf8")) : null;
if (!lock) bad.push("package-lock.json not found");
for (const [name, major] of Object.entries(tools)) {
  const pin = dev[name];
  show("devDependencies[" + name + "]", pin);
  const m = typeof pin === "string" && pin.match(/^~(\d+)\.(\d+)\.(\d+)$/);
  if (!m || Number(m[1]) !== major) bad.push(name + " pin is " + JSON.stringify(pin) + ", want ~" + major + ".x.y");
  if (name in deps) bad.push(name + " is in dependencies, want devDependencies only");
  if (lock) {
    const v = ((lock.packages || {})["node_modules/" + name] || {}).version;
    show("package-lock node_modules/" + name, v);
    const lm = typeof v === "string" && v.match(/^(\d+)\.(\d+)\.(\d+)$/);
    if (!lm) bad.push("lock does not resolve " + name);
    else if (m && !(lm[1] === m[1] && lm[2] === m[2] && Number(lm[3]) >= Number(m[3])))
      bad.push("lock resolves " + name + " to " + v + ", outside " + pin);
    const rootDev = ((lock.packages || {})[""] || {}).devDependencies || {};
    if (rootDev[name] !== pin) bad.push("lock root devDependencies[" + name + "] is " + JSON.stringify(rootDev[name]) + ", want " + JSON.stringify(pin));
  }
}
if (!fs.existsSync(".prettierrc")) bad.push(".prettierrc not found");
else {
  let prettier;
  try { prettier = await import("prettier"); } catch { bad.push("prettier is not installed, cannot read .prettierrc"); }
  if (prettier) {
    for (const f of ["src/core/index.ts", "test/sample.test.ts"]) {
      const file = await prettier.resolveConfigFile(f);
      show("prettier config file for " + f, file && path.relative(process.cwd(), file));
      if (!file || path.resolve(file) !== path.resolve(".prettierrc")) bad.push("the Prettier config for " + f + " is " + JSON.stringify(file) + ", want .prettierrc");
      const opts = (await prettier.resolveConfig(f)) || {};
      for (const [k, want] of [["singleQuote", true], ["semi", false], ["printWidth", 100]]) {
        show("prettier " + f + " " + k, opts[k]);
        if (opts[k] !== want) bad.push(".prettierrc " + k + " is " + JSON.stringify(opts[k]) + " for " + f + ", want " + JSON.stringify(want));
      }
    }
  }
}
if (bad.length) { console.log("BAD: " + bad.join("; ")); process.exit(1); }
'
if [ ! -f package.json ]; then
  echo "package.json not found" >>"$F"
  add "package.json not found"
else
  if ! run "$F" node --input-type=module -e "$CHECK6"; then
    r="$(grep '^BAD: ' "$F" | tail -1 | sed 's/^BAD: //')"
    add "${r:-the field check could not run}"
  fi
  if ! run "$F" npm ci; then
    add "npm ci failed"
  elif ! run "$F" npm ls --depth=0 eslint @eslint/js typescript-eslint prettier eslint-config-prettier typescript; then
    add "npm ls does not find every tool after npm ci"
  fi
fi
result 6 "$reason"

# Item 7: typecheck, test, build and the planning check pass; npm test runs as many
# test files and tests as on the base.
F="$EVIDENCE/7-command.txt"
start 7 "typecheck, test, build and planning check pass; npm test counts match $BASE_REF"
reason=""
# counts <output>: print "<files> <tests>", the totals in brackets on the Vitest summary lines.
counts() {
  local files tests
  files="$(grep -E '^ *Test Files ' "$1" | tail -1 | sed -n 's/.*(\([0-9]*\)).*/\1/p')"
  tests="$(grep -E '^ *Tests ' "$1" | tail -1 | sed -n 's/.*(\([0-9]*\)).*/\1/p')"
  echo "${files:-?} ${tests:-?}"
}
run "$F" npm run typecheck || add "npm run typecheck failed"
if capture "$F" "$OUT" npm test; then
  HEAD_COUNTS="$(counts "$OUT")"
else
  HEAD_COUNTS="$(counts "$OUT")"
  add "npm test failed"
fi
run "$F" npm run build || add "npm run build failed"
echo "\$ cd planning" >>"$F"
(cd planning && run "../$F" npm ci && run "../$F" npm run check) || add "planning npm ci or npm run check failed"
echo "\$ (base) counts from $BASE_REF in a temporary worktree" >>"$F"
BASE_COUNTS="? ?"
if ! git rev-parse --verify --quiet "$BASE_REF" >/dev/null; then
  echo "$BASE_REF not found" >>"$F"
  add "$BASE_REF not found"
elif BASE_TREE_MADE=1 && run "$F" git worktree add --detach "$BASE_TREE" "$BASE_REF"; then
  if ! (cd "$BASE_TREE" && run "$ROOT/$F" npm ci); then
    add "npm ci failed in the $BASE_REF worktree"
  else
    (cd "$BASE_TREE" && capture "$ROOT/$F" "$SCRATCH/base-out" npm test) || add "npm test failed on $BASE_REF"
    BASE_COUNTS="$(counts "$SCRATCH/base-out")"
  fi
  remove_base_tree
  [ -e "$BASE_TREE" ] && { echo "could not remove $BASE_TREE" >&2; exit 1; }
  echo "base worktree removed" >>"$F"
else
  remove_base_tree
  add "could not add a worktree of $BASE_REF"
fi
echo "test files and tests: head $HEAD_COUNTS, $BASE_REF $BASE_COUNTS" >>"$F"
case "$HEAD_COUNTS $BASE_COUNTS" in
  *'?'*) add "could not read the test counts (head $HEAD_COUNTS, $BASE_REF $BASE_COUNTS)" ;;
  *) [ "$HEAD_COUNTS" = "$BASE_COUNTS" ] ||
       add "npm test runs $HEAD_COUNTS (files tests), $BASE_REF runs $BASE_COUNTS" ;;
esac
result 7 "$reason"

# Item 8: the PR diff touches no Son's or owner path.
F="$EVIDENCE/8-command.txt"
start 8 "git diff --name-only $BASE_REF...HEAD touches no planning/, .github/, .hydraloop/ (outside specs/HL-103/) or hydraloop.yaml"
reason=""
if ! capture "$F" "$OUT" git diff --name-only "$BASE_REF...HEAD"; then
  add "git diff against $BASE_REF failed"
else
  bad="$(grep -E '^(planning/|\.github/|\.hydraloop/|hydraloop\.yaml$)' "$OUT" | grep -v '^\.hydraloop/specs/HL-103/' || true)"
  echo "\$ (check) files under the forbidden paths:" >>"$F"
  echo "${bad:-(none)}" >>"$F"
  [ -z "$bad" ] || add "the diff touches $(echo "$bad" | tr '\n' ' ' | sed 's/ $//')"
fi
result 8 "$reason"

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
