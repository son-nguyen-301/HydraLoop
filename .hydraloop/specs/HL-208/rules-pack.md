# Rules pack: HL-208

Built by run 20261211-0516-3e9d. The builder, the tester and the reviewers get this same pack.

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

- `CLAUDE.md` "Build and test": `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`, plus `cd planning && npm run check`. All five exist and must pass.
- `CONTRIBUTING.md`: tests live in `test/` beside the `src/` folders; test behaviour, not code details; no test calls a real outside service; Prettier and ESLint before each commit (single quotes, no semicolons, width 100); a rule turned off on one line only, with a reason; imports end in `.js`; a new choice is a draft decision in `decisions.md`, never an edit of `.hydraloop/DECISIONS.md` in the PR.
- `docs/architecture.md`: the core reads the config and returns a result. `src/core/config/` holds the config files. This task adds no doc line; `architecture.md` names `repos.yaml` only as planned (daemon, E13).
- For this task: no test reads `process.env`, the real home folder or the real `~/.hydraloop`. This session runs with `CLAUDE_CODE_REMOTE=true`. Each test passes its own `home` (a fresh temp folder, removed after the test), like `test/core/config/load-global.test.ts`.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. For this task: reading, adding and removing a list entry has one right answer. It calls no model, no GitHub and no agent.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-004, D-005, D-007: the typescript, vitest and commander pins. Do not change them.
- D-006: `npm run typecheck` covers `src/`, `test/` and `vitest.config.ts`; `npm run build` covers only `src/`.
- D-008, D-009: exit codes and the one-line error. A bad file or a refused add throws a `HydraError` with a code from the table (`ConfigError` is `CONFIG_INVALID`).
- D-011: zod `~4.6.7` and yaml `~2.9.1`. Add no dependency.
- D-012: `hydraloop.yaml` keeps unknown keys, with a warning each. The design says what `repos.yaml` does.
- D-013: the config line format, `<file>: <path> <phrase>`, list indexes in brackets, a YAML syntax error as `<file>: line L, column C: <message>`. Lines about `repos.yaml` follow it.
- D-015: the home folder is `HYDRALOOP_HOME` (trimmed) when set and not blank, else `~/.hydraloop`.
- D-017, D-024: the global files in `~/.hydraloop/`, `repos.yaml` among them, are for local runs; a cloud run reads only `hydraloop.yaml`.
- D-020, D-021: Prettier and ESLint config. Prettier and ESLint skip `.hydraloop/` and `test/fixtures/`.
- Pending in open task PRs: none (no other task PR is open).
- Drafts in this PR (`decisions.md`): see that file.

## 5. Memory (.hydraloop/memory/)

Applied:

- `config/string-kinds.md` (scope `src/core/config/`): every string field gets a kind, never a bare `z.string()`. Test each new field with an empty value, a value of only spaces, spaces at the ends and a two-line value. A `repo` part made only of dots is rejected.
- `config/name-kind-messages.md` (scope `src/core/config/`): the design names each new kind's exact phrase, and one line per bad value. A refine passes any value an earlier check already rejects, and uses `params: { phrase: true }`.
- `config/zod-issue-internals.md` (scope `src/core/config/`): probe the real zod issues (root list, index paths) before the design names a line.
- `config/source-map-empties.md` (scope `src/core/config/`): name the rule for an empty file, a file of only comments, an empty list and a null item, and test each one.
- `config/prove-not-read.md` (scope `src/core/config/`): read, not applied as written. This task proves no file is left unread; it does prove that a refused add or remove writes nothing (compare the file bytes).
- `markers/ascii-login-fold.md` (scope `src/core/`, logins): the duplicate check folds only A-Z, never `toLowerCase`. Test the Kelvin sign U+212A.
- `markers/null-prototype-table.md` (scope `src/core/`): read, not applied. No table keyed by outside text.
- `cli/fold-lines-linear.md` (scope `src/core/`): read, not applied. No log line.
- `tooling/format-and-lint-before-commit.md` and `tooling/escape-line-separators.md` (scope `src/`, `test/`): run `npm run format` and `npm run lint` before each commit; check written files for real U+2028, U+2029 and control characters.
- `tooling/widening-breaks-test-casts.md` (scope `src/`, `test/`): grep the tests before changing a type they cast.
- `shape/approve-after-gap-rounds.md` (qa, captured 2026-11-30, 90d, fresh): only if a shape review runs out of rounds.
- `shape/tests-follow-spec-edits.md`: if the tester's notes change the spec, send the tests back first.
- `review/approve-after-last-review-round.md` (qa, captured 2026-11-29, 90d, fresh): only if code review runs out of rounds.
- `review/parallel-reviewers-one-worktree.md`: a reviewer must not run `npm ci` while another runs tests.

Read, not matching: `config/intl-varies.md` (no Intl call), `config/live-check-own-command.md` (no live check), `npm/*` (no dependency change), `cli/*` other than above (no CLI), `github/rest-only.md` (no GitHub), `markers/*` other than above, `docs/*` (no doc change), `ci/probe-pins-the-file.md`.

## 6. Notes for this task

- Earlier test files under `test/` are approved test files. Do not change them. If the build moves a private helper (for example `shownPath` or `yamlLine`), every earlier test must still pass as is.
