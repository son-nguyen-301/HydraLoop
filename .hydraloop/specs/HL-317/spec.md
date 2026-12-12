# Spec: HL-317 Scene builder for tests

## Goal

A test sets up a repo in a few lines: `scene().task(...).pr(...).claim(...).build()`. It gets a `FakeGitHub` with that state and a map of names to numbers. The setup writes nothing to the fake's `writes` log.

## In scope

- `test/support/scene.ts` (new): `scene(options?)`, the `Scene` builder, its option types and `SceneResult`.
- `test/support/scene.test.ts` (new): the acceptance tests.
- A draft decision in `decisions.md`.

## Out of scope

- Any change to `FakeGitHub`, `src/`, docs or old tests.
- Labels with colors, CI seeds and other seed calls not listed below. A test calls `gh.seedLabel` or `gh.seedCi` on the built fake for those.

## The builder

`scene(options?: FakeGitHubOptions): Scene` makes a new `FakeGitHub` with the options and an empty name map. Each builder call seeds the fake at once through its seed calls (never a write call) and gives the same builder back, so calls chain.

A **ref** is a name given earlier in the scene (a string), or a number. A name is looked up in the map. A number is passed to the fake as it is. A string that is not a name throws `Error` `scene: no name "<name>"`.

A **name** is set by the `name` option, else by the call's default below. A name that is already in the map throws `Error` `scene: the name "<name>" is taken`, and the call seeds nothing.

### Calls

1. `issue(title, options?)`: `seedIssue` with the title and the options `body`, `state`, `author`, `labels`. Options `milestone` (a ref or `null`) and `blockedBy` (a list of refs). Each blocker is linked with `seedBlockedBy(issue, blocker)`, in list order. Default name: the task ID at the start of the title (as `parseTaskId` reads it, with the prefix taken from the title: 2 to 5 capitals), else the whole title.
2. `task(id, title, options?)`: an issue titled `taskTitle(id, title)` (`<id> - <title>`). Labels: `task`, then `priority` if given (`P0` to `P3`), then the `labels` option. Option `needs` (a list of refs): the body starts with the line `**Needs:** #a, #b` (the numbers), then a blank line and the `body` option when given (with no `body`, the body is that line alone); each one is also a blocked-by link, before the `blockedBy` refs. Default name: `id`. Other options as `issue`.
3. `pr(title, head, options?)`: `seedPullRequest` with the title, the head and the options `base`, `body`, `draft`, `state`, `merged`, `author`, `labels`, `head_sha`, `mergeable`, `mergeable_state`. Default name: `head`.
4. `comment(target, body, options?)`: `seedComment(target, { body, author, created_at })`. `target` is a ref. Gets a name only when `name` is given; its value in the map is the comment id.
5. `claim(target, options)`: a comment on `target` with the body `Claimed by a HydraLoop task runner run at <at>. <marker>`, where the marker is `writeMarker('claim', { run, at })`. Options: `run` (required), `at` (default: the fake's clock as ISO UTC with no milliseconds), `author`, `name`. The comment's `created_at` is `at`.
6. `parked(title, head, options)`: a PR as `pr`, then a comment on it with the body `Ask <approver>: approve this design? <marker>`, where the marker is `writeMarker('parked', { run, at, approver })`. Options: the `pr` options, plus `run` and `approver` (required), `at` (default as `claim`). The comment's author is the PR's `author` option, else the repo owner, and its `created_at` is `at`. Default name: `head` (the PR).
7. `milestone(title, options?)`: `seedMilestone` with the title and the options `state`, `due_on`. Default name: `title`.
8. `blockedBy(target, blocker)`: `seedBlockedBy` on the two refs.
9. `advance(ms)`: `gh.advance(ms)`.
10. `build(): SceneResult`: gives `{ gh, numbers }`. `numbers` is a frozen object with no prototype, from name to number (issue, PR, milestone number, or comment id). Any builder call after `build`, `build` too, throws `Error` `scene: already built`.

Errors from the fake (an unknown number, a self link, a bad time) pass through as they are.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/support/scene.test.ts` builds a scene with 3 issues, a PR and a claim, and checks the fake state: the issues and the PR by number, title, labels and state; the claim comment's body, author and time; the claim marker read back with `parseMarkers`; the name map; and an empty `writes` log. |
| 2 | test | The task helper: title `<id> - <title>`, labels `task` and the priority, the `**Needs:**` line with numbers, and blocked-by links seen through `listBlockedBy` and `blockedBySummary`. |
| 3 | test | The parked helper: an open PR and a comment whose `parked` marker reads back with `run`, `at` and `approver`. |
| 4 | test | Refs and names: a ref by name and by number; the default names; a `name` option; a taken name and an unknown name throw with the messages above; a call after `build` throws. |
| 5 | test | Milestones: an issue in a milestone given by name; the milestone's counts; `currentMilestone` finds it at the fake's clock. |
| 6 | command | `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` pass. `cd planning && npm run check` passes. |
| 7 | command | `git diff --name-only origin/main...HEAD` lists only `test/support/scene.ts`, `test/support/scene.test.ts`, files under `.hydraloop/specs/HL-317/` and files under `.hydraloop/memory/` (not `archive/`). |
