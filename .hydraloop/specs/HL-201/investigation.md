# Investigation: HL-201

## What exists today

- `package.json`: one dependency, `commander ~14.0.3`. No zod, no yaml.
- `src/core/index.ts` exports `./errors.js` only. `src/core/errors.ts` has `CONFIG_INVALID` (exit 20). There is no `src/core/config/`.
- `hydraloop.yaml` in this repo: a real config. Its header says the keys follow the design doc. Blocks: runbook, repo, runner, person, owner, approvers, notify, workdir, base, id, branch, found_id_start, trigger, setup, checks, rules, guard_paths, live, limits, planning, merge, memory, shape, smoke, never, paused. It has no models, run, ops, before_build or after_merge.
- Tests: `test/` has CLI and errors tests. Nothing for config.

## What the issue asks

One zod schema for the whole repo file, with `RepoConfig = z.infer<...>`. Every block in the design's Homereel example. Enums: trigger (claude-routine, github-actions, local), planning (queue, sprint), notify (agent-push, ntfy, telegram, none), after_merge.on_fail (stop-and-alert). Defaults for limits, merge.wait_for_ci, memory.dir and shape.review_rounds. repo, owner and id required; id is 2 to 5 capital letters; branch is a lower-case word. ops.allow is a list of exact command strings; ops.never is a list of text lines. models is a checked shape only. Add zod and yaml.

Story 2.1 (#20) lists the blocks: runbook, repo, owner, approvers, notify, id, branch, trigger, setup, checks, rules, guard_paths, live, limits, planning, merge, models, memory, shape, run, smoke, ops, before_build, after_merge, never and paused. Defaults: 3 review rounds, daily limit 30, stale lock 90 minutes, at most 3 new issues. An unknown top-level key gives a warning, not an error (the loader, HL-202, prints it; the schema must let it through).

Shapes of the later blocks, from the epics:
- `run` (E07 HL-706): start, wait_for, timeout, seed, stop.
- `after_merge` (E07 HL-711): wait_for (release or deploy), poll, every, timeout, done_when, on_fail.
- `ops` (E07 HL-715): setup, ready_line, allow, never.
- `before_build` (E07 HL-716): a list of commands.
- `models` (E14 story 14.1): default, effort, roles, advisor, escalate, fallback. A model is `agent/model`.

## Depth

feature. The issue has the `size:feature` label. It adds a new module and defines the config data, so it gets a design stage (LOOP.md section 7). No decision in `DECISIONS.md` changes, so a reviewer approves the design, not Son.

## Open questions, with the pick

- **The Homereel example cannot be read here.** It lives in the Claude Docs design doc, and this session has no Claude Docs connector. Pick: build the schema from the story's block list, the epics and this repo's `hydraloop.yaml`. Write a Homereel-shaped fixture from those sources, and also parse this repo's real `hydraloop.yaml`. Send Son a live check: the design's own example passes the schema.
- **Unknown keys.** Pick: the top level keeps unknown keys (the story wants a warning there). Inside a block, an unknown key is an error, so a typo like `limits.dailly` stops the run. `models` keeps unknown keys, since E14 gives it meaning.
- **zod 4 `.default()` on an object block.** zod 4 returns the default as is and does not run the inner defaults. Pick: use `.prefault({})` on a block, so a missing block gets every inner default. The inner fields use `.default()`.
- **runbook** is `0.1` in this repo's file, which YAML reads as a number. Pick: accept a string or a number, and keep it as a string.
