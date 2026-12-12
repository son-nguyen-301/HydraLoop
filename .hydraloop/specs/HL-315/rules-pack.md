# HL-315 rules pack

Files the task touches: `scripts/smoke-github.ts` (new), `test/scripts/smoke-github.test.ts` (new), `package.json`, `package-lock.json`, `CONTRIBUTING.md`, `.hydraloop/specs/HL-315/`, maybe `.hydraloop/memory/`.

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
- `CONTRIBUTING.md`: install with `npm ci`; change a dependency with `npx -y npm@11 install <pkg> --save`; a new dependency is a decision (draft decision); the Scripts table lists every npm script, so `smoke:github` gets a row.
- `docs/architecture.md`: does not cover `scripts/`. Not changed.

## 3. Principles

- P-001 (paths `src/`): fixed steps live in the core. The script adds no core code; it only calls `createClient` and the client's read calls.

## 4. Decisions in force that apply

- D-004 TypeScript `~6.0.3`. D-006 typecheck uses `tsconfig.test.json` (`src/`, `test/`, `vitest.config.ts`); this task leaves the file as is and reaches the script through its test import. D-020 Prettier and ESLint config, typed through `tsconfig.test.json`; unchanged. D-023 one TypeScript package, Node 20 or newer. D-041 one-line fold (`src/core/one-line.ts`), used for every text from GitHub or an error. D-053 `request` retries. D-058 issue calls (`listIssues` drops PRs, keeps GitHub's order).
- Draft decisions in other open task PRs: none (no other open task PR).

## 5. Memory

Applied:
- `npm/lockfile-npm11.md` and `npm/install-edgesout-crash.md`: add `tsx` with `npx -y npm@11 install tsx@~4.23.15 --save-dev`, check the lockfile diff, then check a plain `npm ci`.
- `npm/npx-no-swallows-name.md`: proofs call `node_modules/.bin/<tool>` or npm scripts, never `npx --no <tool>`.
- `npm/tmpdir-compile-cache.md` (scope `scripts/`): read; no proof here checks a temp folder, so not applied.
- `cli/fold-lines-linear.md` (scope `src/core/`): every message and title the script prints goes through `oneLine`.
- `cli/catch-everything.md`: the script's entry catches every throw, prints one line and sets the exit code; a thrown non-Error is read through `toHydraError`.
- `github/rest-only.md`: the script uses only the REST client; a cloud session reaches GitHub through REST.
- `github/writes-may-have-run.md`: read, not applied: the script makes no writes. A test checks FakeGitHub logs no write.
- `tooling/format-and-lint-before-commit.md`, `tooling/escape-line-separators.md`: format and lint before each commit; scan new files for raw U+2028 and U+2029.
- `review/spec-folder-scope-matches.md`, `review/memory-scope-wording.md`: this list.
- `review/parallel-reviewers-one-worktree.md`, `review/reviewer-scratch-folders.md`: one worktree and one scratch folder per parallel reviewer; reviewers do not run `npm ci`.
- `shape/diff-scope-allows-memory.md`: any diff-scope item allows `.hydraloop/memory/`.
- `docs/rule-needs-a-decision.md`: the CONTRIBUTING row for `smoke:github` states only what the script does, backed by the draft decision.
- `docs/draft-decisions-from-plan.md`: each draft decision row cites its source (this run's check of the proxy, the tsx version).

Read, not applied (scope matches `.hydraloop/specs/`, `test/`, `src/core/`, `package.json` or review, but nothing in this task uses it):
- `ci/probe-pins-the-file.md`: no workflow change.
- `cli/bin-proofs.md`: the bin does not change.
- `cli/execfile-message-holds-stderr.md`: the script runs no child process (the default token lookup in `token.ts` already drops gh's stderr).
- `config/live-check-own-command.md`, `config/name-kind-messages.md`: no fixture, no config kind.
- `config/nfkd-keeps-some-letters.md`, `markers/*`: no slugs, no markers.
- `github/fixed-errors-cover-proxy-traps.md`: the script takes no object arguments from users; argv is read by `node:util` `parseArgs`.
- `github/cap-followed-links.md`, `github/blocked-by-rest-facts.md`, `github/dependency-summary-counts.md`, `github/combined-status-pending-empty.md`, `github/fallback-on-exact-refusal.md`, `github/add-label-creates-it.md`, `github/mark-ready-rest.md`, `github/comment-time-rule.md`, `github/allow-line-ends-at-comment.md`: the client already holds these rules; the script only calls it.
- `never/*`: no never-rule change.
- `npm/check-the-npm-name.md`: no step relies on the package name. `npm/tarball-install-prefer-offline.md`: no pack.
- `docs/fix-reader-findings-by-cutting.md`, `docs/reader-clone-from-shallow.md`, `docs/reader-run-last.md`, `docs/word-checks-need-a-name-match.md`: no README change and no reader run.
- `review/approve-after-last-review-round.md`: only if round 3 ends with fixed blockers.
- `shape/name-refs-vs-number-refs.md`, `shape/new-field-old-tests-list.md`, `shape/object-object-step.md`, `shape/pin-retry-edges-in-spec.md`, `shape/tests-follow-spec-edits.md`: no builder, no type change, no `[object Object]` step, no retries; tests-follow-spec-edits applies only if the tester's notes change the spec.
- `tooling/stub-params-left-out.md`, `tooling/widening-breaks-test-casts.md`: no stub, no type change in `src/`.
- `config/*` others: no config code.
