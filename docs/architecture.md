# HydraLoop architecture

HydraLoop is one small core with two front doors, thin adapters for each coding agent, and triggers that start each run. In the design, the core does every step with one right answer. The agent does only the steps that need judgment. All live state sits in GitHub.

This doc follows the [HydraLoop plugin design](https://claude.ai/code/artifact/a14891a2-9485-4b29-bf29-a4291b30ccc4) and the plan in [planning/](../planning/README.md). HydraLoop is early, so each part says what exists today and which epic builds the rest. [README](../README.md) has the short form, [CONTRIBUTING](../CONTRIBUTING.md) says how to add code, and [DECISIONS](../.hydraloop/DECISIONS.md) holds the decisions in force.

A line marked planned says what the plan in `planning/` holds today. It is not a rule in force. The task that builds the part makes it one, with a decision where it needs one.

## The parts at a glance

```text
 trigger (claude-routine | github-actions | local)
    |
    v
 agent (Claude Code, Codex, ...)      does the thinking steps:
    |                                  build, triage, review
    |  via its adapter (src/adapters/<agent>/)
    v
 CLI (src/cli/)        MCP server (src/mcp/)
    \                   /
     +----> core (src/core/)
              |  fixed steps: lock, pick, label, merge, chain
              v
           GitHub (REST only): issues, labels, PRs, comments with markers, milestones
```

## The split: fixed steps and thinking steps

A run is a list of phases. Each phase is either a fixed step or a thinking step.

- **Fixed steps** have one right answer: clear the `loop-go` label, check the lock, pick the next task, number an issue, post a marker, wait for CI, merge, close upward, chain. The core does them.
- **Thinking steps** need judgment: build, triage and review. The agent does them, following the runbook. The agent also writes the text inside investigate, shape and learn, such as the spec, the plan and a memory entry. The fixed part of each of those phases will be a core command (LOOP.md section 1).

This split is P-001 and hard rule 3. A model spends tokens on fixed work and can get it wrong, so fixed work moves into code. Today `.hydraloop/LOOP.md` section 1 lists each phase and, for each fixed step, the core command that will replace it.

## Core

`src/core/` holds the fixed steps. It never calls a model and never depends on an agent (hard rule 3). When it talks to GitHub (E3), it uses the REST API only, never GraphQL (hard rule 2, D-003), because cloud sessions block GraphQL. `test/core/github/no-graphql.test.ts` fails when a file under `src/` names GraphQL, `gh issue` or `gh pr`.

It reads the config and returns a result. Once the GitHub client lands (E3), it also reads and writes GitHub. The agent decides what to do with the result.

Today the core has:

- `src/core/errors.ts`: `HydraError` and the exit code table (D-008). An expected stop (lock held, nothing ready, limit, paused) has its own code, so a trigger tells a stop from a crash.
- `src/core/env.ts`: tells a cloud run from a local run (D-017).
- `src/core/log.ts`: the logger. It writes one line per call on stderr, so stdout stays clean for `--json`. `debug` writes only with `--verbose`. Each CLI handler gets it as `ctx.log`.
- `src/core/run-id.ts`: one run ID per process, such as `20261130-0941-359f`. `HYDRALOOP_RUN_ID` sets it, so the agent and the core share one ID in a run.
- `src/core/ids.ts`: task IDs, such as `HR-031`: the config `id`, a dash and a number padded to 3 digits that grows past 999 with no padding change. `formatTaskId` writes one, `parseTaskId` reads one from the start of a title (`HR-031 - Title`, `HR-031: Title` or `[HR-031] Title`), and `taskTitle` writes a title in the first form. An ID has one spelling, so `HR-31` is not one. From an ID, `branchFor` gives the task branch, such as `hr/031-add-a-link-checker` (the config `branch`, else `id` in lower case, as `push` reads it; an ASCII slug of the title, at most 50 characters in all), `specDir` gives the spec folder, `.hydraloop/specs/HR-031`, and `prTitle` gives an issue's title in the first form.
- `src/core/next-id.ts`: `nextFreeId`, the next free task ID. It lists every issue and PR in the repo, open and closed, through the GitHub client, reads the ID at the start of each title with the config `id`, and gives the highest number plus one, or `HR-001` when no title has one. It takes no lock of its own: the run lock keeps two runs from numbering at once.
- `src/core/config/`: loads, checks and merges `hydraloop.yaml` and the global file (D-011 to D-016).
- `src/core/markers/`: the marker kinds and their text (D-018, D-019).
- `src/core/never/builtin.ts`: the 7 built-in never-rules, each with an ID and one line of text, and `neverRulesText`, which adds the extra rules from config after them. No config value can remove a built-in rule.
- `src/core/never/check.ts`: `checkCommand`, which reads one shell command line and says which built-in never-rule it breaks, if any, with a fixed reason. It reads text only and guards against mistakes; it is not a sandbox. Callers: `hydraloop push` (`src/cli/commands/push.ts`), and later the Claude Code hook (HL-1013).
- `src/core/never/secrets.ts`: `scanSecrets`, which finds lines that hold what looks like a real token (GitHub, `sk-`, Slack, AWS `AKIA`, or long hex after a name with `key` or `token`), `addedLines`, which reads the added lines of a `git diff`, and `diffHeaderLines`, which gives the diff lines that name the files. A finding names the path, the line and the kind, never the token. Placeholders such as `xxxx` or `your-token-here` pass. It guards against mistakes; it is not a secret scanner. Caller: `hydraloop push`.
- `src/core/github/token.ts`: `getToken`, which finds the GitHub token in `GITHUB_TOKEN`, `GH_TOKEN`, then `gh auth token`, and caches it for the process. It never prints the token. No token is `GITHUB_ERROR`.
- `src/core/github/request.ts`: `request`, the one REST call to `https://api.github.com`. It retries a 5xx or a network error with waits of 2, 4, 8 and 16 seconds (a POST only when the caller says it is safe), waits out a rate limit under 5 minutes, and turns any other failure into `GitHubApiError` (`GITHUB_ERROR`) with the status and GitHub's message. `paginate` reads a whole list through it: it asks for 100 items a page, follows the `next` link of the `Link` header (read by `parseLinkHeader`) and can stop at a `limit`. It follows only links on `https://api.github.com`, never follows a link to a URL it already asked for, and stops with an error after 1000 pages.
- `src/core/github/client.ts`: the `GitHubClient` interface, the one way commands make their GitHub calls for one repo (the issue, label, PR, comment, CI, blocked-by and milestone calls), and `createClient`, which checks `config.repo` and the options and builds the real client. It reads no token. The plain data the calls give (`Issue`, `PullRequest`, `Comment`, `Label`, `Milestone`, `CheckState`) is in `types.ts`, with REST's snake_case field names. The real client is in `rest-client.ts`. Its issue calls (list, get, create, update, close) go through `request` and `paginate`, drop pull requests from the list, and refuse to change the title or body of an issue another user wrote unless forced. Its label calls add and remove labels on an issue or PR (a 404 on remove is fine), list the repo labels, and create only the missing labels of a set, never changing one the owner edited. The HydraLoop label set, with fixed colors, is in `labels.ts`. Its PR calls open a PR (not a draft unless asked), get one, list them by state or branch, mark one ready, and merge one at the head sha the caller checked. Mark ready fails while GitHub leaves the PR a draft, since the REST API cannot mark it ready. A merge GitHub refuses fails with a line that starts "GitHub did not merge". Its comment calls list the comments of an issue or PR, oldest first, add one, and change one. They refuse to change a comment another user wrote unless forced, as the issue calls do for issue text. Its blocked-by calls, in `dependencies.ts`, list the issues that block an issue, each with its state, and add or remove a blocked-by link by the blocker's issue number. Add and remove are safe to repeat: they read the list back to tell a link that is there already, or gone already, from a real failure. Each `Issue` carries `total_blocked_by`, GitHub's count of every blocker, open or closed (`null` for a PR). It can lag a new link and does not drop when a blocker closes, so 0 only lets a caller skip the list. `freshBlockers` reads the list every time and gives the open blockers; pick calls it just before it takes an issue. Its CI call, in `ci.ts`, gives the CI state of one commit from its check runs and commit statuses: `none` when there are neither, `failure` with the failed names when any check failed or was cancelled (a conclusion it does not know fails too), else `pending` while any runs, else `success`. The fake GitHub uses the same rule. Its milestone calls, in `milestones.ts`, list the milestones by state, close one at the end of a sprint, and find the current sprint: the open milestone with the nearest due date that is today or later, with today in the config time zone (UTC when none is given). A milestone with no due date is never current. The fake uses the same rule. `whoAmI` gives the login the client writes as: the `login` option when set, else `GET /user`, else, when GitHub says the token may not read `/user` (the 403 `Resource not accessible by integration`), the `GITHUB_ACTOR` env value. It reads it once and keeps it on the client. In GitHub Actions `GITHUB_ACTOR` is the user who started the workflow, not the bot, so the answer is not used to judge who wrote a text.

Planned: the GitHub calls and the fake (E3), the queue (E4), the loop commands such as run, claim, land and chain (E5), shape (E6), prove and verify (E7), memory (E8), the rules pack (E9), the push rules (E10), setup (E11) and model routing (E14). Model routing picks a model name from config for each step; the agent still makes the call, so the core still never calls a model.

## CLI and MCP server: two front doors

The CLI and the MCP server are two front doors to the same core. Neither holds fixed-step logic of its own (P-001). As planned, both give the same result: the MCP server runs the CLI's own handlers (E10, story 10.1).

- **CLI** (`src/cli/`): the `hydraloop` command. Each command is a `Command` in a registry (`src/cli/registry.ts`). A handler returns `{ ok, text, data }`. Plain output prints `text`; `--json` prints one JSON line. An error prints one line on stderr and exits with its code (D-008, D-009). Today it has `version`, `config check`, `config show` and `push`. `push` pushes one task branch to `origin` with `-u`, and refuses `main`, the default branch, a branch outside the config's prefix, any command `checkCommand` refuses, and a branch whose diff against `origin/<base>` adds a line or a file name that looks like a real token. A two-word name such as `config check` puts the command in a group. The word `help` and the global flags are reserved: `Registry.register` throws on them. Handlers get the version as `ctx.version`, so `version` and `--version` print one value. [CONTRIBUTING](../CONTRIBUTING.md) says how to add one.
- **MCP server** (`src/mcp/`, not built yet, E10): `hydraloop mcp` starts a stdio MCP server with one tool per run command. As planned in story 10.1, each tool returns the same JSON as the command's `--json`. Any agent that speaks MCP gets the same tools, so the server is built once and every adapter reuses it.

## Adapters

An adapter (`src/adapters/<agent>/`) is a thin layer that tells one coding agent how to call the core. It installs entry points such as skills, prompts, hooks and the MCP server config. It holds no loop logic (P-001), and the core never depends on an agent (hard rule 3).

Today `src/adapters/` is an empty stub; no adapter is built yet. Planned:

- **Claude Code** (E10): a plugin with the setup, run and status skills, a read-only reviewer subagent, a hook that blocks a push to main, a force-push, a tag and a release, and the MCP server config.
- **Codex, Gemini CLI and Antigravity** (E13), each with setup and run entry points and the MCP server. E13 also adds `hydraloop review --spawn`, so a reviewer can be a fresh process of another agent.

## Triggers

A trigger starts a run. A repo picks one with the `trigger` key in `hydraloop.yaml`: `claude-routine`, `github-actions` or `local` (`src/core/config/schema.ts`).

- **claude-routine**: a Claude routine on "Pull request: labeled" with `loop-go`, or Run now. Planned in E10: a 3-line prompt that runs `hydraloop run` and follows the plan it prints.
- **github-actions** (E13): a workflow on the `loop-go` label that starts the agent headless.
- **local** (E13): `hydraloop daemon` watches the repos in `~/.hydraloop/repos.yaml` and starts the agent headless or opens the IDE workflow.

Each run takes one task from pick to merge. After the merge, the run adds `loop-go` to the PR it merged, and that label starts the next run. That is the chain (LOOP.md section 17). A run that stops on purpose (sprint end, the daily limit, a question for the owner, a failed verify) adds no label, so the chain rests. The sweep (`.github/workflows/hydraloop-sweep.yml`) runs on a cron with no model and restarts a chain that stopped with no reason (LOOP.md section 19).

Today this repo uses a claude-routine trigger: the scheduled task "HydraLoop task runner" starts a cloud session, and the agent follows `.hydraloop/LOOP.md` step by step, fixed steps included, until the core can run the loop (D-001). `.hydraloop/ROUTINE.md` holds the steps that set up the task and the prompt it runs.

## State model

Live state lives in GitHub. History lives in merged PRs and closed issues. Of the loop's own records, the design keeps only `DECISIONS.md`, specs and memory in the repo. That comes from two owner decisions: there is no queue file (D-030) and no STATUS.md (D-031).

**Live state, in GitHub.** GitHub is the only task list.

- Issues are the tasks. Labels carry the type, priority, size and area. Milestones are the sprints (D-002). The `**Needs:**` line and blocked-by links say what a task waits on.
- A task PR is the work in progress.
- Comments carry HTML markers such as `<!-- hydraloop:claim run=... -->`. The markers say who holds a task (the lock), which stage it reached, and what waits on the owner (D-018, D-019).
- The `loop-go` label is the chain.

There is no queue file (D-030) and no status file (D-031). A file in the repo reaches the base branch only when a PR merges, so it could never be current, and each open PR would carry its own copy. When the queue lands (E4), the core computes the task order from GitHub each time it needs it.

**History, in merged PRs and closed issues.** A merged PR holds the diff, its spec folder, its proof table and its review rounds. The closed issue links to it.

**What the repo keeps.**

- `.hydraloop/DECISIONS.md`: the decisions in force, one row each. A task PR writes drafts in its spec folder; the run numbers them when the task lands (LOOP.md sections 9 and 15).
- Specs: `.hydraloop/specs/<ID>/`, one folder per task: the investigation, rules pack, spec, plan, test spec and evidence.
- Memory: `.hydraloop/memory/`, one file per entry, lessons and saved answers that later runs recall.

The repo also holds files the loop reads: `hydraloop.yaml`, which only the owner changes (hard rule 8), `CLAUDE.md`, which holds the hard rules, and `.hydraloop/principles.md` (how code is written).

## Config

Two files feed one typed config.

- `hydraloop.yaml` in the repo root: the repo's values, such as the checks, limits, owner paths and trigger. Only the owner changes it, in the owner's own PR (hard rule 8).
- `~/.hydraloop/config.yaml`: the owner's global file. Only a local run reads it. A cloud run reads only `hydraloop.yaml` (D-017).

The merge rule, where each value came from, and the error format are in D-013 to D-016 and `src/core/config/`.
