# HydraLoop planning

This folder holds the HydraLoop plan: the project, releases, sprints, epics, stories and tasks. The "Sync planning" workflow turns it into a Kanban board on GitHub.

The plan comes from the [HydraLoop plugin design](https://claude.ai/code/artifact/a14891a2-9485-4b29-bf29-a4291b30ccc4).

## What maps to what

| Jira | GitHub | Where it is set |
| --- | --- | --- |
| Project | GitHub Project "HydraLoop" (board) | `project.yaml` > `project` |
| Board columns | Project Status field: Backlog, Ready, In progress, In review, Done | `project.yaml` > `project.statuses` |
| Sprint | Milestone "Sprint N" with a due date and a goal | `project.yaml` > `sprints` |
| Release (fix version) | Draft GitHub release, `release:<version>` label and the project's Release field | `project.yaml` > `releases` |
| Epic | Issue `[Epic] E1 - ...` with the `epic` label | `epics/E*.yaml` |
| Story | Issue `[Story] 1.1 - ...` with the `story` label, sub-issue of its epic | `stories:` in each epic file |
| Task | Issue `HL-101 - ...` with the `task` label, sub-issue of its story | `tasks:` in each story |
| Blocks / is blocked by | `**Needs:** #n` line in the body and a GitHub "blocked by" link | `needs:` on a task |
| Priority | `P0` to `P3` label and the project's Priority field | `priority:` |
| Story points | The project's Points field | `points:` on a task |
| Component | `area:<name>` label | `area:` on an epic |

Task labels match what HydraLoop itself reads: `task`, `P0` to `P3`, `size:small|feature|full` and the `**Needs:**` line. So once HydraLoop runs, it can work on its own backlog.

## Files

- `project.yaml`: project, sprints, releases and areas.
- `epics/E01-*.yaml` to `epics/E14-*.yaml`: one file per epic, with its stories and tasks.
- `BACKLOG.md`: a made overview of the whole plan. Do not edit it by hand.
- `scripts/sync.mjs`: the sync script.

## Change the plan

1. Edit the YAML files.
2. Run `npm ci && npm run check` in `planning/`. It checks every required field, IDs, sprints, releases and `needs`.
3. Run `npm run preview` to see every issue body in `planning/preview/` and to rebuild `BACKLOG.md`.
4. Push. The workflow runs on every push that changes `planning/`.

The workflow only creates what is missing. It does not change issues that exist, so edits made on GitHub stay. To rewrite existing issues from the YAML, run the workflow by hand with "update" on.

A `needs:` entry may only name a task that comes earlier in the plan (an earlier epic file, or earlier in the same file).

## The project board

The board is a GitHub Project. Projects have only a GraphQL API, and the workflow's built-in token cannot create a project for a user account. So the board needs a personal token:

1. Create a classic personal access token with the `repo` and `project` scopes.
2. Add it to this repo as the Actions secret `PLANNING_TOKEN`.
3. Run the "Sync planning" workflow by hand (Actions > Sync planning > Run workflow).

The workflow then creates the project "HydraLoop", links it to this repo, sets the Status columns, adds the fields Level, Priority, Release and Points, and adds every issue. Items in the current sprint start in Ready. All other items start in Backlog.

GitHub has no API for views, so set the board view once by hand:

1. Open the project. On the first view, choose Layout > Board. Columns come from Status.
2. Add a view "Current sprint": Board, filter `milestone:"Sprint 1" -label:epic`.
3. Add a view "Backlog": Table, group by Milestone, sort by Priority.
4. Add a view "Roadmap": Roadmap, group by Release, filter `label:epic,story`.
5. In Workflows, turn on "Item added to project" (set Status to Backlog), "Item closed" (Done) and "Pull request merged" (Done). Turn on "Auto-add to project" with the filter `is:issue,pr is:open` for this repo.

Without the token, the rest still works: labels, sprints, releases, issues, sub-issues and links. You can also make the project by hand (New project > Board template), then run the workflow with the token to add every issue.

## Releases

Each release is a draft GitHub release. A draft does not push a tag. The owner publishes the release and pushes the tag by hand when the work is done.
