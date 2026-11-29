#!/usr/bin/env bash
# Proves the HL-109 checks can pass and can fail. Run from anywhere:
#   bash .hydraloop/specs/HL-109/selftest.sh
# Writes good and bad inputs to a temp folder (never the worktree), runs proofs.sh on each
# through its overrides (DOC, README_FILE, README_DIFF, NAMES) with ONLY set to one item,
# and checks the item line. Prints one line per case: OK or WRONG. Exits 1 on any WRONG.
# Item 5 runs once, with a stub npm that exits 1, to show a failing script fails it.

set -u

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
PROOFS="$HERE/proofs.sh"
T="$(mktemp -d "${TMPDIR:-/tmp}/hl109-selftest.XXXXXX")" || exit 1
trap 'rm -rf "$T"' EXIT
trap 'exit 130' INT TERM
WRONG=0
# Evidence is not set here: proofs.sh must send override runs to its own temp folder.
# A listing of evidence/ with sizes and mtimes, taken before and after the cases, shows
# that no case wrote there, also when evidence/ is already there after the build.
ev_list() {
  if [ -d "$HERE/evidence" ]; then find "$HERE/evidence" -printf '%P %s %T@\n' | sort; else echo none; fi
}
EV_BEFORE="$(ev_list)"

# expect <name> <item> <PASS|FAIL> <text the line must hold> [VAR=value ...]
expect() {
  local name="$1" item="$2" want="$3" text="$4"; shift 4
  local line
  line="$(env "$@" ONLY="$item" bash "$PROOFS" 2>&1 | grep "^item $item: ")"
  if [[ "$line" == "item $item: $want"* && "$line" == *"$text"* ]]; then
    echo "case $name: OK ($line)"
  else
    echo "case $name: WRONG - wanted $want with \"$text\", got: ${line:-no item line}"
    WRONG=1
  fi
}

# ---- Items 2 and 3: a good doc, then one fault per copy ----

cat >"$T/good.md" <<'EOF'
# HydraLoop architecture

How the parts fit. See the [README](../README.md) and [CONTRIBUTING](../CONTRIBUTING.md#tests).

## The split

The core does the fixed steps. The agent does the thinking steps (P-001).

## Core

The core lives in `src/core/`, with `src/core/errors.ts`. It does fixed steps only. It never calls a model.

## CLI and MCP server

The CLI and the MCP server are two front doors to the same core.

- CLI: `src/cli/`, the `hydraloop` command. Try `hydraloop version --json`.
- MCP server: `src/mcp/server.ts` is planned (E10).

## Adapters

Adapters live in `src/adapters/`, one per agent. Run `npm run lint` on branch `hl/109-architecture-doc`.

## Triggers

A trigger starts a run: `claude-routine`, `github-actions` or `local`. The `trigger` key is in `hydraloop.yaml`. See [LOOP.md](../.hydraloop/LOOP.md) and [the workflows](../.github/workflows/).

## State model

Live state is in GitHub. The repo keeps only `.hydraloop/DECISIONS.md`, specs in `.hydraloop/specs/<ID>/` and memory in `.hydraloop/memory/`.
EOF

# mk <name> <node expression on s>: a copy of good.md changed by one JS replace.
mk() {
  node -e "const fs=require('fs');let s=fs.readFileSync(process.argv[1],'utf8');s=$2;fs.writeFileSync(process.argv[2],s)" "$T/good.md" "$T/$1.md"
}
mk no-adapters "s.replace('## Adapters', '## Glue')"
mk no-github-actions "s.replace('\`github-actions\` or ', '')"
mk no-local "s.replace(' or \`local\`', '')"
mk local-run-only "s.replace(' or \`local\`', '').replace('The \`trigger\` key', 'A local run reads the global file. The \`trigger\` key')"
mk local-plain-sentence "s.replace('\`claude-routine\`, \`github-actions\` or \`local\`', 'claude-routine, github-actions or local')"
mk local-list-bold "s.replace('A trigger starts a run: \`claude-routine\`, \`github-actions\` or \`local\`.', 'A trigger starts a run:\n\n- claude-routine: a Claude routine.\n- github-actions: a workflow.\n- **local** (E13): the daemon.')"
mk local-list-word "s.replace('A trigger starts a run: \`claude-routine\`, \`github-actions\` or \`local\`.', 'A trigger starts a run:\n\n- claude-routine: a Claude routine.\n- github-actions: a workflow.\n- Local runs read the global file.')"
mk local-list "s.replace('A trigger starts a run: \`claude-routine\`, \`github-actions\` or \`local\`.', 'A trigger starts a run:\n\n- claude-routine: a Claude routine.\n- github-actions: a workflow.\n- local: the daemon.')"
mk agent-never-calls "s.replace(' It never calls a model.', '').replace('one per agent.', 'one per agent. The agent never calls a model.')"
mk home-path "s.replace('The \`trigger\` key', 'The global file \`~/.hydraloop/config.yaml\` is read on a local run only. The \`trigger\` key')"
mk home-path-no-tilde "s.replace('The \`trigger\` key', 'The global file \`.hydraloop/config.yaml\` is read on a local run only. The \`trigger\` key')"
mk no-memory "s.replace(' and memory in \`.hydraloop/memory/\`', '')"
mk no-keep "s.replace('The repo keeps only', 'The repo has')"
mk core-calls-model "s.replace('It never calls a model.', 'It calls a model.')"
mk no-front-doors "s.replace('The CLI and the MCP server are two front doors to the same core.', 'The CLI and the MCP server exist.')"
mk shared-heading "s.replace('## Core\n', '').replace('## Adapters', '## Core and adapters')"
mk empty-triggers "s.replace('## Triggers\n\n', '## Triggers\n\n## Names\n\n')"
mk broken-link "s.replace('[the workflows](../.github/workflows/)', '[the workflows](../.github/workflow/)')"
mk link-leaves-repo "s.replace('(../README.md)', '(../../README.md)')"
mk root-link "s.replace('(../README.md)', '(README.md)')"
mk missing-path "s.replace('Adapters live in \`src/adapters/\`', 'Adapters live in \`src/adapters/claude/\`')"
mk missing-path-planned "s.replace('Adapters live in \`src/adapters/\`', 'Adapters will live in \`src/adapters/claude/\` (not built yet)')"
mk missing-name "s.replace('\`hydraloop.yaml\`', '\`hydraloop.yml\`')"
mk heading-path "s.replace('## Core', '## Core (\`src/kore/\`)')"
mk emoji-rocket "s.replace('It never calls a model.', 'It never calls a model. \u{1F680}')"
mk emoji-check "s.replace('## State model', '## State model ✅')"
mk emoji-variation "s.replace('## The split', '## The split ❤️')"

expect good-doc 2 PASS "PASS" DOC="$T/good.md"
expect good-doc 3 PASS "PASS" DOC="$T/good.md"
expect no-adapters 2 FAIL "names the adapters" DOC="$T/no-adapters.md"
expect no-github-actions 2 FAIL "trigger github-actions" DOC="$T/no-github-actions.md"
expect no-local 2 FAIL "trigger local" DOC="$T/no-local.md"
expect local-run-only 2 FAIL "trigger local" DOC="$T/local-run-only.md"
expect local-plain-sentence 2 PASS "PASS" DOC="$T/local-plain-sentence.md"
expect local-list 2 PASS "PASS" DOC="$T/local-list.md"
expect local-list-bold 2 PASS "PASS" DOC="$T/local-list-bold.md"
expect local-list-word 2 FAIL "trigger local" DOC="$T/local-list-word.md"
expect agent-never-calls 2 FAIL "never calls a model" DOC="$T/agent-never-calls.md"
expect no-memory 2 FAIL "DECISIONS.md, specs and memory" DOC="$T/no-memory.md"
expect no-keep 2 FAIL "DECISIONS.md, specs and memory" DOC="$T/no-keep.md"
expect core-calls-model 2 FAIL "never calls a model" DOC="$T/core-calls-model.md"
expect no-front-doors 2 FAIL "two front doors" DOC="$T/no-front-doors.md"
expect shared-heading 2 FAIL "only CLI and MCP server may share" DOC="$T/shared-heading.md"
expect empty-triggers 2 FAIL "names the triggers" DOC="$T/empty-triggers.md"
expect broken-link 3 FAIL "the link ../.github/workflow/" DOC="$T/broken-link.md"
expect link-leaves-repo 3 FAIL "leaves the repo" DOC="$T/link-leaves-repo.md"
expect root-link 3 FAIL "repo path docs/README.md" DOC="$T/root-link.md"
expect missing-path 3 FAIL "src/adapters/claude/" DOC="$T/missing-path.md"
expect missing-path-planned 3 PASS "PASS" DOC="$T/missing-path-planned.md"
expect missing-name 3 FAIL "hydraloop.yml" DOC="$T/missing-name.md"
expect home-path 3 PASS "PASS" DOC="$T/home-path.md"
expect home-path-no-tilde 3 FAIL "the path \`.hydraloop/config.yaml\` is not in the tree" DOC="$T/home-path-no-tilde.md"
expect heading-path 3 FAIL "src/kore/" DOC="$T/heading-path.md"
expect emoji-rocket 3 FAIL "emoji U+1F680" DOC="$T/emoji-rocket.md"
expect emoji-check 3 FAIL "emoji U+2705" DOC="$T/emoji-check.md"
expect emoji-variation 3 FAIL "emoji U+2764" DOC="$T/emoji-variation.md"
expect no-doc 2 FAIL "not found" DOC="$T/none.md"

# ---- Item 4: README on the base with one added link line, then one fault per copy ----

git -C "$ROOT" show "origin/${BASE:-main}:README.md" >"$T/README.base.md"
readme() {
  node -e "const fs=require('fs');let s=fs.readFileSync(process.argv[1],'utf8');s=$2;fs.writeFileSync(process.argv[2],s)" "$T/README.base.md" "$T/README.$1.md"
  git diff --no-index --no-color "$T/README.base.md" "$T/README.$1.md" >"$T/README.$1.diff"
}
LINK='- Architecture: [docs/architecture.md](docs/architecture.md) says how the parts fit.\n'
readme good "s.replace(/(- Contributing:[^\n]*\n)/, '\$1$LINK')"
readme two-lines "s.replace(/(- Contributing:[^\n]*\n)/, '\$1$LINK- More.\n')"
readme link-blank "s.replace(/(- Contributing:[^\n]*\n)/, '\$1$LINK\n')"
readme link-two-blanks "s.replace(/(- Contributing:[^\n]*\n)/, '\$1$LINK\n\n')"
readme three-lines "s.replace(/(- Contributing:[^\n]*\n)/, '\$1$LINK- More.\n- Even more.\n')"
readme changed-line "s.replace(/(- Contributing:[^\n]*\n)/, '\$1$LINK').replace('HydraLoop is early.', 'HydraLoop is new.')"
readme removed-line "s.replace(/(- Contributing:[^\n]*\n)/, '$LINK')"
readme no-link "s.replace(/(- Contributing:[^\n]*\n)/, '\$1- Architecture: see the docs folder.\n')"
readme wrong-link "s.replace(/(- Contributing:[^\n]*\n)/, '\$1- Architecture: [docs](docs/architecture.mdx).\n')"
: >"$T/README.empty.diff"

expect readme-good 4 PASS "PASS" README_FILE="$T/README.good.md" README_DIFF="$T/README.good.diff"
expect readme-two-lines 4 FAIL "adds a line other than the one link line: \"- More.\"" README_FILE="$T/README.two-lines.md" README_DIFF="$T/README.two-lines.diff"
expect readme-link-blank 4 PASS "PASS" README_FILE="$T/README.link-blank.md" README_DIFF="$T/README.link-blank.diff"
expect readme-link-two-blanks 4 FAIL "adds 2 blank lines; at most 1" README_FILE="$T/README.link-two-blanks.md" README_DIFF="$T/README.link-two-blanks.diff"
expect readme-three-lines 4 FAIL "adds a line other than the one link line" README_FILE="$T/README.three-lines.md" README_DIFF="$T/README.three-lines.diff"
expect readme-changed-line 4 FAIL "removes or changes a line" README_FILE="$T/README.changed-line.md" README_DIFF="$T/README.changed-line.diff"
expect readme-removed-line 4 FAIL "removes or changes a line" README_FILE="$T/README.removed-line.md" README_DIFF="$T/README.removed-line.diff"
expect readme-no-link 4 FAIL "has no link to docs/architecture.md" README_FILE="$T/README.no-link.md" README_DIFF="$T/README.no-link.diff"
expect readme-wrong-link 4 FAIL "has no link to docs/architecture.md" README_FILE="$T/README.wrong-link.md" README_DIFF="$T/README.wrong-link.diff"
expect readme-unchanged 4 FAIL "no added README.md line holds the link" README_FILE="$T/README.good.md" README_DIFF="$T/README.empty.diff"

# ---- Item 6: path lists ----

printf '%s\n' docs/architecture.md README.md .hydraloop/specs/HL-109/tests.md .hydraloop/specs/HL-109/evidence/2-command.txt .hydraloop/memory/docs/new-entry.md >"$T/names.good.txt"
printf '%s\n' docs/architecture.md src/cli/version.ts >"$T/names.src.txt"
printf '%s\n' README.md .hydraloop/memory/archive/old.md >"$T/names.archive.txt"
printf '%s\n' README.md planning/README.md >"$T/names.planning.txt"
printf '%s\n' README.md .hydraloop/specs/HL-108/tests.md >"$T/names.other-spec.txt"
printf '%s\n' docs/other.md >"$T/names.other-doc.txt"
printf '%s\n' .hydraloop/LOOP.md >"$T/names.loop.txt"

expect names-good 6 PASS "PASS" NAMES="$T/names.good.txt"
expect names-src 6 FAIL "touches src/cli/version.ts" NAMES="$T/names.src.txt"
expect names-archive 6 FAIL "touches .hydraloop/memory/archive/old.md" NAMES="$T/names.archive.txt"
expect names-planning 6 FAIL "touches planning/README.md" NAMES="$T/names.planning.txt"
expect names-other-spec 6 FAIL "touches .hydraloop/specs/HL-108/tests.md" NAMES="$T/names.other-spec.txt"
expect names-other-doc 6 FAIL "touches docs/other.md" NAMES="$T/names.other-doc.txt"
expect names-loop 6 FAIL "touches .hydraloop/LOOP.md" NAMES="$T/names.loop.txt"

# ---- Item 5: a stub npm that exits 1 ----

mkdir -p "$T/bin"
printf '#!/bin/sh\nexit 1\n' >"$T/bin/npm"
chmod +x "$T/bin/npm"
expect npm-fails 5 FAIL "npm run lint exited non-zero" PATH="$T/bin:$PATH" EVIDENCE="$T/evidence"

if [ "$EV_BEFORE" != "$(ev_list)" ]; then
  echo "evidence: WRONG - a case wrote to $HERE/evidence"
  WRONG=1
fi
if [ -n "$(git -C "$ROOT" status --porcelain --untracked-files=all | grep -v ' .hydraloop/specs/HL-109/')" ]; then
  echo "tree: WRONG - the worktree changed outside the spec folder"
  WRONG=1
fi
exit "$WRONG"
