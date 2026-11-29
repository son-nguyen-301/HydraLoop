#!/usr/bin/env bash
# Proofs for HL-110. Usage: proofs.sh <item> [base]
# Items: 1 2 3 3land 4 5 7 8 9. Base defaults to origin/main.
# Prints PASS or FAIL lines and exits non-zero on any fail.
set -u
cd "$(git rev-parse --show-toplevel)"
BASE="${2:-origin/main}"
D=.hydraloop/specs/HL-110/decisions.md
fail=0
ok() { echo "PASS: $*"; }
bad() { echo "FAIL: $*"; fail=1; }

section() { # file heading -> section text, heading line to before next "## " line
  awk -v h="$2" '$0 == h { f = 1; print; next } f && /^## / { exit } f { print }' "$1"
}

case "$1" in
1)
  n=$(grep -c '^| D-' .hydraloop/DECISIONS.md)
  echo "grep -c '^| D-' .hydraloop/DECISIONS.md -> $n"
  [ "$n" -ge 15 ] && ok "15 or more rows" || bad "fewer than 15 rows"
  nums=$(grep -o '^| D-[0-9]*' .hydraloop/DECISIONS.md | sed 's/^| D-//' | tr '\n' ' ')
  want=$(seq -f '%03g' 1 35 | tr '\n' ' ')
  [ "$nums" = "$want" ] && ok "D-001 to D-035, each once, in order" || bad "numbers: $nums"
  ;;
2)
  removed=$(git diff "$BASE" -- .hydraloop/DECISIONS.md | grep -v '^---' | grep -c '^-')
  added=$(git diff "$BASE" -- .hydraloop/DECISIONS.md | grep '^+[^+]' | grep -o '^+| D-[0-9]*' | sed 's/^+| D-//' | tr '\n' ' ')
  nadd=$(git diff "$BASE" -- .hydraloop/DECISIONS.md | grep -v '^+++' | grep -c '^+')
  echo "removed lines: $removed; added lines: $nadd; added rows: $added"
  [ "$nadd" -eq 13 ] && ok "13 added lines" || bad "$nadd added lines (want 13)"
  [ "$removed" -eq 0 ] && ok "no removed line" || bad "$removed removed lines"
  [ "$added" = "$(seq -f '%03g' 23 35 | tr '\n' ' ')" ] && ok "added rows are D-023 to D-035" || bad "added rows: $added"
  ;;
3|3land)
  node - "$D" "$1" <<'JS' || fail=1
const fs = require('node:fs')
const [file, mode] = process.argv.slice(2)
const cells = (l) => l.split(' | ').map((c) => c.replace(/^\| /, '').replace(/ \|$/, ''))
const drafts = fs.readFileSync(file, 'utf8').split('\n').filter((l) => /^\| 20\d\d-/.test(l)).map(cells)
const want = [
  ['TypeScript on Node 20', /TypeScript package.*Node 20/],
  ['global config for local runs only', /for local runs only/],
  ['the .hydraloop/ folder', /one folder, `\.hydraloop\/`/],
  ['cross-agent review', /reviewer may be a different agent than the builder/],
  ['own memory', /HydraLoop has its own memory/],
  ['design approval', /An approver .* approves every UI design and every design that changes a row/],
  ['no scouting', /does not scout for new work/],
  ['no queue file', /^There is no queue file\./],
  ['no STATUS.md', /^There is no STATUS\.md\./],
  ['per-repo principles', /Each repo has its own principles/],
  ['checking results', /done only when every acceptance item has passing evidence/],
  ['model routing', /core picks the model for each step/],
]
let bad = 0
const say = (okay, msg) => { console.log(`${okay ? 'PASS' : 'FAIL'}: ${msg}`); if (!okay) bad = 1 }
say(drafts.length === 13, `decisions.md has ${drafts.length} draft rows (want 13)`)
want.forEach(([name, re], i) => {
  const r = drafts[i] || []
  say(r[0] === '2026-11-27', `row ${i + 1} date ${r[0]}`)
  say(re.test(r[1] || ''), `row ${i + 1} is ${name}`)
})
drafts.forEach((r, i) => say(r.length === 4 && r[2].trim().length > 20 && r[3] === '—', `row ${i + 1} has a Why and Replaces —`))
if (mode === '3land') {
  const rows = fs.readFileSync('.hydraloop/DECISIONS.md', 'utf8').split('\n').filter((l) => /^\| D-0(2[3-9]|3[0-5]) \|/.test(l)).map(cells)
  say(rows.length === 13, `DECISIONS.md has ${rows.length} rows D-023 to D-035`)
  drafts.forEach((d, i) => {
    const r = rows[i] || []
    const n = `D-0${23 + i}`
    say(r[0] === n && r[1] === d[0] && r[2] === d[1] && r[3] === d[2] && r[4] === d[3], `${n} matches draft ${i + 1}`)
  })
}
process.exit(bad)
JS
  ;;
4)
  [ -f AGENTS.md ] || { bad "AGENTS.md does not exist"; exit 1; }
  for h in '## Hard rules' '## Who may merge'; do
    a=$(section CLAUDE.md "$h")
    [ -n "$a" ] || bad "CLAUDE.md has no '$h' section"
    if [ -n "$a" ] && diff <(section CLAUDE.md "$h") <(section AGENTS.md "$h") >/dev/null; then ok "'$h' is the same in both files, byte for byte ($(section CLAUDE.md "$h" | wc -l) lines)"
    else bad "'$h' differs"; diff <(section CLAUDE.md "$h") <(section AGENTS.md "$h"); fi
  done
  ;;
5)
  [ -f AGENTS.md ] || { bad "AGENTS.md does not exist"; exit 1; }
  first=$(grep -n -x -m1 -e '## Hard rules' -e '## Who may merge' AGENTS.md | cut -d: -f1)
  [ -n "$first" ] || { bad "AGENTS.md has no copied section"; exit 1; }
  src=$(head -n "$((first - 1))" AGENTS.md | grep -n '`CLAUDE.md` is the source' | head -1)
  [ -n "$src" ] && ok "source line before line $first: $src" || bad "no line naming CLAUDE.md as the source before line $first"
  if node -e "const t=require('fs').readFileSync('AGENTS.md','utf8');const m=t.match(/\\p{Extended_Pictographic}/gu);if(m){console.log(m.join(' '));process.exit(1)}"; then ok "no emoji in AGENTS.md"; else bad "emoji in AGENTS.md"; fi
  ;;
7)
  if grep -n 'HL-110' docs/architecture.md; then bad "docs/architecture.md still names HL-110"; else ok "docs/architecture.md no longer names HL-110"; fi
  q=$(grep -n '^| D-[0-9]* | .* | There is no queue file\.' .hydraloop/DECISIONS.md | grep -o 'D-[0-9]*' | head -1)
  s=$(grep -n '^| D-[0-9]* | .* | There is no STATUS\.md\.' .hydraloop/DECISIONS.md | grep -o 'D-[0-9]*' | head -1)
  echo "no queue file: $q; no STATUS.md: $s"
  l81=$(sed -n 81p docs/architecture.md); l90=$(sed -n 90p docs/architecture.md)
  echo "line 81: $l81"; echo "line 90: $l90"
  [ -n "$q" ] && [ -n "$s" ] && echo "$l81" | grep -q "$q" && echo "$l81" | grep -q "$s" && ok "line 81 names $q and $s" || bad "line 81 does not name both D-numbers"
  [ -n "$q" ] && [ -n "$s" ] && echo "$l90" | grep -q "$q" && echo "$l90" | grep -q "$s" && ok "line 90 names $q and $s" || bad "line 90 does not name both D-numbers"
  if sed -n '81p;90p' docs/architecture.md | grep -qi 'planned'; then bad "lines 81 or 90 still say planned"; else ok "lines 81 and 90 do not say planned"; fi
  if sed -n '81p;90p' docs/architecture.md | grep -qi 'only the first'; then bad "line 81 still says only the first is in force"; else ok "lines 81 and 90 do not say only the first is in force"; fi
  ;;
8)
  for c in "npm run lint" "npm run typecheck" "npm test" "npm run build"; do
    out=$($c 2>&1); rc=$?
    echo "$out" | tail -4
    [ $rc -eq 0 ] && ok "$c" || bad "$c (exit $rc)"
  done
  out=$(cd planning && npm ci --silent 2>&1 && npm run check 2>&1); rc=$?
  echo "$out" | tail -3
  [ $rc -eq 0 ] && ok "cd planning && npm ci && npm run check" || bad "planning check (exit $rc)"
  ;;
9)
  files=$(git diff --name-only "$BASE"...HEAD)
  echo "$files"
  extra=$(echo "$files" | grep -v -x -e 'AGENTS.md' -e 'test/docs/agent-files.test.ts' -e '.hydraloop/DECISIONS.md' -e 'docs/architecture.md' | grep -v -e '^\.hydraloop/specs/HL-110/' | grep -v -e '^\.hydraloop/memory/' ; echo "$files" | grep '^\.hydraloop/memory/archive/')
  [ -z "$extra" ] && ok "diff touches only the allowed files" || bad "other files: $extra"
  ;;
*) echo "usage: proofs.sh <1|2|3|3land|4|5|7|8|9> [base]"; exit 2 ;;
esac
exit $fail
