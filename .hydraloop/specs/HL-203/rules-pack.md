# Rules pack: HL-203

Built by run 20261129-1532-afcd. The builder, the tester and the code reviewer get this same pack.

## 1. Hard rules (CLAUDE.md)

A PR must never break these. A run that breaks one fixes it in the same PR, whatever its size.

1. Never push to the default branch and never force-push. Work on `hl/<task number>-<slug>` branches (for example `hl/101-package-scaffold`) and merge through a PR.
2. GitHub access in `src/` uses the REST API only. Never GraphQL: cloud sessions block it. (`planning/scripts/project.mjs` is Son's planning tool and is the one exception.)
3. The core (`src/core/`) does fixed steps only. It never calls a model and never depends on an agent.
4. Every change to code in `src/` has tests. A task with no `src/` code (tooling, config, docs) proves itself with command or run proofs instead. Tests never call real external services (GitHub, npm, a model). Use the fake GitHub from the tests folder.
5. The built-in never-rules: never change repo settings, branch protection or secrets; never push tags or publish releases; never publish to npm; never touch another repo; never edit issue text you did not write; never put a real token in any file.
6. TypeScript in strict mode, ES modules, Node 20 or newer.
7. Write in Son's style: short sentences, plain words, the main point first, no filler, no emoji. This covers docs, comments, commit messages, PR text and issue text.
8. Never edit anything under `planning/`, `hydraloop.yaml`, `.hydraloop/LOOP.md` or `.hydraloop/ROUTINE.md` in a task PR. Son changes them in his own PR.

## 1b. Never list (hydraloop.yaml)

- edit anything under planning/, or the project board, in a task PR
- use GraphQL in src/ (REST only; planning/scripts/project.mjs is Son's tool)
- publish to npm

## 2. Conventions

- `CLAUDE.md` "Build and test": `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`; also `cd planning && npm ci && npm run check`.
- `CONTRIBUTING.md` "Add a command": a command is one object (name, summary, options, handler that returns `{ ok, text, data }`). Keep the handler thin; fixed steps go in `src/core/`. Summaries and option descriptions are lower case. A bad input or an expected stop throws a `HydraError`; never print a failure on stdout. Test a command through `runCli` with a fake stdout and stderr.
- `CONTRIBUTING.md` "Tests": tests in `test/` mirror `src/`; test behaviour, not code details; never call a real outside service; fixtures in `test/fixtures/` stay byte for byte; acceptance tests fail first and do not change once approved without a reason in the PR.
- `CONTRIBUTING.md` "Code style": strict TypeScript, ES modules, imports end in `.js`, Prettier (single quotes, no semicolons, width 100), a lint rule turned off on one line only with a reason.
- `docs/architecture.md` "CLI and MCP server": each command is a `Command` in the registry; plain output prints `text`, `--json` one JSON line; an error prints one line on stderr and exits with its code. Its line "Today it has one command, `version`" must be updated by this task. Any new rule written there needs a decision (memory `docs/rule-needs-a-decision.md`).

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent (paths `src/`). The handlers only call `loadConfig` and format its result; no config logic in `src/cli/`.

## 4. Decisions in force that apply

- D-008: exit codes; `CONFIG_INVALID` is 20, `USAGE` is 23.
- D-009: a thrown error prints one stderr line `hydraloop: <CODE>: <message>`, or with `--json` `{"ok":false,"text":...,"data":{"code":...,"exitCode":...}}`. No failure on stdout. No command, and `help <unknown>`, print the help on stderr and exit with `USAGE`.
- D-010: CLI help text is lower case.
- D-012: unknown keys are kept and warned on with their path.
- D-013: one config problem per line; `ConfigError` joins the lines with "; " in its message; an unknown key warning is `<file>: unknown key <path>; it is kept but not used`.
- D-014, D-015: the global file fills no defaults; `HYDRALOOP_HOME` moves the home folder; a missing global file gives null.
- D-016: the merge rule and the sources (`repo`, `global`, `default`).
- D-017: a cloud run reads only `hydraloop.yaml` and `loadConfig` logs one line through its `log` option.
- D-007: commander `~14.0.3` is the parser.
- D-020, D-021: Prettier and ESLint config; `test/fixtures/` is skipped by both.

Pending in open task PRs: none (no other task PR is open).

## 5. Memory

Applied:

- `cli/catch-everything.md`: printing stays inside the try in `runCli`; add a test for each new failure path (a bad repo file, a missing file, a bad global file).
- `cli/bin-proofs.md`: prove the bin through `npm install -g --prefix <tmp> --offline --install-links=false .`, or run `node dist/cli/main.js`.
- `tooling/format-and-lint-before-commit.md`: run `npm run format` and `npm run lint` before each commit.
- `shape/diff-scope-allows-memory.md`: the diff-scope item allows `.hydraloop/memory/` (not `archive/`).
- `review/parallel-reviewers-one-worktree.md`: a parallel reviewer must not run `npm ci` in the shared worktree.
- `review/memory-scope-wording.md`: entries that match but do not apply are listed below as "read, not applied".
- `docs/rule-needs-a-decision.md`: the `docs/architecture.md` change states no new rule; the command group rule has a draft decision.

Read, not applied:

- `config/prove-not-read.md` (scope `src/core/config/`): this task does not change the loader. The loader's own tests already prove a cloud run does not read the global file. The command tests only check `files.global` is null on a cloud run.
- `config/live-check-own-command.md`: no live check in this task.
- `config/string-kinds.md`, `config/name-kind-messages.md`, `config/zod-issue-internals.md`, `config/intl-varies.md`, `config/source-map-empties.md`: no schema, kind or merge change.
- `docs/fix-reader-findings-by-cutting.md`, `docs/word-checks-need-a-name-match.md`, `docs/draft-decisions-from-plan.md`: one docs line changes; no reader proof and no decision copied from the plan. The draft decisions here come from this task's own code.
- `review/approve-after-last-review-round.md`, `shape/approve-after-gap-rounds.md`: only if rounds run out.
- `ci/probe-pins-the-file.md` (scope `.hydraloop/specs/`): no workflow file changes and no CI fail probe.
- `docs/reader-run-last.md` (scope `.hydraloop/specs/`): no README change and no fresh reader proof.
- `markers/read-rule-and-every-epic.md` (scope `.hydraloop/specs/`): no marker change.
- `npm/npx-no-swallows-name.md` (scope `.hydraloop/specs/`): the proofs call `node dist/cli/main.js` and the npm-linked bin, never `npx --no`.
