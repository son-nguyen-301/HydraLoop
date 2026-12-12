# Rules pack: HL-111

Built by run 20261211-1850-fa6a. The builder, the tester and the reviewers get this same pack.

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

For this task: `pack:check` packs and installs into a temp folder only. Nothing in this PR may run `npm publish`, and no script may call it.

## 2. Conventions

- `CLAUDE.md` "Build and test": `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, plus `cd planning && npm ci && npm run check`.
- `CONTRIBUTING.md` "Scripts": one table row per npm script. A new script gets a row. "Code style": Prettier and ESLint; Markdown is written by hand.
- `docs/architecture.md`: not touched by this task.
- Owner paths (`merge.owner_paths`): `.hydraloop/LOOP.md`, `hydraloop.yaml`, `planning/`, `.github/workflows/planning-sync.yml`, `.github/workflows/hydraloop-sweep.yml`, `.github/hydraloop/`. This task touches none.
- Guard paths: this task touches none (no `.github/`, no `src/core/github/`, `never/`, `markers/`).

## 3. Principles (.hydraloop/principles.md)

- P-001 Fixed steps live in the core, judgment lives in the agent. Paths: `src/`. This task changes no code in `src/`.

## 4. Decisions in force (.hydraloop/DECISIONS.md)

- D-045 `"files": ["dist/", "schema/"]`; HL-111 owns the rest of the list (the runbook, LICENSE) and the `prepack` script. This task replaces it with a draft row.
- D-006 `npm run build` uses `tsconfig.json` (`src/` only, into `dist/`); typecheck uses `tsconfig.test.json`, which extends it. A change to `tsconfig.json` reaches both.
- D-021 Prettier skips Markdown and `.hydraloop/`; ESLint does not lint shell scripts.
- D-022 CI runs lint, typecheck, test and build on Node 20 and 22. This task does not change CI.
- D-023 one TypeScript package, Node 20 or newer; a trigger will run it with `npx hydraloop@1`.
- Pending in open task PRs: none (no other task PR is open).
- Draft in this PR (`decisions.md`): the new `files` list and `prepack` (replaces D-045), `inlineSources`, no `private` flag and `pack:check`.

## 5. Memory (.hydraloop/memory/)

Applied:
- `cli/bin-proofs.md` "Prove the hydraloop bin through a real npm link, not a bare symlink". `pack:check` runs the bin from an npm install of the tarball, so npm sets the link and the exec bit.
- `npm/npx-no-swallows-name.md` "With npm 10.9, `npx --no <tool>` does not run the tool". Proofs call `node_modules/.bin/<tool>` or npm scripts, never `npx --no`.
- `tooling/format-and-lint-before-commit.md` "Run `npm run format` and `npm run lint` before each commit of code". Run both before each commit that touches code or config.
- `shape/diff-scope-allows-memory.md` "A diff-touches-only proof item must also allow .hydraloop/memory/". The diff-scope item allows it.
- `review/spec-folder-scope-matches.md` and `review/memory-scope-wording.md`: every entry scoped to `.hydraloop/specs/` is listed here as applied or read, not applied.
- `review/parallel-reviewers-one-worktree.md`: reviewers are told `node_modules` is installed and not to run `npm ci`.

Read, not applied:
- `npm/lockfile-npm11.md`, `npm/install-edgesout-crash.md`: scope `package.json`. This task adds no dependency and does not change the lockfile. If the lockfile changes, use npm 11.
- `shape/pin-retry-edges-in-spec.md`: no retries or waits.
- `shape/tests-follow-spec-edits.md`: applies if the tester's notes change the spec.
- `config/name-kind-messages.md`, `config/live-check-own-command.md`, `markers/read-rule-and-every-epic.md`, `never/deny-list-not-seen.md`, `docs/word-checks-need-a-name-match.md`, `docs/draft-decisions-from-plan.md`, `ci/probe-pins-the-file.md`: scope `.hydraloop/specs/`, but about config kinds, fixtures, markers, never-rules, doc word checks, config defaults and CI probes, none of which this task has. `docs/draft-decisions-from-plan.md` still holds: the draft rows state only what this PR sets.
- `docs/rule-needs-a-decision.md`: the CONTRIBUTING rows describe scripts only; each is backed by a draft row.
- `review/approve-after-last-review-round.md`: only if the last review round finds blockers.
- `tooling/stub-params-left-out.md`, `tooling/widening-breaks-test-casts.md`, `tooling/escape-line-separators.md`: scope `test/` and `.hydraloop/specs/`. The task adds no stub, widens no type and writes no U+2028 text. A test file the tester adds still passes lint.
- `github/fixed-errors-cover-proxy-traps.md`: scope `.hydraloop/specs/`, but about GitHub reads that throw.
- `docs/reader-run-last.md`, `docs/fix-reader-findings-by-cutting.md`: scope `CONTRIBUTING.md` and `.hydraloop/specs/`. No fresh reader agent runs in this task; the CONTRIBUTING change is two table rows. If a reviewer flags their wording, fix it by cutting, not by a new claim.
