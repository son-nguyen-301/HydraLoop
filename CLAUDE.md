# HydraLoop

HydraLoop turns the task runner flow into one plugin that works in any coding agent. A small core (a CLI and an MCP server) does the fixed steps: lock, pick, label, merge, chain. The agent does only the thinking steps: build, triage and review.

- Design: [HydraLoop plugin design](https://claude.ai/code/artifact/a14891a2-9485-4b29-bf29-a4291b30ccc4)
- Plan: `planning/` (releases, sprints, epics, stories, tasks). The issues on GitHub are made from it.
- Decisions: `.hydraloop/DECISIONS.md`. Memory: `.hydraloop/memory/`. Principles: `.hydraloop/principles.md`.

## Hard rules

A PR must never break these. A run that breaks one fixes it in the same PR, whatever its size.

1. Never push to the default branch and never force-push. Work on `hl/<task number>-<slug>` branches (for example `hl/101-package-scaffold`) and merge through a PR.
2. GitHub access in `src/` uses the REST API only. Never GraphQL: cloud sessions block it. (`planning/scripts/project.mjs` is Son's planning tool and is the one exception.)
3. The core (`src/core/`) does fixed steps only. It never calls a model and never depends on an agent.
4. Every change to code in `src/` has tests. A task with no `src/` code (tooling, config, docs) proves itself with command or run proofs instead. Tests never call real external services (GitHub, npm, a model). Use the fake GitHub from the tests folder.
5. The built-in never-rules: never change repo settings, branch protection or secrets; never push tags or publish releases; never publish to npm; never touch another repo; never edit issue text you did not write; never put a real token in any file.
6. TypeScript in strict mode, ES modules, Node 20 or newer.
7. Write in Son's style: short sentences, plain words, the main point first, no filler, no emoji. This covers docs, comments, commit messages, PR text and issue text.
8. Never edit anything under `planning/`, `hydraloop.yaml`, `.hydraloop/LOOP.md` or `.hydraloop/ROUTINE.md` in a task PR. Son changes them in his own PR.

## Who may merge

Son merges. Every other session opens a PR and stops there.

Exception: the HydraLoop task runner. A cloud session started by the scheduled task "HydraLoop task runner" runs `.hydraloop/LOOP.md`. It may push `hl/` branches, open, update and merge PRs, comment, review, add and remove labels, open backlog issues, add blocked-by links, and close issues and sprint milestones, exactly as that file says, and nothing more. Any other session follows the rule above.

## Build and test

The package does not exist yet. Tasks HL-101 to HL-104 add it. Until then the only check is:

~~~
cd planning && npm ci && npm run check
~~~

Once `package.json` exists: `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`.

## Memory (HydraLoop)

Memory lives in `.hydraloop/memory/`, one file per entry. Before you act on a task, read the entries whose `scope` or `anchor` files match what you will touch, and name each one you apply. Do not read `archive/`. The format is in `.hydraloop/LOOP.md` section 14.
