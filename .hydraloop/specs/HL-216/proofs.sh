#!/bin/sh
# Runs every HL-216 proof from the worktree root and writes the evidence files.
set -u
W=$PWD
E=$W/.hydraloop/specs/HL-216/evidence
mkdir -p "$E"

t() { npx vitest run "$@" 2>&1 | grep -vE '^\s*$' | tail -6; }
t test/core/never/secrets.test.ts -t 'item 1' > "$E/01-test.txt"
t test/core/never/secrets.test.ts -t 'item 2' > "$E/02-test.txt"
t test/core/never/secrets.test.ts -t 'item 3' > "$E/03-test.txt"
t test/core/never/secrets.test.ts -t 'item 4' > "$E/04-test.txt"
t test/core/never/secrets.test.ts -t 'item 5' > "$E/05-test.txt"
t test/core/never/secrets.test.ts -t 'item 6' > "$E/06-test.txt"
t test/core/never/secrets.test.ts -t 'item 7' > "$E/07-test.txt"
t test/cli/push-secrets.test.ts -t 'item 8' > "$E/08-test.txt"
t test/cli/push-secrets.test.ts -t 'item 9' > "$E/09-test.txt"
t test/core/never/secrets.test.ts -t 'item 10' > "$E/10-test.txt"
t test/cli/push.test.ts test/cli/push-runner.test.ts > "$E/11-test.txt"
t test/core/never/secrets-review.test.ts test/cli/push-review.test.ts > "$E/17-test.txt"

# Item 12: the built CLI in a temp repo with a local bare remote.
npm run build > /dev/null 2>&1
ROOT=$(mktemp -d)
CLI="$PWD/dist/cli/main.js"
{
  export HOME="$ROOT/home" GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 CLAUDE_CODE_REMOTE=true HYDRALOOP_HOME="$ROOT/hydra"
  mkdir -p "$HOME" "$HYDRALOOP_HOME"
  git init -q --bare --initial-branch=main "$ROOT/remote.git"
  git clone -q "$ROOT/remote.git" "$ROOT/work" 2>/dev/null
  cd "$ROOT/work"
  git config user.name t; git config user.email t@example.invalid; git config commit.gpgsign false
  git symbolic-ref HEAD refs/heads/main
  printf 'repo: acme/widgets\nowner: acme\nid: HL\n' > hydraloop.yaml
  git add . && git commit -qm first && git push -q origin main
  git checkout -qb hl/1-bad
  # The token is built here, so this script holds no token shape.
  printf 'GITHUB_TOKEN=%s_%s\n' ghp aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1dF3gH5 > .env
  git add .env && git commit -qm token
  echo '$ hydraloop push   (on hl/1-bad, adds .env with a token)'
  node "$CLI" push; echo "exit $?"
  git checkout -q main && git checkout -qb hl/1-a
  echo 'GITHUB_TOKEN=your-token-here' > .env.example
  git add . && git commit -qm clean
  echo '$ hydraloop push   (on hl/1-a, adds a placeholder)'
  node "$CLI" push; echo "exit $?"
  echo '$ git ls-remote --heads origin'
  git ls-remote --heads origin | sed 's/^[0-9a-f]*\t//'
} > "$E/12-run.txt" 2>&1
cd "$W"
rm -rf "$ROOT"

# Item 13: the scan finds nothing in this repo (every tracked line counts as added).
EMPTY=$(git hash-object -t tree /dev/null)
git -c core.quotePath=true diff --no-color --no-ext-diff --no-textconv --no-relative -M -U0 --src-prefix=a/ --dst-prefix=b/ "$EMPTY" HEAD -- > "${TMPDIR:-/tmp}/hl216.diff"
node --input-type=module -e "
import { readFileSync } from 'node:fs'
import { scanSecrets, addedLines } from './dist/core/index.js'
const files = addedLines(readFileSync(process.argv[1], 'utf8'))
const lines = files.reduce((n, f) => n + f.lines.length, 0)
const found = scanSecrets(files)
console.log('files', files.length, 'added lines', lines, 'findings', found.length)
for (const f of found) console.log(f.path, f.line, f.kind)
" "${TMPDIR:-/tmp}/hl216.diff" > "$E/13-command.txt" 2>&1
rm -f "${TMPDIR:-/tmp}/hl216.diff"

# Item 14: the docs.
grep -no 'src/core/never/secrets.ts\|a branch whose diff against .origin/<base>. adds a line or a file name that looks like a real token' docs/architecture.md > "$E/14-command.txt"

# Item 15: the checks.
{
  for c in lint typecheck test build; do
    npm run "$c" > /tmp/hl216-check.txt 2>&1; echo "npm run $c: exit $?"
    [ "$c" = test ] && grep -E 'Test Files|Tests ' /tmp/hl216-check.txt
  done
  (cd planning && npm ci > /dev/null 2>&1 && npm run check > /tmp/hl216-check.txt 2>&1; echo "cd planning && npm ci && npm run check: exit $?"; tail -1 /tmp/hl216-check.txt)
  rm -f /tmp/hl216-check.txt
} > "$E/15-command.txt"

# Item 16: the diff scope.
git fetch -q origin main
git diff --name-status origin/main...HEAD > "$E/16-command.txt"
