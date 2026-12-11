# Rules pack: HL-204

Every agent on this task gets this pack: the builder, the tester, and each reviewer.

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

## Conventions

- `CLAUDE.md`: build and test with `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
- `CONTRIBUTING.md`: change a dependency with npm 11 (`npx -y npm@11 install <pkg> --save`), check the lockfile diff, check a plain `npm ci`. A new dependency is a draft decision. Tests live in `test/` in the same folders as `src/`. Test inputs that must stay byte for byte go in `test/fixtures/`. Prettier style (single quotes, no semicolons, width 100); run `npm run format` and `npm run lint` before each commit. The scripts table names what each script does, so a change to `build` changes the table.
- `docs/architecture.md`: the core lives in `src/core/`; this task adds no command.

## Principles

- P-001: fixed steps live in the core. Making the JSON Schema from the zod schema has one right answer, so the generator lives in `src/core/config/`.

## Decisions in force that apply

- D-004 TypeScript `~6.0.3`. D-005 Vitest `~4.1.12`, Node 20.19 for tests. D-006 `typecheck` covers `src/`, `test/` and `vitest.config.ts`; `build` covers `src/` only.
- D-011 zod 4 `~4.6.7` and yaml `~2.9.1`. One schema gives the check and the type. This task makes a third output of the same schema.
- D-012 the schema keeps unknown keys at every level. The JSON Schema must allow them too.
- D-020 Prettier and ESLint config. D-021 the paths Prettier and ESLint skip.
- D-022 CI runs `npm ci`, lint, typecheck, test and build. The build step now also writes the schema.
- No open task PR has draft decisions (no other open `hl/` PR).

## Memory

Applied:

- `npm/lockfile-npm11.md` and `npm/install-edgesout-crash.md`: change the lockfile with `npx -y npm@11 install`, then check the diff and a plain `npm ci`.
- `npm/npx-no-swallows-name.md`: proofs call `node_modules/.bin/<tool>` or `npx --no --offline <tool>`.
- `config/zod-issue-internals.md`: probe zod before designing on it. Done in Investigate: `z.toJSONSchema` output was printed and checked with ajv.
- `config/string-kinds.md`: the JSON Schema test checks an empty value, a blank value, spaces at the ends and a two-line value for string kinds.
- `tooling/format-and-lint-before-commit.md`: format and lint before each commit.
- `docs/rule-needs-a-decision.md`: the README and CONTRIBUTING lines this task adds each need a decision or the code behind them.
- `docs/word-checks-need-a-name-match.md`: the README proof matches the exact comment line, not a word.
- `shape/diff-scope-allows-memory.md`: no diff-scope item in this spec; if one is added it allows `.hydraloop/memory/`.
- `review/parallel-reviewers-one-worktree.md`: two reviewers in one worktree must not both run `npm ci`.

Read, not applied:

- `config/yaml-comment-ownership.md`, `config/source-map-empties.md`, `config/intl-varies.md`, `config/name-kind-messages.md`, `config/prove-not-read.md`, `config/live-check-own-command.md`: scope `src/core/config/`, but this task adds no kind, no loader, no merge and no live check.
- `cli/bin-proofs.md`: scope `package.json`. The package proof uses `npm pack --dry-run`, not the bin.
- `markers/*`, `github/rest-only.md`, `ci/probe-pins-the-file.md`, `cli/*` others: their paths are not touched.
