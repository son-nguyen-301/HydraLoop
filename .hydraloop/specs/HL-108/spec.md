# Spec: HL-108 Write README and CONTRIBUTING

## Goal

A new reader opens `README.md` and learns what HydraLoop is, its parts, and how to build, test and try it. A contributor opens `CONTRIBUTING.md` and learns how to set up, which scripts to run, how to add a command and a test, and the PR rules.

## In scope

- `README.md`: keep Son's intro, links and "The loop" section. Add:
  - **The parts**: core, CLI, MCP server, adapters, triggers, one line each, with the `src/` folder where it has one, and what exists today.
  - **Install**: not on npm yet; build from source. Node 20.19 or newer, npm, git.
  - **Build and test**: the exact commands from a fresh clone (`git clone`, `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`).
  - **Quick start**: run the built CLI (`node dist/cli/main.js --help`, `--version`, `version --json`) and what it prints.
  - A link to `CONTRIBUTING.md`.
- `CONTRIBUTING.md`, new:
  - **Set up**: Node 20.19 or newer (`.nvmrc`), `npm ci`, npm 11 to change dependencies.
  - **Scripts**: every script in `package.json`, one line each, and the planning check.
  - **Add a command**: the files and steps, with a short example, and where fixed-step logic goes (P-001), errors (D-008, D-009) and help text case (D-010).
  - **Tests**: where they go, how they drive the CLI, no real external services, fakes only.
  - **Code style**: Prettier and ESLint, format and lint before commit.
  - **PR rules**: branch and title names, `Closes #`, CI green, who merges, owner paths, decisions as drafts, Son's style. `CLAUDE.md` wins on any clash.
- The spec folder for HL-108.

## Out of scope

- `docs/architecture.md` (HL-109), `AGENTS.md` and decision seeding (HL-110).
- LICENSE, CHANGELOG and release steps (story 1.4).
- Any change to `src/`, `test/`, `package.json`, `CLAUDE.md` or an owner path.

## Acceptance items

| # | Proof | Item |
| --- | --- | --- |
| 1 | run | A new reader can build and test the repo by following README only (issue check 1). In a fresh clone of the task branch, with nothing installed in it, run the shell commands in README's "Build and test" and "Quick start" blocks, in order, as written (the `git clone` URL is swapped for the local branch). Every command exits 0, and each Quick start command prints what README says it prints. A fresh agent that has read nothing else in the repo then follows README alone in its own fresh clone and reports any step it could not follow; it reports none. |
| 2 | command | README has the sections the issue names (what it is, the parts, install, quick start) and links the design doc URL, `planning/` and `CONTRIBUTING.md`. It still holds every link Son's README had. |
| 3 | command | CONTRIBUTING has the sections the issue names: set up, scripts, add a command, tests, PR rules. Every script in `package.json` is named in it, and every `npm run <x>` in either file is a real script (or the planning folder's `check`). |
| 4 | command | Every relative link and every repo path in backticks in both files points to a file or folder that exists on the branch, apart from placeholders with `<...>` and paths a step tells the reader to create. Neither file holds an emoji. |
| 5 | run | The "Add a command" steps in CONTRIBUTING work. In a fresh clone, follow them to add an example command and its test, as written. Then `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` pass, and the built CLI runs the new command and lists it in `--help`. |
| 6 | command | The other checks still pass: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `cd planning && npm ci && npm run check`. |
| 7 | command | The PR diff touches only `README.md`, `CONTRIBUTING.md` and files under `.hydraloop/specs/HL-108/`. |
