# Decisions

One row per decision in force. A change is a new row that says which row it replaces. A task PR never edits this file directly: it writes drafts in `.hydraloop/specs/<ID>/decisions.md`, and the run gives each draft the next D-number when the task lands.

| # | Date | Decision | Why | Replaces |
| --- | --- | --- | --- | --- |
| D-001 | 2026-11-28 | The HydraLoop task runner builds this repo one task at a time, as `.hydraloop/LOOP.md` says, until the HydraLoop core can run the loop itself. | Son wants the HydraLoop flow to build HydraLoop. Each core command replaces one hand-run step when it lands. | — |
| D-002 | 2026-11-28 | Planning mode is sprint: only the current sprint milestone counts, and the chain stops at the end of each sprint. | The backlog spans 14 sprints. Priority alone would pull later-sprint P0 tasks ahead of earlier work. A stop per sprint gives Son a checkpoint. | — |
| D-003 | 2026-11-28 | Runs use `gh api` (REST) for GitHub. Never `gh issue`, `gh pr` or GraphQL. | Cloud sessions block GraphQL. REST was tested from a cloud session with this repo attached on 2026-11-28. | — |
| D-004 | 2026-11-28 | Pin `typescript` to `~6.0.3` (6.0.x). Move to TypeScript 7 when typescript-eslint supports it. | typescript-eslint 8.x, which HL-103 adds, supports only `typescript <6.1.0`, and TypeScript 7 changed its API. From HL-101 (PR #386). | — |
| D-005 | 2026-11-28 | Pin `vitest` and `@vitest/coverage-v8` to `~4.1.12` (4.1.x). Tests need Node 20.19 or newer (Vite 8). Move to Vitest 5 when the package drops Node 20. | Vitest 5 needs Node 22.12 and `@types/node` 22, and this package supports Node 20. From HL-102 (PR #387). | — |
| D-006 | 2026-11-28 | `npm run typecheck` uses `tsconfig.test.json`, which covers `src/`, `test/` and `vitest.config.ts` with `noEmit`. `npm run build` keeps `tsconfig.json`, which covers only `src/`. | Tests get type-checked, and `dist/` never holds test code. From HL-102 (PR #387). | — |
| D-007 | 2026-11-28 | Use commander, pinned to `~14.0.3` (14.0.x), as the CLI argument parser. Move to commander 15 when the package drops Node 20. | Commander 15 needs Node 22.12 or newer, and this package supports Node 20. Commander 14 needs Node 20, has no dependencies and ships its own types. From HL-105 (PR #388). | — |
