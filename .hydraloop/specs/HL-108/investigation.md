# Investigation: HL-108 Write README and CONTRIBUTING

Run 20261129-1146-472d. Issue #13, story #12 (1.5 Project docs and agent files), epic #1.

## What exists today

- `README.md`: written by Son during the task runner setup. It says what HydraLoop is in one paragraph and links the design doc, `planning/`, the board, and the loop files (`.hydraloop/LOOP.md`, `hydraloop.yaml`, `.hydraloop/ROUTINE.md`, `.hydraloop/DECISIONS.md`, `.hydraloop/memory/`, the sweep workflow). It has no parts, install, build, test or quick start.
- `CONTRIBUTING.md`: does not exist.
- `package.json`: package `hydraloop` 0.0.0, ES module, `engines.node >=20`, bin `hydraloop` at `dist/cli/main.js`. Scripts: `build`, `typecheck`, `lint`, `format`, `test`, `test:watch`, `clean`.
- `.nvmrc`: `20`. D-005: tests need Node 20.19 or newer.
- `src/`: `core/` (errors, env, config, markers), `cli/` (registry, run, output, commands, version, main), `mcp/index.ts` and `adapters/index.ts` (both empty stubs).
- The CLI has one command, `version`. `node dist/cli/main.js --help` lists it; `--version` and `version --json` work (checked in this run after `npm run build`).
- Adding a command today: write a `Command` (`src/cli/registry.ts`: name, summary, options, handler that returns `{ ok, text, data }`), add it to `defaultRegistry()` in `src/cli/commands.ts`. Errors: throw `HydraError(code, message)` from `src/core/errors.ts` (D-008, D-009). Help text is lower case (D-010). Tests drive `runCli` with a fake io (`test/cli/registry.test.ts`).
- Tests: Vitest, `test/**/*.test.ts` (`vitest.config.ts`). No fake GitHub exists yet; later tasks (E5 and on) use one.
- Style: Prettier and ESLint (D-020, D-021). Prettier skips Markdown, so the new docs are not formatted by a tool.
- CI: `.github/workflows/ci.yml` runs `npm ci`, lint, typecheck, test and build on Node 20 and 22 (D-022).
- PR rules today live in `CLAUDE.md` (hard rules, who may merge) and `.hydraloop/LOOP.md` (branch and title names, the PR body).
- `planning/`: Son's plan and its own `npm run check`.
- The design doc is a Claude Docs page; this session cannot read it. The parts come from the plan: E1 story 1.1 and HL-109's text in `planning/epics/E01-foundation.yaml` (core, CLI, MCP server, adapters, triggers).

## What the issue asks

README.md: what it is, the parts, install, quick start, links to the design doc and the planning folder. CONTRIBUTING.md: set up, scripts, how to add a command, test rules, PR rules. Son's style. Proof: a new reader can build and test the repo by following README only.

## Depth

small (the `size:small` label). Two Markdown files, no `src/` code, no decision change.

## Open questions

- Install: HydraLoop is not on npm yet (story 1.4, Sprint 2). README says so and gives the from-source steps. No question for Son.
- README holds Son's text about the loop. Keep it, and add the new sections around it.
