# HL-318 rules pack

Files the task touches: `scripts/smoke-github.ts`, `test/scripts/smoke-github-record.test.ts` (new), `test/scripts/smoke-github.test.ts` (one line: the usage constant), `test/core/github/mappers.test.ts` (new), `test/fixtures/github/` (new, six JSON files), `CONTRIBUTING.md` (the `smoke:github` row), `.hydraloop/specs/HL-318/`, maybe `.hydraloop/memory/`. It reads, and does not change, `src/core/github/`.

## 1. Hard rules (CLAUDE.md, in full)

1. Never push to the default branch and never force-push. Work on `hl/<task number>-<slug>` branches and merge through a PR.
2. GitHub access in `src/` uses the REST API only. Never GraphQL: cloud sessions block it. (`planning/scripts/project.mjs` is Son's planning tool and is the one exception.)
3. The core (`src/core/`) does fixed steps only. It never calls a model and never depends on an agent.
4. Every change to code in `src/` has tests. A task with no `src/` code (tooling, config, docs) proves itself with command or run proofs instead. Tests never call real external services (GitHub, npm, a model). Use the fake GitHub from the tests folder.
5. The built-in never-rules: never change repo settings, branch protection or secrets; never push tags or publish releases; never publish to npm; never touch another repo; never edit issue text you did not write; never put a real token in any file.
6. TypeScript in strict mode, ES modules, Node 20 or newer.
7. Write in Son's style: short sentences, plain words, the main point first, no filler, no emoji. This covers docs, comments, commit messages, PR text and issue text.
8. Never edit anything under `planning/`, `hydraloop.yaml`, `.hydraloop/LOOP.md` or `.hydraloop/ROUTINE.md` in a task PR.

`hydraloop.yaml` never list: edit nothing under `planning/` or the project board in a task PR; use no GraphQL in `src/`; never publish to npm.

## 2. Conventions

- `CLAUDE.md`: build and test with `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
- `CONTRIBUTING.md`: install with `npm ci`; a new dependency is a decision (none here).
- `CONTRIBUTING.md`: the Scripts table lists every npm script; the `smoke:github` row names the new flags.
- `docs/architecture.md`: does not cover `scripts/` or fixtures. Not changed.

## 3. Principles

- P-001 (paths `src/`): fixed steps live in the core. The task adds no `src/` code; the script only wraps the fetch it passes to `createClient`.

## 4. Decisions in force that apply

- D-006 typecheck uses `tsconfig.test.json`. D-020 Prettier and ESLint; `test/fixtures/` is ignored by both. D-041 one-line fold for text from GitHub or an error. D-055 the CI lists are objects that wrap a list, read with `page=<p>`. D-058 issue calls. D-083 `total_blocked_by` comes from `issue_dependencies_summary`. D-091 `tsx` runs `scripts/smoke-github.ts`; a script imports `src/` with `.js` paths. D-092 the smoke makes only the 12 read calls, one line per call, then a count line; exit 0, 1 or 2. This task keeps D-092 and adds to it (draft decisions).
- Draft decisions in other open task PRs: none (no other open task PR).

## 5. Memory

Applied:
- `github/node-fetch-cloud-proxy.md` (scope `scripts/`): the live record run uses `NODE_USE_ENV_PROXY=1`.
- `github/combined-status-pending-empty.md`: the status fixture is the real empty answer (`pending`, `statuses: []`); the test checks the keys, not the top-level `state`.
- `github/blocked-by-rest-facts.md`: blocked-by items are full issues mapped by `toIssue`; the fixture is a real list from #67.
- `tooling/format-and-lint-before-commit.md`, `tooling/escape-line-separators.md`: format and lint before each commit; scan new files for raw U+2028 and U+2029.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`: this list.
- `review/parallel-reviewers-one-worktree.md`, `review/reviewer-scratch-folders.md`: one worktree and one scratch folder per reviewer; reviewers do not run `npm ci`.
- `shape/diff-scope-allows-memory.md`: any diff-scope item allows `.hydraloop/memory/`.
- `shape/tests-follow-spec-edits.md`: the spec names the one old test line that changes (the HL-315 usage constant).
- `config/live-check-own-command.md` (scope `test/fixtures/`): the re-record step is its own command; no proof asks to paste over a fixture.
- `docs/rule-needs-a-decision.md`: the CONTRIBUTING row states only what the draft decisions back.
- `docs/draft-decisions-from-plan.md`: each draft decision cites its source.
- `tooling/stub-params-left-out.md`: no `_` parameter names.

Read, not applied:
- `ci/probe-pins-the-file.md`: no workflow change.
- `config/name-kind-messages.md`, `markers/read-rule-and-every-epic.md`, `never/deny-list-not-seen.md`: no config kind, markers or never code.
- `github/fixed-errors-cover-proxy-traps.md`: the new flags are read by `node:util` `parseArgs`; no object argument from users.
- `npm/npx-no-swallows-name.md`: no `npx` in a proof. `npm/tmpdir-compile-cache.md`: no proof checks a temp folder.
- `docs/fix-reader-findings-by-cutting.md`, `docs/reader-clone-from-shallow.md`, `docs/reader-run-last.md`, `docs/word-checks-need-a-name-match.md`: no README change and no reader run.
- `review/approve-after-last-review-round.md`: only if round 3 ends with fixed blockers.
- `shape/name-refs-vs-number-refs.md`, `shape/new-field-old-tests-list.md`, `shape/object-object-step.md`, `shape/pin-retry-edges-in-spec.md`: no fake builder, no type change, no `[object Object]` step, no retries.
- `tooling/widening-breaks-test-casts.md`: no type change in `src/`.
- Entries scoped only to `src/core/...`, `src/cli/`, `package.json` or `.github/`: the task changes none of those paths.
