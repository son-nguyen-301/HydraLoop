# Rules pack: HL-112

Every agent on this task gets this pack: the builder, the tester, the reader and each reviewer.

## Hard rules (CLAUDE.md, in full)

1. Never push to the default branch and never force-push. Work on `hl/<task number>-<slug>` branches (for example `hl/101-package-scaffold`) and merge through a PR.
2. GitHub access in `src/` uses the REST API only. Never GraphQL: cloud sessions block it. (`planning/scripts/project.mjs` is Son's planning tool and is the one exception.)
3. The core (`src/core/`) does fixed steps only. It never calls a model and never depends on an agent.
4. Every change to code in `src/` has tests. A task with no `src/` code (tooling, config, docs) proves itself with command or run proofs instead. Tests never call real external services (GitHub, npm, a model). Use the fake GitHub from the tests folder.
5. The built-in never-rules: never change repo settings, branch protection or secrets; never push tags or publish releases; never publish to npm; never touch another repo; never edit issue text you did not write; never put a real token in any file.
6. TypeScript in strict mode, ES modules, Node 20 or newer.
7. Write in Son's style: short sentences, plain words, the main point first, no filler, no emoji. This covers docs, comments, commit messages, PR text and issue text.
8. Never edit anything under `planning/`, `hydraloop.yaml`, `.hydraloop/LOOP.md` or `.hydraloop/ROUTINE.md` in a task PR. Son changes them in his own PR.

`never` list in `hydraloop.yaml`:

- edit anything under planning/, or the project board, in a task PR
- use GraphQL in src/ (REST only; planning/scripts/project.mjs is Son's tool)
- publish to npm

For this task: the docs describe Son's own steps (tag push, `npm publish`, publishing a release). No agent in this run runs any of them against the real remote or registry. The reader works in a clone whose `origin` is a local bare repo.

## Conventions

- `CLAUDE.md`: build and test with `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. Son's style.
- `CONTRIBUTING.md`: the scripts table (`npm run pack:check`, `prepack`), PR rules, decisions as drafts. Every line in a doc listed in `rules.conventions` becomes a rule; `docs/releasing.md` is not in that list, but its steps are still a draft decision.
- `docs/architecture.md`: covers `src/` only. Not changed.

## Principles

- P-001 (paths `src/`): not touched.

## Decisions in force that apply

- D-046 (`tags-releases`: never push tags or publish releases) and hard rule 5: the loop never runs the release.
- D-070 (`files`, `prepack` cleans and builds), D-072 (no `private` flag; only the owner publishes, by hand; `npm run pack:check`).
- D-002 (sprint mode): releases are not sprints. A release is a draft GitHub release plus a `release:<version>` label (`planning/README.md`).
- No other open task PR, so no pending draft decisions.

## Guard path

The diff touches no path in `guard_paths` and no owner path. One code reviewer.

## Memory

The diff touches `CHANGELOG.md`, `docs/releasing.md`, `.hydraloop/specs/HL-112/` and maybe `.hydraloop/memory/`. Each entry whose scope matches is listed (memory `review/spec-folder-scope-matches.md`).

Applied:

- `docs/draft-decisions-from-plan.md`: the draft decision and every CHANGELOG line state only what the code and the plan give.
- `docs/rule-needs-a-decision.md`: the release steps are a rule Son follows, so they get a draft decision. No rule for task PRs.
- `docs/fix-reader-findings-by-cutting.md`: a reader finding is fixed by cutting or marking planned first.
- `docs/reader-run-last.md`: the reader runs after the last doc change.
- `docs/word-checks-need-a-name-match.md`: the doc checks match commands and headings exactly, with bad cases.
- `shape/diff-scope-allows-memory.md`: item 8 allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: a spec change after the tester runs goes back to the tester first.
- `npm/tmpdir-compile-cache.md`: a proof that checks a temp folder sets `NODE_DISABLE_COMPILE_CACHE=1`.
- `npm/npx-no-swallows-name.md`: proofs call local tools as `node_modules/.bin/<tool>` or `npx --no --offline <tool>`.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`, `review/parallel-reviewers-one-worktree.md`, `review/reviewer-scratch-folders.md`: rules pack scope; a reviewer does not run `npm ci` in a shared worktree and writes to its own scratch folder.
- `review/approve-after-last-review-round.md`: if the last round still finds blockers, ask Son with option (a) as the pick.

Read, not applied (scope matches, nothing to do here): `shape/name-refs-vs-number-refs.md`, `shape/new-field-old-tests-list.md`, `shape/object-object-step.md`, `shape/pin-retry-edges-in-spec.md` (no code, no field, no retry), `config/name-kind-messages.md`, `config/live-check-own-command.md` (the live check is Son's real release, no fixture), `markers/read-rule-and-every-epic.md`, `never/deny-list-not-seen.md`, `ci/probe-pins-the-file.md`, `tooling/stub-params-left-out.md`, `github/fixed-errors-cover-proxy-traps.md` (no code). `npm/install-edgesout-crash.md`, `npm/lockfile-npm11.md`, `npm/tarball-install-prefer-offline.md`, `cli/bin-proofs.md` (scope `package.json`, `npm pack`): the doc tells Son to run `npm version` and `npm run pack:check`, but this PR does not change the lockfile or the pack script.
