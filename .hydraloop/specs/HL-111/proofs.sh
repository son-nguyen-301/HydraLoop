#!/bin/bash
# Runs the HL-111 proofs from tests.md and writes evidence/<item>-<proof>.txt.
# Each item runs in its own subshell with its own temp folder.
root=$(git rev-parse --show-toplevel)
ev="$root/.hydraloop/specs/HL-111/evidence"
mkdir -p "$ev"
cd "$root" || exit 1
st() { git -C "$root" status --porcelain -- . ':(exclude).hydraloop/specs/HL-111/evidence'; }
copy() {
  mkdir "$1"
  git -C "$root" ls-files -z --cached --others --exclude-standard | (cd "$root" && xargs -0 cp --parents -t "$1")
  ln -s "$root/node_modules" "$1/node_modules"
}

item1() (
  tmp=$(mktemp -d); mkdir "$tmp/t"
  st > "$tmp/status-before"
  TMPDIR="$tmp/t" NODE_DISABLE_COMPILE_CACHE=1 npm run pack:check > "$tmp/out" 2> "$tmp/err"; echo "exit=$?"
  echo "last stdout line: $(tail -n 1 "$tmp/out")"
  echo "package.json version: $(node -p 'require("./package.json").version')"
  st > "$tmp/status-after"
  diff "$tmp/status-before" "$tmp/status-after"; echo "status-diff=$?"
  echo "tgz in root: $(ls hydraloop-*.tgz 2>/dev/null | wc -l)"
  echo "TMPDIR entries: $(ls -A "$tmp/t" | wc -l)"
  rm -rf "$tmp"
)

item2_4() (
  node_modules/.bin/vitest run test/package.test.ts 2>&1 | sed 's/\x1b\[[0-9;]*m//g'; echo "exit=${PIPESTATUS[0]}"
)

item5() (
  npm run build > /dev/null
  node -e '
const fs = require("node:fs"), path = require("node:path")
const maps = fs.readdirSync("dist", { recursive: true }).filter((f) => f.endsWith(".js.map"))
const bad = maps.filter((f) => {
  const m = JSON.parse(fs.readFileSync(path.join("dist", f), "utf8"))
  return !Array.isArray(m.sourcesContent) || m.sourcesContent.length !== m.sources.length ||
    !m.sourcesContent.every((s) => typeof s === "string" && s.length > 0)
})
bad.forEach((f) => console.log("bad: dist/" + f))
console.log(maps.length + " maps, " + bad.length + " bad")
process.exit(maps.length === 0 || bad.length > 0 ? 1 : 0)'; echo "exit=$?"
)

item6() (
  tmp=$(mktemp -d)
  npm pack --dry-run --json 2> /dev/null > "$tmp/pack.json"
  node -e '
const files = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))[0].files.map((f) => f.path)
const ok = (p) => ["package.json", "README.md", "LICENSE"].includes(p) || p.startsWith("dist/") || p.startsWith("schema/")
const outside = files.filter((p) => !ok(p))
const missing = ["LICENSE", "dist/cli/main.js", "schema/hydraloop.schema.json"].filter((p) => !files.includes(p))
outside.forEach((p) => console.log("outside: " + p))
missing.forEach((p) => console.log("missing: " + p))
console.log(files.length + " files, " + outside.length + " outside, " + missing.length + " missing")
process.exit(outside.length + missing.length > 0 ? 1 : 0)' "$tmp/pack.json"; echo "exit=$?"
  rm -rf "$tmp"
)

item7() (
  tmp=$(mktemp -d); mkdir "$tmp/bin" "$tmp/t"
  st > "$tmp/status-before"
  copy "$tmp/repo"
  node -e '
const fs = require("node:fs"), f = process.argv[1]
const p = JSON.parse(fs.readFileSync(f, "utf8"))
p.files.push("scripts/")
fs.writeFileSync(f, JSON.stringify(p, null, 2) + "\n")' "$tmp/repo/package.json"
  real=$(command -v npm)
  printf '#!/bin/sh\necho "$*" >> "%s/npm-calls.log"\nexec "%s" "$@"\n' "$tmp" "$real" > "$tmp/bin/npm"
  chmod +x "$tmp/bin/npm"
  (cd "$tmp/repo" && PATH="$tmp/bin:$PATH" TMPDIR="$tmp/t" NODE_DISABLE_COMPILE_CACHE=1 sh scripts/pack-check.sh > "$tmp/out" 2> "$tmp/err"); echo "exit=$?"
  echo "--- stderr tail"; tail -n 4 "$tmp/err"
  echo "allowed-list line: $(grep -cx 'pack:check: files outside the allowed list:' "$tmp/err")"
  echo "scripts/pack-check.sh line: $(grep -cx 'scripts/pack-check.sh' "$tmp/err")"
  echo "--- npm calls"; cat "$tmp/npm-calls.log"
  echo "install calls: $(grep -cE '^(install|i|add|ci)( |$)' "$tmp/npm-calls.log")"
  echo "TMPDIR entries: $(ls -A "$tmp/t" | wc -l)"
  st > "$tmp/status-after"; diff "$tmp/status-before" "$tmp/status-after"; echo "status-diff=$?"
  rm -rf "$tmp"
)

item8() (
  tmp=$(mktemp -d)
  copy "$tmp/repo"
  cd "$tmp/repo" || exit 1
  npm run build > /dev/null
  echo 'stale' > dist/stale-hl111.js
  npm pack --dry-run --json 2> /dev/null > "$tmp/pack.json"
  node -e '
const files = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))[0].files.map((f) => f.path)
console.log("stale in list: " + files.includes("dist/stale-hl111.js"))
console.log("main in list: " + files.includes("dist/cli/main.js"))' "$tmp/pack.json"
  test -e dist/stale-hl111.js; echo "stale-on-disk=$?"
  cd "$root"; rm -rf "$tmp"
)

item9() (
  grep -rn "publish" package.json scripts/; echo "exit=$?"
  echo "scripts naming publish: $(node -e 'const s = require("./package.json").scripts; console.log(Object.keys(s).filter((k) => /publish/.test(k + " " + s[k])).length)')"
)

item10() (
  echo "pack:check row: $(grep -c '^| `npm run pack:check` |' CONTRIBUTING.md)"
  echo "prepack row: $(grep -cE '^\| [^|]*prepack[^|]*\|' CONTRIBUTING.md)"
  echo "in Scripts section: $(sed -n '/^## Scripts/,/^## [^S]/p' CONTRIBUTING.md | grep -cE '^\| (`npm run pack:check`|`prepack`) \|')"
)

item11() (
  for c in lint typecheck test build; do npm run "$c" > "/tmp/hl111-$c.log" 2>&1; echo "npm run $c: exit=$?"; done
  grep -E 'Test Files|Tests ' /tmp/hl111-test.log | sed 's/\x1b\[[0-9;]*m//g'
  rm -f /tmp/hl111-*.log
  (cd planning && npm ci --no-audit --no-fund > /dev/null 2>&1 && npm run check 2>&1 | tail -n 1); echo "planning: exit=$?"
)

item12() (
  tmp=$(mktemp -d)
  git fetch -q origin main
  git diff --name-status origin/main...HEAD
  git diff --name-only origin/main...HEAD | grep -vE '^(package\.json|LICENSE|scripts/pack-check\.sh|tsconfig\.json|CONTRIBUTING\.md|test/.+|\.hydraloop/specs/HL-111/.+|\.hydraloop/memory/.+)$'; echo "outside=$?"
  git diff --name-only origin/main...HEAD | grep '^\.hydraloop/memory/archive/'; echo "archive=$?"
  echo "test paths not added: $(git diff --name-status origin/main...HEAD | awk '$2 ~ /^test\// && $1 != "A"' | wc -l)"
  git diff --quiet origin/main...HEAD -- package-lock.json; echo "lock=$?"
  echo "uncommitted outside evidence: $(st | wc -l)"
  echo "--- package.json changed lines"
  git diff -U0 origin/main...HEAD -- package.json | grep -E '^[-+]' | grep -vE '^(\+\+\+|---) '
  git diff -U0 origin/main...HEAD -- package.json | grep -E '^[-+]' | grep -vE '^(\+\+\+|---) ' \
    | grep -vE '^[-+] *("(dist/|runbook/|schema/|README\.md|LICENSE)",?|"prepack": "npm run clean && npm run build",?|"pack:check": "sh scripts/pack-check\.sh",?)$'; echo "other-lines=$?"
  git show origin/main:package.json > "$tmp/pkg-main.json"
  node -e '
const fs = require("node:fs")
const [a, b] = process.argv.slice(1).map((f) => JSON.parse(fs.readFileSync(f, "utf8")))
const strip = (p) => { const c = structuredClone(p); delete c.files; delete c.scripts.prepack; delete c.scripts["pack:check"]; return c }
const same = JSON.stringify(strip(a)) === JSON.stringify(strip(b))
const added = ["prepack", "pack:check"].every((k) => !(k in a.scripts) && k in b.scripts)
console.log("other fields same: " + same + ", scripts added: " + added)
process.exit(same && added ? 0 : 1)' "$tmp/pkg-main.json" package.json; echo "exit=$?"
  echo "--- tsconfig.json changed lines"
  git diff -U0 origin/main...HEAD -- tsconfig.json | grep -E '^[-+]' | grep -vE '^(\+\+\+|---) '
  echo "other tsconfig lines: $(git diff -U0 origin/main...HEAD -- tsconfig.json | grep -E '^[-+]' | grep -vE '^(\+\+\+|---) ' | grep -vcE '^\+ *"inlineSources": true,?$')"
  rm -rf "$tmp"
)

item13() (
  tmp=$(mktemp -d)
  st > "$tmp/status-before"
  copy "$tmp/repo"
  sed -i "s/^  return version\$/  return '9.9.9-wrong'/" "$tmp/repo/src/cli/version.ts"
  echo "edit landed: $(grep -c "9.9.9-wrong" "$tmp/repo/src/cli/version.ts")"
  v=$(node -p 'require(process.argv[1]).version' "$tmp/repo/package.json")
  (cd "$tmp/repo" && sh scripts/pack-check.sh > "$tmp/out" 2> "$tmp/err"); echo "exit=$?"
  echo "--- stderr tail"; tail -n 2 "$tmp/err"
  echo "lines with both versions: $(grep -F '9.9.9-wrong' "$tmp/err" | grep -cF "$v")"
  st > "$tmp/status-after"; diff "$tmp/status-before" "$tmp/status-after"; echo "status-diff=$?"
  rm -rf "$tmp"
)

run() { local f="$ev/$2"; { echo "\$ HL-111 proof $1 at $(git rev-parse --short HEAD), $(date -u +%Y-%m-%dT%H:%M:%SZ)"; "$1"; } > "$f" 2>&1; echo "== $2"; tail -n 3 "$f"; }
only="${1:-}"
for pair in item1:1-command.txt item2_4:2-test.txt item5:5-command.txt item6:6-command.txt item7:7-command.txt \
  item8:8-command.txt item9:9-command.txt item10:10-command.txt item11:11-command.txt item13:13-command.txt item12:12-command.txt; do
  fn=${pair%%:*}; file=${pair#*:}
  if [ -z "$only" ] || [ "$only" = "$fn" ]; then run "$fn" "$file"; fi
done
