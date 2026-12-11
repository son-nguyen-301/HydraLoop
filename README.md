# HydraLoop

HydraLoop turns the task runner flow into one plugin that works in any coding agent. A small core (a CLI and an MCP server) does the fixed steps: lock, pick, label, merge, chain. The agent does only the thinking steps: build, triage and review.

- Design: [HydraLoop plugin design](https://claude.ai/code/artifact/a14891a2-9485-4b29-bf29-a4291b30ccc4)
- Architecture: [docs/architecture.md](docs/architecture.md) says how the parts fit.
- Plan: [planning/](planning/README.md) holds the releases, sprints, epics, stories and tasks. [planning/BACKLOG.md](planning/BACKLOG.md) is the overview.
- Board: GitHub Issues and the "HydraLoop" GitHub Project.
- Contributing: [CONTRIBUTING.md](CONTRIBUTING.md) says how to set up, add a command, write tests and open a PR.

HydraLoop is early. The package, the CLI shell, the config loader and the marker format exist. The loop commands come in later sprints.

## The parts

- **Core** (`src/core/`): the fixed steps, each with one right answer. It never calls a model and never depends on an agent.
- **CLI** (`src/cli/`): the `hydraloop` command. One front door to the core. Today it has one command, `version`.
- **MCP server** (`src/mcp/`): the second front door to the same core, for agents that speak MCP. Not built yet.
- **Adapters** (`src/adapters/`): thin glue, one folder per coding agent. Not built yet.
- **Triggers**: what starts a run. A Claude routine, a GitHub Actions workflow, or a local run. Today a Claude routine, the HydraLoop task runner, starts each run (see The loop below).

## Install

HydraLoop is not on npm yet. Until it is, build it from source.

You need git, npm, and Node 20.19 or newer. Lint and tests need 20.19 (ESLint 10 and Vite 8). The built CLI runs on Node 20.

## Build and test

Clone the repo, install with `npm ci`, then run the four checks: lint, typecheck, test and build. These are the same checks CI runs on every PR.

```sh
git clone https://github.com/son-nguyen-301/HydraLoop.git
cd HydraLoop
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

`npm run build` writes the CLI to `dist/` and the JSON Schema for `hydraloop.yaml` to `schema/hydraloop.schema.json`.

## Quick start

Run the built CLI from the repo folder.

```sh
node dist/cli/main.js --help
```

It lists the options and the commands:

```text
Usage: hydraloop [options] [command]

Options:
  -V, --version        output the version number
  --json               print the result as one JSON line
  --repo <owner/name>  the GitHub repo to act on
  --verbose            print more detail
  -h, --help           display help for command

Commands:
  version              print the HydraLoop version
  help [command]       display help for command
```

Print the version:

```sh
node dist/cli/main.js --version
```

```text
0.0.0
```

Each HydraLoop command takes `--json` and then prints one JSON line:

```sh
node dist/cli/main.js version --json
```

```text
{"ok":true,"text":"0.0.0","data":{"version":"0.0.0"}}
```

## Check hydraloop.yaml in your editor

`schema/hydraloop.schema.json` is a JSON Schema for `hydraloop.yaml`. The build makes it from the zod schema in `src/core/config/schema.ts`, and the package ships it. An editor that uses the YAML language server checks the file while you type when the file starts with this comment:

```yaml
# yaml-language-server: $schema=./node_modules/hydraloop/schema/hydraloop.schema.json
```

That path works once the package is installed in the repo. In a clone of this repo, use `./schema/hydraloop.schema.json`.

## The loop

The HydraLoop task runner builds this repo with the HydraLoop flow, one task per run, until the HydraLoop core can run the loop itself.

- Runbook: [.hydraloop/LOOP.md](.hydraloop/LOOP.md). Config: [hydraloop.yaml](hydraloop.yaml).
- Setup and the scheduled task prompt: [.hydraloop/ROUTINE.md](.hydraloop/ROUTINE.md).
- Decisions: [.hydraloop/DECISIONS.md](.hydraloop/DECISIONS.md). Memory: [.hydraloop/memory/](.hydraloop/memory/).
- Sweep: [.github/workflows/hydraloop-sweep.yml](.github/workflows/hydraloop-sweep.yml) restarts a chain that stopped with no reason.
