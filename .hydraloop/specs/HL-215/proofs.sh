#!/bin/sh
# Runs every HL-215 proof and writes one evidence file per item. Run from the repo root
# after npm ci and npm run build. Uses no network: git pushes go to a local bare remote.
set -u
E=.hydraloop/specs/HL-215/evidence
mkdir -p "$E"

for n in 1 2 3 4 5 6 7 8 9 10; do
  npx vitest run test/cli/push.test.ts -t "item $n:" --reporter=verbose >"$E/$n-test.raw" 2>&1
  echo "exit $?" >>"$E/$n-test.raw"
  grep -E "✓|✗|×|Tests |^exit " "$E/$n-test.raw" | grep -v "↓" | sed 's/ [0-9]*ms$//' >"$E/$n-test.txt"
  rm "$E/$n-test.raw"
done

npx vitest run test/cli/push-runner.test.ts --reporter=verbose 2>&1 | grep -E "✓|✗|×|Tests " | sed 's/ [0-9]*ms$//' >>"$E/8-test.txt"

# Item 11: run the built CLI in a temp repo with a local bare remote.
T=$(mktemp -d)
ROOT=$(pwd)
{
  export HOME="$T/home" GIT_CONFIG_NOSYSTEM=1 CLAUDE_CODE_REMOTE=true
  mkdir -p "$HOME"
  git init -q --bare -b main "$T/remote.git"
  git init -q -b main "$T/work"
  cd "$T/work"
  git config user.name t && git config user.email t@example.com
  printf 'repo: a/b\nowner: a\nid: HL\n' >hydraloop.yaml
  git add . && git commit -qm one
  git remote add origin "$T/remote.git"
  echo "\$ hydraloop push   (on main)"
  node "$ROOT/dist/cli/main.js" push; echo "exit $?"
  echo "remote main: $(git --git-dir="$T/remote.git" rev-parse --verify -q refs/heads/main || echo none)"
  git checkout -q -b hl/1-a
  echo "\$ hydraloop push   (on hl/1-a)"
  node "$ROOT/dist/cli/main.js" push; echo "exit $?"
  echo "remote hl/1-a == local HEAD: $([ "$(git --git-dir="$T/remote.git" rev-parse refs/heads/hl/1-a)" = "$(git rev-parse HEAD)" ] && echo yes || echo no)"
  echo "upstream: $(git rev-parse --abbrev-ref '@{u}')"
  echo "\$ hydraloop push --branch hl/a:main"
  node "$ROOT/dist/cli/main.js" push --branch hl/a:main; echo "exit $?"
  git tag hl/1-t
  echo "\$ hydraloop push --branch hl/1-t   (a tag, no branch)"
  node "$ROOT/dist/cli/main.js" push --branch hl/1-t; echo "exit $?"
  echo "remote refs: $(git --git-dir="$T/remote.git" for-each-ref --format='%(refname)' | tr '\n' ' ')"
  echo "\$ hydraloop --json push"
  node "$ROOT/dist/cli/main.js" --json push; echo "exit $?"
} >"$ROOT/$E/11-run.txt" 2>&1
cd "$ROOT"
rm -rf "$T"

{
  grep -n "hydraloop push\|push\`" docs/architecture.md
} >"$E/12-command.txt" 2>&1

{
  for c in "npm run lint" "npm run typecheck" "npm test" "npm run build"; do
    echo "\$ $c"; sh -c "$c" >/tmp/hl215-check.log 2>&1; r=$?
    grep -E "Tests |Test Files|problem" /tmp/hl215-check.log; echo "exit $r"
  done
  echo "\$ cd planning && npm ci && npm run check"
  (cd planning && npm ci >/dev/null 2>&1 && npm run check 2>&1 | tail -1); echo "exit $?"
  rm -f /tmp/hl215-check.log
} >"$E/13-command.txt" 2>&1

{
  echo "\$ git diff --name-status origin/main...HEAD"
  git diff --name-status origin/main...HEAD
  echo "\$ files outside the allowed list:"
  git diff --name-status origin/main...HEAD | awk '
    $2=="src/cli/commands/push.ts" && $1=="A" {next}
    $2=="src/cli/commands.ts" || $2=="docs/architecture.md" {next}
    $2 ~ /^test\// && $1=="A" {next}
    $2 ~ /^\.hydraloop\/specs\/HL-215\// {next}
    $2 ~ /^\.hydraloop\/memory\// && $2 !~ /archive\// {next}
    {print}'
  echo "(end)"
  echo "\$ approved test hash"
  echo "tests.md: $(grep -o '[0-9a-f]\{40\}' .hydraloop/specs/HL-215/tests.md | tail -1)"
  echo "now:      $(git hash-object test/cli/push.test.ts)"
} >"$E/14-command.txt" 2>&1
