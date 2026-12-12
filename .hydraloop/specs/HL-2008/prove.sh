#!/usr/bin/env bash
# HL-2008 proofs for spec items 1, 2, 3, 5 and 6. Item 4 (lint, typecheck, test,
# build, planning check) is the plain npm checks; the builder runs those.
# Usage: bash prove.sh [worktree]. Prints one line per item and exits 1 if any fails.
set -u

ROOT=$(cd "${1:-.}" && pwd)
DOC="$ROOT/CONTRIBUTING.md"
REAL="$ROOT/src/cli/commands.ts"
WORK=$(mktemp -d)
FAILED=0

cleanup() {
  rm -rf "$WORK"
}
trap cleanup EXIT

pass() {
  echo "item $1: pass"
}

fail() {
  echo "item $1: fail: $2"
  FAILED=1
}

# The "## Add a command" section, up to the next "## " heading.
awk '/^## Add a command$/ { on = 1; print; next } on && /^## / { exit } on { print }' "$DOC" >"$WORK/section.md"

# Each ```ts block in the section goes to blocks/N.ts.
mkdir -p "$WORK/blocks"
awk -v dir="$WORK/blocks" '
  /^```ts$/ { n += 1; on = 1; file = dir "/" n ".ts"; printf "" > file; next }
  on && /^```$/ { on = 0; close(file); next }
  on { print >> file }
' "$WORK/section.md"

# find_block <fixed line>: the first block that holds the line exactly.
find_block() {
  local f
  for f in "$WORK"/blocks/*.ts; do
    [ -e "$f" ] || continue
    if grep -qxF -- "$1" "$f"; then
      echo "$f"
      return 0
    fi
  done
  return 1
}

HELLO_BLOCK=$(find_block '// The hello command: greets a name.' || true)
REGISTER_BLOCK=$(find_block '// The built-in commands.' || true)
TEST_BLOCK=''
for f in "$WORK"/blocks/*.ts; do
  [ -e "$f" ] || continue
  if grep -qxF "import { defaultRegistry } from '../../src/cli/commands.js'" "$f" &&
    grep -qxF "describe('hello', () => {" "$f"; then
    TEST_BLOCK=$f
    break
  fi
done

# ---- Item 1: the doc's hello example works on the real code. ----
item1() {
  if [ -z "$HELLO_BLOCK" ] || [ -z "$REGISTER_BLOCK" ] || [ -z "$TEST_BLOCK" ]; then
    fail 1 "missing a code block (hello='$HELLO_BLOCK' register='$REGISTER_BLOCK' test='$TEST_BLOCK')"
    return
  fi
  local copy="$WORK/copy" why=''
  mkdir -p "$copy"
  tar -C "$ROOT" --exclude=./node_modules --exclude=./dist --exclude=./.git \
    --exclude=./planning/node_modules -cf - . | tar -C "$copy" -xf -
  ln -s "$ROOT/node_modules" "$copy/node_modules"
  cp "$HELLO_BLOCK" "$copy/src/cli/hello.ts"
  cp "$REGISTER_BLOCK" "$copy/src/cli/commands.ts"
  mkdir -p "$copy/test/cli"
  cp "$TEST_BLOCK" "$copy/test/cli/hello.test.ts"

  if ! (cd "$copy" && npm run typecheck) >"$WORK/typecheck.log" 2>&1; then
    why="$why typecheck failed ($(grep -m1 'error TS' "$WORK/typecheck.log" | sed 's/^[[:space:]]*//'));"
  fi
  if ! (cd "$copy" && npx vitest run test/cli/hello.test.ts) >"$WORK/vitest.log" 2>&1; then
    why="$why vitest hello.test.ts failed;"
  fi
  if ! (cd "$copy" && npm run build) >"$WORK/build.log" 2>&1; then
    why="$why build failed;"
  else
    if ! (cd "$copy" && node dist/cli/main.js --help) >"$WORK/help.log" 2>&1; then
      why="$why --help exited non-zero;"
    fi
    local missing='' name
    # A command row in commander help: two spaces, the name, then a space or an option.
    for name in version config push hello; do
      if ! sed -n '/^Commands:/,$p' "$WORK/help.log" | grep -qE "^  $name( |\$)"; then
        missing="$missing $name"
      fi
    done
    if [ -n "$missing" ]; then
      why="$why --help does not list:$missing;"
    fi
  fi
  if [ -z "$why" ]; then
    pass 1
  else
    fail 1 "${why# }"
  fi
}

# ---- Item 2: the register block is src/cli/commands.ts plus the hello lines. ----
# Rule: split each file at the "export function defaultRegistry(" line.
# Head: the doc's non-blank lines up to and including that line, less the one
# hello import line, equal the real file's non-blank head lines, in order.
# Body: the lines after it, joined, with all whitespace removed and ",)" made
# ")" (Prettier drops the trailing comma when the chain wraps). The doc body
# equals the real body with ".register(helloCommand)" put before the last "}".
item2() {
  if [ -z "$REGISTER_BLOCK" ]; then
    fail 2 "no code block starts with '// The built-in commands.'"
    return
  fi
  local import="import { helloCommand } from './hello.js'"
  local sig='^export function defaultRegistry[(]'
  local doc="$REGISTER_BLOCK"
  if ! grep -qE "$sig" "$doc"; then
    fail 2 "the register block has no 'export function defaultRegistry(' line"
    return
  fi
  local count
  count=$(grep -cxF -- "$import" "$doc")
  if [ "$count" != 1 ]; then
    fail 2 "the hello import line is there $count times, not once"
    return
  fi
  head_of() { awk -v sig="$sig" 'NF { print } $0 ~ sig { exit }' "$1"; }
  body_of() { awk -v sig="$sig" 'on { print } $0 ~ sig { on = 1 }' "$1" | tr -d ' \t\n' | sed 's/,)/)/g'; }
  head_of "$REAL" >"$WORK/real-head"
  head_of "$doc" | grep -vxF -- "$import" >"$WORK/doc-head"
  if ! diff -u "$WORK/real-head" "$WORK/doc-head" >"$WORK/head.diff"; then
    fail 2 "the lines up to defaultRegistry differ from src/cli/commands.ts: $(grep -E '^[-+][^-+]' "$WORK/head.diff" | head -3 | tr '\n' '|')"
    return
  fi
  local real_body doc_body want
  real_body=$(body_of "$REAL")
  doc_body=$(body_of "$doc")
  want="${real_body%\}}.register(helloCommand)}"
  if [ "$doc_body" != "$want" ]; then
    fail 2 "the defaultRegistry body is not the real body plus .register(helloCommand): got '$doc_body', want '$want'"
    return
  fi
  pass 2
}

# ---- Item 3: names in "Add a command", and the old signature is gone. ----
item3() {
  local why=''
  grep -qF '`Registry.group`' "$WORK/section.md" || why="$why no \`Registry.group\` in the section;"
  grep -qF '`config check`' "$WORK/section.md" || why="$why no \`config check\` in the section;"
  grep -qF '`registerConfigCommands`' "$WORK/section.md" || why="$why no \`registerConfigCommands\` in the section;"
  grep -qE '(^|[^A-Za-z0-9-])D-036([^0-9]|$)' "$WORK/section.md" || why="$why no D-036 in the section;"
  if grep -qF 'export function defaultRegistry(): Registry' "$DOC"; then
    why="$why the file still holds 'export function defaultRegistry(): Registry';"
  fi
  if [ -z "$why" ]; then
    pass 3
  else
    fail 3 "${why# }"
  fi
}

# ---- Item 5: the diff touches only the allowed paths. ----
item5() {
  local files bad='' path
  if ! files=$(git -C "$ROOT" diff --name-only origin/main...HEAD 2>"$WORK/git.err"); then
    fail 5 "git diff failed: $(head -1 "$WORK/git.err")"
    return
  fi
  while IFS= read -r path; do
    [ -n "$path" ] || continue
    case "$path" in
      .hydraloop/memory/archive/*) bad="$bad $path" ;;
      CONTRIBUTING.md | .hydraloop/specs/HL-2008/* | .hydraloop/memory/*) ;;
      *) bad="$bad $path" ;;
    esac
  done <<<"$files"
  if [ -n "$bad" ]; then
    fail 5 "paths out of scope:$bad"
  else
    pass 5
  fi
}

# ---- Item 6: the register block is what Prettier gives for it. ----
# Rule: run Prettier from the worktree root, so it reads the repo's config, on
# the block as cut out (each line ends in a newline), and compare the bytes.
item6() {
  if [ -z "$REGISTER_BLOCK" ]; then
    fail 6 "no code block starts with '// The built-in commands.'"
    return
  fi
  if ! (cd "$ROOT" && npx prettier --stdin-filepath commands.ts) <"$REGISTER_BLOCK" >"$WORK/pretty.ts" 2>"$WORK/pretty.err"; then
    fail 6 "prettier failed: $(head -1 "$WORK/pretty.err")"
    return
  fi
  if ! cmp -s "$REGISTER_BLOCK" "$WORK/pretty.ts"; then
    diff -u "$REGISTER_BLOCK" "$WORK/pretty.ts" >"$WORK/pretty.diff"
    fail 6 "the register block is not Prettier output: $(grep -E '^[-+][^-+]' "$WORK/pretty.diff" | head -3 | tr '\n' '|')"
    return
  fi
  pass 6
}

item1
item2
item3
item5
item6
exit "$FAILED"
