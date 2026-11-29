# Tests: HL-109

The task adds no `src/` code, so there are no new unit tests (hard rule 4). Items 2 to 6 are command proofs in one script. Item 1 is a run proof by a fresh reviewer agent. Item 7 is a live check by Son.

Files in this folder:

- `proofs.sh` runs items 2 to 6 and prints one line per item: `item <n>: PASS`, `FAIL - <reason>` or `SKIP - not in ONLY`. Then a `docs:` line and a `tree:` line. It exits 0 only when every item that ran passed and both end lines pass. It saves each item's full output to `evidence/<n>-command.txt`.
- `check-doc.mjs item2|item3|item4|item6 <files>` does the reading for items 2, 3, 4 and 6. Node built-ins only. It prints what it checks, one `BAD:` line per fault, and exits 1 on any fault.
- `selftest.sh` proves each check can pass and can fail. It writes good and bad inputs to a temp folder, runs `proofs.sh` on each through the overrides below, and prints `case <name>: OK` or `WRONG`. It exits 1 on any `WRONG`.

Run from any folder, after you commit the doc and README:

~~~
git fetch origin main
bash .hydraloop/specs/HL-109/proofs.sh
bash .hydraloop/specs/HL-109/selftest.sh
~~~

How the script works:

- Items 2, 3 and 4 read `docs/architecture.md` and `README.md` as committed at HEAD (`git show HEAD:<path>`). The `docs:` line fails when either file has a change not in HEAD, since the proofs did not see it.
- The base is `origin/main`. `BASE=<branch>` sets another one.
- It calls `node`, `npm`, `git` and coreutils only. No `npx`, no `npm ci`, no network. It sets `npm_config_offline=true` and unsets `GITHUB_TOKEN`, `GH_TOKEN`, `PLANNING_TOKEN`, `NPM_TOKEN` and `NODE_AUTH_TOKEN`. It never calls GitHub or a model.
- It finds the repo from its own path, so the cwd does not matter.
- Its temp folder is removed by a trap on `EXIT`, `INT` and `TERM`. The `tree:` line compares `git status --porcelain --untracked-files=all` (without `evidence/`) with the state it found. `npm run build` writes `dist/`, which git ignores.
- `ONLY="2 3"` runs those items and skips the rest.
- Overrides, so a check can run on other input: `DOC=<file>` (items 2 and 3), `README_FILE=<file>` and `README_DIFF=<file>` (item 4), `NAMES=<file>` (item 6), `EVIDENCE=<dir>`. The tracked file list for item 3 is always HEAD's. When any of `DOC`, `README_FILE`, `README_DIFF` or `NAMES` is set and `EVIDENCE` is not, the evidence goes to the script's temp folder, never to the worktree's `evidence/`. The temp folder is deleted on exit, so a reason with more than one fault then says "evidence is not kept on override runs, set EVIDENCE to keep it" instead of naming a file.

## The rules each command item checks

Markdown, as the checker reads it: ATX headings (`#` to `######`). Fenced code blocks (three or more backticks or tildes) are skipped for all checks but the emoji check. A paragraph is a run of non-blank lines, so a list is one paragraph.

Item 2 (`check-doc.mjs item2`):

- Each part has a heading, any level, with prose under it (its subsections count). The heading matches the part's word, any case: core `\bcore\b`, CLI `\bCLI\b`, MCP server `\bMCP\b`, adapters `\badapters?\b`, triggers `\btriggers?\b`, state model `\bstate\b`. Each part gets its own heading. Only CLI and MCP server may share one, as in the plan's `## CLI and MCP server`. So `## Core and adapters` with no other core or adapters heading fails.
- The triggers section (its heading's prose, subsections included) holds `claude-routine` and `github-actions`. It names `local` as a trigger: `local` in backticks; or `local` as a list item's name, lower case, maybe in bold or backticks, then a colon, a bracket or a dash ("- local: ...", "- **local** (E13): ..."); or the word `local` in one sentence with `claude-routine` and `github-actions`. So "a local run" on its own, or a list item "- Local runs read the global file.", does not count.
- One paragraph of the state section holds `DECISIONS.md`, `spec` or `specs`, and `memory`, and one of `keep`, `keeps`, `kept` or `only`.
- One sentence says the core never calls a model: `never`, `not`, `does not`, `cannot` (and the like) then `call`, `invoke`, `run`, `use` or `ask`, then an optional `a`, `an`, `any` or `the`, then `model` or `LLM`. The sentence names the core, or its line does, or it sits in the core section. So "It never calls a model." under `## Core` passes.
- One paragraph holds `CLI`, `MCP`, `front door` or `front doors`, `same core`, and one of `two`, `both` or `second`. Backticks and bold marks are ignored for these wording checks.

Item 3 (`check-doc.mjs item3`), on every line outside code blocks, headings included:

- A relative link is a `[text](target)` link, an image, a `[ref]: target` line, or an `href` or `src`. Links with a scheme (`https:`, `mailto:`), `#anchor` only, `//host` and `<...>` placeholders are skipped. The target, without `#` or `?`, is joined to `docs/` (a leading `/` means the repo root) and must be a file or folder in `git ls-tree -r HEAD`. A link that leaves the repo fails.
- A backticked span is skipped when it holds `<` or `>` (placeholder), a space (command or phrase), `://` or a scheme like `hydraloop:status` (URL), `*`, `?`, `[`, `]`, `{` or `}` (glob), starts with `-`, `@`, `#` or `$`, starts with `~/` (a path in the home folder, such as the owner's global file `~/.hydraloop/config.yaml`, not a repo path), or starts with `origin/`, `hl/`, `refs/` or `upstream/` (git ref or branch).
- Any other backticked span with a `/` is a repo path. There is no guess about what else it might be: a backticked `owner/repo` slug such as `son-nguyen-301/HydraLoop` fails unless its line says planned. A repo path is read from the repo root (a leading `./` or `/` is dropped, `../` is read from `docs/`). It must be a file or folder at HEAD. Spans under `dist/`, `node_modules/` and `coverage/` are build output and skipped.
- A span with no `/` is a repo path when it is a file name with a known extension (`md`, `json`, `ts`, `tsx`, `js`, `mjs`, `cjs`, `yaml`, `yml`, `txt`, `sh`, `toml`, `lock`) or a dot name (`.hydraloop`, `.nvmrc`). It must be the name of some file or folder at HEAD. So `DECISIONS.md` passes, `hydraloop.yml` fails.
- A repo path that is not at HEAD passes when its line holds `planned` or `not built yet`, any case.
- No emoji anywhere in the file, code blocks included: any code point with the Unicode property `Extended_Pictographic`, `Emoji_Presentation` or `Regional_Indicator`, or in U+1F000 to U+1FAFF, U+2600 to U+27BF, U+FE0F, U+20E3, U+E0020 to U+E007F, and the other ranges listed in `check-doc.mjs`.

Item 4 (`check-doc.mjs item4`):

- README.md at HEAD has a link (outside code) whose target is `docs/architecture.md` (a `./` or `#anchor` is fine).
- In `git diff origin/main...HEAD -- README.md`, no line is removed (a changed line shows as a removed line). Exactly one non-blank line is added, and it holds that link. At most one blank line is added with it.

Item 5: `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` in the worktree, then `cd planning && npm run check`. Each must exit 0. The script never runs `npm ci`: the spec's `npm ci` steps are left out so parallel reviewers do not rebuild `node_modules` under each other. A missing `node_modules/` or `planning/node_modules/` fails the item with "run npm ci there first".

Item 6 (`check-doc.mjs item6`): every path in `git diff --name-only --no-renames origin/main...HEAD` is `docs/architecture.md`, `README.md`, under `.hydraloop/specs/HL-109/`, or under `.hydraloop/memory/` and not under `.hydraloop/memory/archive/`. `--no-renames` lists both sides of a move, so moving a file into the spec folder still shows the old path.

## Items

| Item | Proof | What runs | Inputs | Expected |
| --- | --- | --- | --- | --- |
| 1 | run | Not scripted. A fresh reviewer agent, brief below. | `docs/architecture.md` at HEAD, the planning sources, `src/`. | The report says `PARTS NOT MATCHING: none` and `RULES WITHOUT BACKING: none`. |
| 2 | command | `proofs.sh`, item 2: `check-doc.mjs item2` | `docs/architecture.md` at HEAD. | Each of the six parts has its own heading with prose (CLI and MCP server may share). The triggers section names `claude-routine`, `github-actions`, `local`. A state paragraph names `DECISIONS.md`, specs and memory as kept. A sentence says the core never calls a model. A paragraph says the CLI and MCP server are two front doors to the same core. `item 2: PASS`. |
| 3 | command | `proofs.sh`, item 3: `check-doc.mjs item3` | `docs/architecture.md` at HEAD, `git ls-tree -r --name-only HEAD`. | Every relative link and backticked repo path is at HEAD, or its line says planned or not built yet. No emoji. `item 3: PASS`. |
| 4 | command | `proofs.sh`, item 4: `check-doc.mjs item4` | README.md at HEAD, `git diff origin/main...HEAD -- README.md`. | README links `docs/architecture.md`. The diff removes no line, adds one non-blank line, the link line, and at most one blank line. `item 4: PASS`. |
| 5 | command | `proofs.sh`, item 5: the four npm scripts, then `cd planning && npm run check`. | The worktree, with `node_modules/` and `planning/node_modules/` installed. | Each exits 0. `item 5: PASS`. |
| 6 | command | `proofs.sh`, item 6: `git diff --name-only --no-renames origin/main...HEAD`, then `check-doc.mjs item6` | The branch. | Only the allowed paths. `item 6: PASS`. |
| 7 | live | Not scripted. Son's steps below. | `docs/architecture.md` on the PR branch, the design doc. | Son finds no part that differs. |
| all | self-test | `selftest.sh` | The good and bad inputs it writes to a temp folder. | Every case `OK`, exit 0. |

## Item 1: the reviewer run

Run it once the doc text is settled (memory `docs/reader-run-last.md`), and again after any later change to `docs/architecture.md`. Start a fresh agent with the Agent tool. It has read nothing else in this run. Give it this brief:

1. Work in the worktree. `node_modules` is installed; do not run `npm ci`. Do not edit any file, push, or comment on GitHub.
2. Run `git rev-parse HEAD` and read `docs/architecture.md` at that commit.
3. Check each part of the doc against these sources, and against the code where the doc says what exists today:
   - The split (core does fixed steps, agent does thinking steps): `planning/project.yaml`, the E05 goal (`planning/epics/E05-main-loop.yaml`), P-001 in `.hydraloop/principles.md`, hard rule 3 in `CLAUDE.md`.
   - Core: the HL-109 text and story 1.1 in `planning/epics/E01-foundation.yaml`, hard rule 3, and E14 (`planning/epics/E14-model-routing.yaml`: the core picks a model name from config; the agent calls the model). Code: every file in `src/core/` (`index.ts`, `errors.ts`, `env.ts`, `config/`, `markers/`).
   - CLI: story 1.3 in E01, D-008 and D-009 in `.hydraloop/DECISIONS.md`. Code: `src/cli/`; `src/cli/commands.ts` lists the commands that exist.
   - MCP server: story 10.1 "MCP server: hydraloop mcp" in `planning/epics/E10-claude-adapter.yaml`. Code: `src/mcp/index.ts`.
   - Adapters: E10 (stories 10.2 to 10.4, the Claude Code plugin) and the E13 goal and stories 13.1 to 13.3 (`planning/epics/E13-more-agents.yaml`: Codex, Gemini CLI, Antigravity; an adapter is a thin layer). Code: `src/adapters/index.ts`.
   - Triggers: story 10.5 (claude-routine), stories 13.5 (github-actions) and 13.6 (local), story 2.1 in `planning/epics/E02-config.yaml` and the `trigger` key in `src/core/config/schema.ts`. Today's trigger: D-001, `.hydraloop/LOOP.md`, `.hydraloop/ROUTINE.md`.
   - State model: the E03 goal (`planning/epics/E03-github.yaml`: GitHub is the only task list and holds all live state), the E04 goal and story 4.4 (`planning/epics/E04-queue.yaml`: no queue file, no STATUS.md, history in merged PRs and closed issues), story 2.4 in E02 with D-018 and D-019 (markers), E06 (specs in `.hydraloop/specs/<ID>/`), E08 (memory in `.hydraloop/memory/`). Code: `src/core/markers/`.
   - Config: stories 2.1 and 2.2 in E02, D-017. Code: `src/core/env.ts`, `src/core/config/`.
   - Also check that the doc agrees with `README.md` "The parts" and with `CONTRIBUTING.md`, and states no looser merge rule than `CLAUDE.md` "Who may merge".
4. For each part, report one of: matches; missing (the issue or the plan names it and the doc does not); wrong (the doc says something a source contradicts); claims code that is not there (the doc says a file, folder, command or tool exists today and `src/` or the tree at HEAD does not have it). Quote the doc line and the source line.
5. List every rule the doc states (a "must", "never", "only", "always" or the like that binds later work). For each, name its backing: a hard rule number, a D-row, P-001, a LOOP.md section, or the code. Report each rule with no backing.
6. End the report with these lines, exactly:
   - `commit: <the 40-char sha from step 2>`
   - `PARTS NOT MATCHING: none`, or that line and then one line per part that is missing, wrong or claims code that is not there.
   - `RULES WITHOUT BACKING: none`, or that line and then one line per rule.

Save the report as `evidence/1-run.txt`. Item 1 passes when the commit is HEAD (or `git diff <commit> HEAD -- docs/architecture.md` is empty) and both lines say `none`.

## Item 7: Son's live check

This session cannot read the design doc, so Son does this. Put these steps in the PR body:

1. Open `docs/architecture.md` on the PR branch `hl/109-architecture-doc`.
2. Open the design doc, [HydraLoop plugin design](https://claude.ai/code/artifact/a14891a2-9485-4b29-bf29-a4291b30ccc4).
3. For each part in the doc (the split, core, CLI, MCP server, adapters, triggers, state model, config), find the same part in the design doc. Check that the doc says the same thing: what the part does, what it does not do, and how it connects to the others.
4. Check that the design doc has no part that the doc leaves out.
5. Pass: no part differs and none is missing. Otherwise comment on the PR with each part that differs and what the design doc says.

## Before the build

Run on 2026-11-29 with this test commit on top of `3039bb2` (investigation, rules pack, spec and plan). `docs/architecture.md` does not exist and README.md is as on main. Node v22.23.5, npm 10.9.9. The cwd was `/tmp`. The script exited 1 in 11 s.

~~~
item 2: FAIL - docs/architecture.md not found at HEAD
item 3: FAIL - docs/architecture.md not found at HEAD
item 4: FAIL - README.md has no link to docs/architecture.md (and 1 more, see .hydraloop/specs/HL-109/evidence/4-command.txt)
item 5: PASS
item 6: PASS
docs: PASS (docs/architecture.md and README.md match HEAD)
tree: PASS (unchanged apart from evidence/)
~~~

- Items 2 and 3 fail: there is no `docs/architecture.md` at HEAD.
- Item 4 fails on two faults: README has no link to `docs/architecture.md`, and the README diff is empty, so no added line holds the link.
- Item 5 passes: lint, typecheck, test (35 files, 2319 tests), build and the planning check exit 0. It guards that the task breaks none of them.
- Item 6 passes: the branch so far adds only the eight files under `.hydraloop/specs/HL-109/` (the four shape files, `tests.md` and the three scripts).

The evidence of this run is not committed.

## Bad cases

Items 2, 3 and 4 fail now for a missing file or link, which does not show that each check catches a bad doc, and items 5 and 6 pass. `selftest.sh` does that. It writes a good doc that meets items 2 and 3, a README on the base with the planned link line and its diff, and good path lists, then one copy per fault. All inputs live in a `mktemp -d` folder, removed on exit; nothing is written in the worktree. It ran on 2026-11-29 from `/` in 8 s and exited 0. It ran a second time right after a full `proofs.sh` run, with `evidence/` there, and again exited 0. All 48 cases came out as wanted:

| Case | Item | Input | Result |
| --- | --- | --- | --- |
| good-doc | 2, 3 | The good doc: six part headings, `CLI and MCP server` shared, a planned path, a branch name, a command, a placeholder, links to `../README.md`, `../CONTRIBUTING.md#tests`, `../.hydraloop/LOOP.md` and `../.github/workflows/`. | PASS, PASS |
| no-adapters | 2 | `## Adapters` renamed `## Glue`. | FAIL - no heading with prose under it names the adapters |
| no-github-actions | 2 | `github-actions` dropped from the triggers. | FAIL - the triggers section does not name the trigger github-actions |
| no-local | 2 | `local` dropped. | FAIL - the triggers section does not name the trigger local |
| local-run-only | 2 | `local` dropped from the list, and "A local run reads the global file." added to the same line. | FAIL - the triggers section does not name the trigger local |
| local-plain-sentence | 2 | The list as plain words: "claude-routine, github-actions or local". | PASS |
| local-list | 2 | The triggers as list items: "- claude-routine: ...", "- github-actions: ...", "- local: the daemon.". | PASS |
| local-list-bold | 2 | The same list with "- **local** (E13): the daemon.". | PASS |
| local-list-word | 2 | The same list with "- Local runs read the global file." in place of the local item. | FAIL - the triggers section does not name the trigger local |
| no-memory | 2 | Memory dropped from the kept list. | FAIL - no paragraph or list in the state section names DECISIONS.md, specs and memory |
| no-keep | 2 | "keeps only" changed to "has". | FAIL - the same fault |
| core-calls-model | 2 | "It never calls a model." changed to "It calls a model." | FAIL - no sentence says the core never calls a model |
| agent-never-calls | 2 | The core sentence removed, and "The agent never calls a model." added under `## Adapters`. | FAIL - no sentence says the core never calls a model |
| no-front-doors | 2 | The front doors sentence changed to "The CLI and the MCP server exist." | FAIL - no paragraph or list says the CLI and the MCP server are two front doors |
| shared-heading | 2 | `## Core` removed, `## Adapters` renamed `## Core and adapters`. | FAIL - the parts cannot each get their own heading |
| empty-triggers | 2 | `## Triggers` left with no prose; the trigger line moved under `## Names`. | FAIL - no heading with prose under it names the triggers (and 3 more; evidence is not kept on override runs) |
| no-doc | 2 | `DOC` names a file that does not exist. | FAIL - docs/architecture.md not found at HEAD |
| broken-link | 3 | `../.github/workflows/` changed to `../.github/workflow/`. | FAIL - the link ../.github/workflow/ (repo path .github/workflow) is not in the tree at HEAD |
| link-leaves-repo | 3 | `../README.md` changed to `../../README.md`. | FAIL - the link ../../README.md leaves the repo |
| root-link | 3 | `../README.md` changed to `README.md` (resolves to `docs/README.md`). | FAIL - the link README.md (repo path docs/README.md) is not in the tree at HEAD |
| missing-path | 3 | `src/adapters/` changed to `src/adapters/claude/`, no "planned" on the line. | FAIL - the path `src/adapters/claude/` is not in the tree at HEAD and the line does not say "planned" or "not built yet" |
| missing-path-planned | 3 | The same path with "(not built yet)" on the line. | PASS |
| missing-name | 3 | `hydraloop.yaml` changed to `hydraloop.yml`. | FAIL - the path `hydraloop.yml` is not in the tree at HEAD |
| home-path | 3 | "The global file `~/.hydraloop/config.yaml` is read on a local run only." added. | PASS |
| home-path-no-tilde | 3 | The same line with `.hydraloop/config.yaml`. | FAIL - the path `.hydraloop/config.yaml` is not in the tree at HEAD |
| heading-path | 3 | The heading `## Core` changed to `## Core (src/kore/)`, with the path in backticks. | FAIL - the path `src/kore/` is not in the tree at HEAD |
| emoji-rocket | 3 | U+1F680 after a sentence. | FAIL - line 11 col 109: emoji U+1F680 |
| emoji-check | 3 | U+2705 in a heading. | FAIL - line 28 col 16: emoji U+2705 |
| emoji-variation | 3 | U+2764 U+FE0F in a heading. | FAIL - emoji U+2764 (and 1 more, the U+FE0F) |
| readme-good | 4 | README on the base (`origin/main`) plus the plan's link line, and its diff. | PASS |
| readme-two-lines | 4 | The link line and the line "- More.". | FAIL - README.md diff adds a line other than the one link line: "- More." |
| readme-link-blank | 4 | The link line and one blank line. | PASS |
| readme-link-two-blanks | 4 | The link line and two blank lines. | FAIL - README.md diff adds 2 blank lines; at most 1 is allowed |
| readme-three-lines | 4 | The link line and two more lines. | FAIL - README.md diff adds a line other than the one link line (and 1 more) |
| readme-changed-line | 4 | The link line, and "HydraLoop is early." changed. | FAIL - README.md diff removes or changes a line (and 1 more) |
| readme-removed-line | 4 | The Contributing line replaced by the link line. | FAIL - README.md diff removes or changes a line |
| readme-no-link | 4 | An added line with no link. | FAIL - README.md has no link to docs/architecture.md (and 2 more) |
| readme-wrong-link | 4 | An added link to `docs/architecture.mdx`. | FAIL - README.md has no link to docs/architecture.md (and 2 more) |
| readme-unchanged | 4 | The good README with an empty diff. | FAIL - no added README.md line holds the link |
| names-good | 6 | The doc, README, two spec files, a memory entry. | PASS |
| names-src | 6 | Adds `src/cli/version.ts`. | FAIL - the diff touches src/cli/version.ts |
| names-archive | 6 | Adds `.hydraloop/memory/archive/old.md`. | FAIL - the diff touches .hydraloop/memory/archive/old.md |
| names-planning | 6 | Adds `planning/README.md`. | FAIL - the diff touches planning/README.md |
| names-other-spec | 6 | Adds `.hydraloop/specs/HL-108/tests.md`. | FAIL - the diff touches .hydraloop/specs/HL-108/tests.md |
| names-other-doc | 6 | `docs/other.md`. | FAIL - the diff touches docs/other.md |
| names-loop | 6 | `.hydraloop/LOOP.md`. | FAIL - the diff touches .hydraloop/LOOP.md |
| npm-fails | 5 | A stub `npm` first on `PATH` that exits 1. | FAIL - npm run lint exited non-zero; npm run typecheck exited non-zero; npm test exited non-zero; npm run build exited non-zero; npm run check in planning exited non-zero |

After the cases, `selftest.sh` compares a listing of this spec folder's `evidence/` (names, sizes and mtimes, or `none`) taken before and after the cases. It must not change, so the check holds when `evidence/` is already there after the build. `selftest.sh` does not set `EVIDENCE`, so this proves the override runs keep their evidence in the temp folder. Only `npm-fails` sets `EVIDENCE` to its temp folder, since it uses no override.

## Memory

- Applied: `shape/diff-scope-allows-memory.md`. Item 6 allows `.hydraloop/memory/`, not `archive/`, and the self-test proves both.
- Applied: `review/parallel-reviewers-one-worktree.md`. Item 5 never runs `npm ci`; the item 1 brief says `node_modules` is installed.
- Applied: `npm/npx-no-swallows-name.md`. No proof calls a tool through `npx`.
- Applied: `docs/reader-run-last.md`. Item 1 runs once the doc text is settled, and again after any later doc change.
- Applied: `docs/rule-needs-a-decision.md`. Step 5 of the item 1 brief lists each rule in the doc and its backing.
- Applied: `config/live-check-own-command.md`. Item 7 has exact steps and an exact pass, and the PR body must say the same steps.
- Read, not applied: `review/memory-scope-wording.md`, `shape/approve-after-gap-rounds.md`, `config/name-kind-messages.md`, `markers/read-rule-and-every-epic.md`, `ci/probe-pins-the-file.md` (scope `.hydraloop/specs/`). They are about the rules pack, shape review, config messages, markers and CI probes, which this test spec does not touch.

## Approved test files

Son approved the test spec as is in PR #414 (option a), after round 2 of the shape review. Approved at b837fea. These files must not change without the code reviewer's OK (LOOP.md section 10).

| File | git hash-object |
| --- | --- |
| `.hydraloop/specs/HL-109/proofs.sh` | `04acc6b118fb52cb9b323ff858ec26290f245145` |
| `.hydraloop/specs/HL-109/check-doc.mjs` | `7c99e13540697bf32edfb90e596ebb112d8f1c4a` |
| `.hydraloop/specs/HL-109/selftest.sh` | `54d64136b9289004c329bfb0773d53c55b8e4110` (was `4a63c167363d5b258efcedc40fd94e26c9c1442e`, see below) |

### Change after approval

After the build, `selftest.sh` gave 46 of 48 OK: `readme-no-link` and `readme-wrong-link` came out WRONG. Line 139 built the README cases from `HEAD:README.md`, which held no link before the build and holds it after, so those two inputs still had a valid link. The fix reads the base README instead, `origin/${BASE:-main}:README.md`, the same base `proofs.sh` uses. The line 137 comment now says "README on the base". The code reviewer checked the cause and gave its OK in review round 1 of PR #414. No case is weaker: every input change and expected text is the same. After the fix, on 2026-11-29 from `/`, with the doc and README built and `evidence/` there, `selftest.sh` gave 48 of 48 OK and exited 0.
