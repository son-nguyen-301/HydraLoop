#!/usr/bin/env bash
# Acceptance proofs for HL-101. Checks items 1 to 8 of spec.md.
# Run from anywhere: bash .hydraloop/specs/HL-101/proofs.sh
# Prints one line per item. Saves each item's full output to evidence/<n>-command.txt.
# Exits 0 only when every item passes.
# Network: only npm ci (audit, fund and update checks are off). No token is read or printed.

set -u

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT" || exit 1

EVIDENCE=".hydraloop/specs/HL-101/evidence"
mkdir -p "$EVIDENCE"

# No step needs a token. Drop them so none can leak into the evidence.
unset GITHUB_TOKEN GH_TOKEN PLANNING_TOKEN NPM_TOKEN NODE_AUTH_TOKEN
export npm_config_audit=false npm_config_fund=false npm_config_update_notifier=false

FAILED=0

# run <file> <command...>: print the command and its output to the file, return its exit code.
run() {
  local file="$1"; shift
  echo "\$ $*" >>"$file"
  "$@" >>"$file" 2>&1
  local code=$?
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
    echo "HL-101 item $n: $title"
    echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "commit: $(git rev-parse HEAD 2>/dev/null)"
    echo "node: $(node -v 2>/dev/null)  npm: $(npm -v 2>/dev/null)"
    echo
  } >"$file"
}

# Item 1: from a clean state, npm ci && npm run build exits 0 and writes dist/core/index.js.
F="$EVIDENCE/1-command.txt"
start 1 "clean npm ci && npm run build writes dist/core/index.js"
run "$F" rm -rf node_modules dist
reason=""
if ! run "$F" npm ci; then
  reason="npm ci failed"
elif ! run "$F" npm run build; then
  reason="npm run build failed"
elif [ ! -f dist/core/index.js ]; then
  reason="dist/core/index.js not written"
fi
run "$F" ls -R dist
result 1 "$reason"

# Item 2: npm run typecheck exits 0.
F="$EVIDENCE/2-command.txt"
start 2 "npm run typecheck exits 0"
reason=""
run "$F" npm run typecheck || reason="npm run typecheck failed"
result 2 "$reason"

# Item 3: package.json fields.
F="$EVIDENCE/3-command.txt"
start 3 "package.json fields"
reason=""
CHECK3='
const fs = require("fs");
const p = JSON.parse(fs.readFileSync("package.json", "utf8"));
const s = p.scripts || {};
const want = [
  ["name", p.name, "hydraloop"],
  ["type", p.type, "module"],
  ["license", p.license, "MIT"],
  ["engines.node", (p.engines || {}).node, ">=20"],
  ["scripts.build", s.build, "tsc -p ."],
  ["scripts.typecheck", s.typecheck, "tsc --noEmit"],
];
const bad = [];
for (const [k, got, exp] of want) {
  console.log(k + " = " + JSON.stringify(got));
  if (got !== exp) bad.push(k + " is " + JSON.stringify(got) + ", want " + JSON.stringify(exp));
}
console.log("scripts.clean = " + JSON.stringify(s.clean));
if (typeof s.clean !== "string" || s.clean.trim() === "") bad.push("scripts.clean is missing");
if (bad.length) { console.log("BAD: " + bad.join("; ")); process.exit(1); }
'
if [ ! -f package.json ]; then
  echo "package.json not found" >>"$F"
  reason="package.json not found"
elif ! run "$F" node -e "$CHECK3"; then
  reason="$(grep '^BAD: ' "$F" | tail -1 | sed 's/^BAD: //')"
  [ -n "$reason" ] || reason="package.json could not be read"
fi
result 3 "$reason"

# Item 4: npm run clean exits 0 and removes dist/.
F="$EVIDENCE/4-command.txt"
start 4 "npm run clean exits 0 and removes dist/"
reason=""
if [ ! -d dist ]; then
  echo "dist/ is missing, so build it first to prove clean removes it" >>"$F"
  run "$F" npm run build
fi
if [ ! -d dist ]; then
  reason="no dist/ to remove (build did not make it)"
elif ! run "$F" npm run clean; then
  reason="npm run clean failed"
elif [ -e dist ]; then
  reason="dist/ still exists after clean"
fi
run "$F" test ! -e dist
result 4 "$reason"

# Item 5: git tracks the ten files and ignores node_modules, dist and coverage.
F="$EVIDENCE/5-command.txt"
start 5 "git ls-files lists the ten files; git check-ignore ignores node_modules, dist, coverage"
missing=""
for f in package.json package-lock.json tsconfig.json src/core/index.ts src/cli/index.ts \
         src/mcp/index.ts src/adapters/index.ts test/.gitkeep .gitignore .nvmrc; do
  run "$F" git ls-files --error-unmatch -- "$f" || missing="$missing $f"
done
notignored=""
for p in node_modules/x dist/x coverage/x node_modules/x/y.js dist/core/index.js coverage/lcov.info; do
  run "$F" git check-ignore -v -- "$p" || notignored="$notignored $p"
done
tracked="$(git ls-files -- node_modules dist coverage)"
echo "\$ git ls-files -- node_modules dist coverage" >>"$F"
echo "${tracked:-(none)}" >>"$F"
reason=""
[ -n "$missing" ] && reason="not tracked:$missing"
[ -n "$notignored" ] && reason="${reason:+$reason; }not ignored:$notignored"
[ -n "$tracked" ] && reason="${reason:+$reason; }build or install output is tracked"
result 5 "$reason"

# Item 6: each dist/*/index.js runs under node and exits 0.
F="$EVIDENCE/6-command.txt"
start 6 "node dist/<folder>/index.js exits 0 for core, cli, mcp, adapters"
if [ ! -f dist/core/index.js ]; then
  echo "dist/ was removed by item 4, so build it again" >>"$F"
  run "$F" npm run build
fi
bad6=""
for d in core cli mcp adapters; do
  if [ ! -f "dist/$d/index.js" ]; then
    echo "dist/$d/index.js not found" >>"$F"
    bad6="$bad6 $d(missing)"
  elif ! run "$F" node "dist/$d/index.js"; then
    bad6="$bad6 $d(exit non-zero)"
  fi
done
reason=""
[ -n "$bad6" ] && reason="dist output did not run:$bad6"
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

# Item 8: tsconfig.json, package.json and .nvmrc fields.
F="$EVIDENCE/8-command.txt"
start 8 "tsconfig.json, package.json and .nvmrc fields"
reason=""
CHECK8='
const fs = require("fs");
const bad = [];
const show = (k, v) => console.log(k + " = " + JSON.stringify(v));

// tsconfig.json may hold comments and trailing commas. Use the typescript
// parser when it is installed. Otherwise strip them, skipping string text.
function strip(text) {
  let out = "", i = 0, inStr = false;
  while (i < text.length) {
    const c = text[i], n = text[i + 1];
    if (inStr) {
      out += c;
      if (c === "\\") { out += n ?? ""; i += 2; continue; }
      if (c === "\"") inStr = false;
      i++;
    } else if (c === "\"") { inStr = true; out += c; i++; }
    else if (c === "/" && n === "/") { while (i < text.length && text[i] !== "\n") i++; }
    else if (c === "/" && n === "*") { i += 2; while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++; i += 2; }
    else { out += c; i++; }
  }
  let res = ""; inStr = false;
  for (let j = 0; j < out.length; j++) {
    const c = out[j];
    if (inStr) {
      res += c;
      if (c === "\\") { res += out[++j] ?? ""; continue; }
      if (c === "\"") inStr = false;
    } else if (c === "\"") { inStr = true; res += c; }
    else if (c === ",") { if (!/^\s*[}\]]/.test(out.slice(j + 1))) res += c; }
    else res += c;
  }
  return res;
}
function readTsconfig() {
  const text = fs.readFileSync("tsconfig.json", "utf8");
  // Only the project copy, never one found further up the tree.
  let ts = null;
  const local = require("path").resolve("node_modules/typescript");
  if (fs.existsSync(local + "/package.json")) { try { ts = require(local); } catch {} }
  if (ts) {
    const r = ts.parseConfigFileTextToJson("tsconfig.json", text);
    if (r.error) throw new Error("typescript could not parse it");
    console.log("parser: typescript " + ts.version);
    return r.config;
  }
  console.log("parser: comment strip + JSON.parse (typescript not installed)");
  return JSON.parse(strip(text));
}

let t = null;
if (!fs.existsSync("tsconfig.json")) bad.push("tsconfig.json not found");
else {
  try { t = readTsconfig(); } catch (e) { bad.push("tsconfig.json not readable: " + e.message); }
}
if (t) {
  const o = t.compilerOptions || {};
  if (t.extends) show("extends", t.extends);
  show("compilerOptions.strict", o.strict);
  if (o.strict !== true) bad.push("strict is not true");
  // TypeScript reads these values in any case, so compare without case.
  for (const [k, want] of [["module", "NodeNext"], ["moduleResolution", "NodeNext"], ["target", "ES2022"]]) {
    show("compilerOptions." + k, o[k]);
    if (typeof o[k] !== "string" || o[k].toLowerCase() !== want.toLowerCase()) bad.push(k + " is " + JSON.stringify(o[k]) + ", want " + JSON.stringify(want));
  }
  // Compare paths without a leading ./ or a trailing slash.
  const norm = (p) => typeof p === "string" ? p.replace(/^\.\//, "").replace(/\/+$/, "") : p;
  for (const [k, want] of [["outDir", "dist"], ["rootDir", "src"]]) {
    show("compilerOptions." + k, o[k]);
    if (norm(o[k]) !== want) bad.push(k + " is " + JSON.stringify(o[k]) + ", want " + JSON.stringify(want));
  }
  show("compilerOptions.types", o.types);
  if (!Array.isArray(o.types) || !o.types.includes("node")) bad.push("types does not include \"node\"");
}

if (!fs.existsSync("package.json")) bad.push("package.json not found");
else {
  const p = JSON.parse(fs.readFileSync("package.json", "utf8"));
  const dev = p.devDependencies || {};
  show("version", p.version);
  if (p.version !== "0.0.0") bad.push("version is " + JSON.stringify(p.version) + ", want \"0.0.0\"");
  show("devDependencies.typescript", dev.typescript);
  if (dev.typescript !== "~6.0.3") bad.push("typescript is " + JSON.stringify(dev.typescript) + ", want \"~6.0.3\"");
  show("devDependencies[@types/node]", dev["@types/node"]);
  if (typeof dev["@types/node"] !== "string" || !dev["@types/node"].startsWith("^20")) bad.push("@types/node is " + JSON.stringify(dev["@types/node"]) + ", want ^20...");
  show("scripts.test", (p.scripts || {}).test);
  if (p.scripts && "test" in p.scripts) bad.push("scripts.test exists");
}

if (!fs.existsSync(".nvmrc")) bad.push(".nvmrc not found");
else {
  const v = fs.readFileSync(".nvmrc", "utf8").trim();
  show(".nvmrc (trimmed)", v);
  if (v !== "20") bad.push(".nvmrc is " + JSON.stringify(v) + ", want \"20\"");
}

if (bad.length) { console.log("BAD: " + bad.join("; ")); process.exit(1); }
'
if ! run "$F" node -e "$CHECK8"; then
  reason="$(grep '^BAD: ' "$F" | tail -1 | sed 's/^BAD: //')"
  [ -n "$reason" ] || reason="the field check could not run"
fi
result 8 "$reason"

exit $FAILED
