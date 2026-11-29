# HydraLoop agent rules

The rules every coding agent follows in this repo. Claude Code reads `CLAUDE.md`. Codex and other agents read this file.

`CLAUDE.md` is the source. When its Hard rules or Who may merge section changes, this file changes the same way in the same PR. `test/docs/agent-files.test.ts` fails when they differ.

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

## More

Build and test, memory, the design and the plan: see `CLAUDE.md`. Decisions: `.hydraloop/DECISIONS.md`. Principles: `.hydraloop/principles.md`.
