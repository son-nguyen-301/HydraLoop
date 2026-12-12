# Rules pack: HL-215

Built by run 20261212-0310-e43f. The builder, the tester and the reviewers get this same pack.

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

For this task: the command pushes only to `origin`, never with `--force` or `--tags`. The refspec is always `refs/heads/<B>:refs/heads/<B>`, built from a name checked to one plain part, so no `:`, `+` or option can come from the input. Tests use a fake git runner or real git with a local bare remote in a temp folder. No test reaches GitHub or the network.

## 2. Conventions

- `CLAUDE.md` "Build and test": `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, plus `cd planning && npm ci && npm run check`.
- `CONTRIBUTING.md`: Prettier and ESLint; a command is a `Command` in the registry; handlers return `{ ok, text, data }` or throw a `HydraError`.
- `docs/architecture.md`: the CLI paragraph lists today's commands; the never checker line names its planned callers. This task updates both lines.
- Owner paths (`merge.owner_paths`): this task touches none.
- Guard paths (`guard_paths`): this task touches none (`src/cli/` is not one). It calls `src/core/never/check.ts` but does not change it.

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. The push has one right answer, so it is code, not agent text. The command file holds the git calls; `checkCommand` stays pure in the core.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-008 exit code table; D-009 one error line on stderr, `hydraloop: <CODE>: <message>`; D-010 help text lower case.
- D-036 command names: `push` is one word, no group.
- D-037 the config commands load `hydraloop.yaml` from the current folder through `loadConfig`.
- D-017 a cloud run reads only `hydraloop.yaml`.
- D-046 the 7 built-in never-rule IDs. D-049 `checkCommand(cmd, ctx)` result and `ctx`; `main` always refused. D-050 the checker trusts a remote name such as `origin`.
- D-053 retries wait 2, 4, 8 and 16 seconds (5 tries). The push uses the same waits.
- D-059, D-065 a refused guard throws `HydraError` code `USAGE` (exit 23).
- Pending in open task PRs: none (no other task PR is open).
- Draft in this PR (`decisions.md`): the push command's rules, and its retries and errors.

## 5. Memory (.hydraloop/memory/)

Applied:
- `never/deny-list-not-seen.md` "Give a deny-list checker a 'does not see' list and tell each reviewer to skip its kinds". The spec has a "Does not see" list and the review brief says to skip its kinds.
- `never/read-args-like-the-tool.md` "A checker that reads git or gh arguments must read them the way the tool does". The branch name is checked to one plain part, so no word of it can read as an option (`-f`), a refspec (`a:main`, `+a`) or a tag.
- `never/hard-rules-vs-story.md` "Compare a never-rule list from the plan with CLAUDE.md hard rules 1 and 5". The push refuses the default branch, force and tags (hard rules 1 and 5); the other rules have no push form. npm publish is #437 (HL-2013), not a push.
- `cli/two-word-names.md` "A two-word command is a group in commander". `push` is one word; tests that walk the registry split names into argv words.
- `cli/catch-everything.md` "Keep printing inside the catch, and never trust a thrown value". Every failure path has a test.
- `shape/pin-retry-edges-in-spec.md` "A spec for retries and waits needs exact sequences". The spec gives the exact try and wait sequence, both edges and the error fields.
- `tooling/format-and-lint-before-commit.md`: run `npm run format` and `npm run lint` before each commit of code.
- `tooling/stub-params-left-out.md`: no `_` names for unused parameters.
- `shape/diff-scope-allows-memory.md`: the diff-scope item allows `.hydraloop/memory/`.
- `review/parallel-reviewers-one-worktree.md`: reviewers are told `node_modules` is installed and not to run `npm ci`.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`: every entry scoped to `.hydraloop/specs/`, `src/`, `src/cli/` or `test/` is listed here.

Read, not applied:
- `never/remember-a-failed-scan.md`: scope `src/core/`; this task adds no scan. The branch check is one regex with no look-ahead.
- `cli/bin-proofs.md`: scope `src/cli/`. The run proof uses `node dist/cli/main.js`, which needs no exec bit.
- `cli/fold-lines-linear.md`: scope `src/core/`; the error line goes through the existing `printError` fold.
- `tooling/escape-line-separators.md`, `tooling/widening-breaks-test-casts.md`: scope `src/`, `test/`. No U+2028 text, no widened type.
- `shape/tests-follow-spec-edits.md`: applies if the tester's notes change the spec.
- `review/approve-after-last-review-round.md`: only if the last review round finds blockers.
- `config/name-kind-messages.md`, `config/live-check-own-command.md`, `markers/read-rule-and-every-epic.md`, `docs/word-checks-need-a-name-match.md`, `docs/draft-decisions-from-plan.md`, `docs/reader-run-last.md`, `docs/fix-reader-findings-by-cutting.md`, `ci/probe-pins-the-file.md`, `npm/npx-no-swallows-name.md`, `npm/tmpdir-compile-cache.md`, `github/fixed-errors-cover-proxy-traps.md`: scope `.hydraloop/specs/`, but about config kinds, fixtures, markers, doc word checks, CI probes, npx, temp folders of npm and GitHub reads. `docs/draft-decisions-from-plan.md` still holds: the draft rows state only what this PR builds.
- `markers/null-prototype-table.md`, `markers/ascii-login-fold.md`, `github/cap-followed-links.md`: scope `src/core/`; this task changes nothing there.
