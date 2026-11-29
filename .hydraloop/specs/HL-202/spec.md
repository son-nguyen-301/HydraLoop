# Spec: HL-202

## Goal

A run gets the typed repo config from one call, or one plain line per problem, before it touches GitHub.

## In scope

- `src/core/config/load-repo.ts` and `src/core/config/issue-lines.ts`, as `design.md` says, re-exported from `src/core/index.ts`.
- `test/core/config/load-repo.test.ts` and the fixture `test/fixtures/config/broken.yaml`.
- Notes 1 to 3 from PR #391 on issue #22 (block-level unknown keys, the notify union, an empty block).

## Out of scope

- The CLI command `hydraloop config check` (HL-203).
- The global config and the merge (HL-205, HL-206).
- Checking `owner` as a GitHub login (note 4 on #22). Nothing here puts it in a REST path. The run carries the note to #54 (HL-308, `whoAmI`), the first task that compares `owner` with a GitHub login, with a `note` comment, and lists it under "Found, not fixed".
- Changing `test/fixtures/config/homereel.yaml` (an approved HL-201 test file) or the schema.
- Looking for `hydraloop.yaml` in parent folders.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `loadRepoConfig(dir)` on a folder holding a copy of `homereel.yaml` returns the config (for example `id` HR, `limits.daily` 20, `memory.dir` `.hydraloop/memory`), no warnings, and the absolute path of the file. The same on a copy of this repo's own `hydraloop.yaml` gives `planning` sprint and no warnings. |
| 2 | test | `loadRepoConfig` on a folder holding `broken.yaml` (copied as `hydraloop.yaml`) throws a `ConfigError` that is a `HydraError` with code `CONFIG_INVALID` and exit code 20. Its `lines` equal an exact list, and its `message` is those lines joined with "; ". `broken.yaml` holds at least: no `owner`; `limits.daily: "many"`; `trigger: nightly`; `notify: { channel: email }`; `shape:` with no value; `run.timeout: 1h30m`; a number in `checks`. The expected lines include `hydraloop.yaml: owner is required`, `hydraloop.yaml: limits.daily must be a number, not text`, `hydraloop.yaml: trigger must be one of: claude-routine, github-actions, local`, `hydraloop.yaml: notify.channel must be one of: agent-push, ntfy, telegram, none`, `hydraloop.yaml: shape is empty; give it keys or remove the line`, `hydraloop.yaml: run.timeout must be a duration such as 60s, 30m or 2h` and `hydraloop.yaml: checks[1] must be text, not a number`. |
| 3 | test | A YAML syntax error gives a line with its line and column: a bad indent, a duplicate key, an unclosed quote and a tab used as indent each give `hydraloop.yaml: line L, column C: <message>` with the right L and C and no code frame. Two syntax errors in one file give two lines. A file with a syntax error never reports schema lines. |
| 4 | test | An alias to a missing anchor gives one `CONFIG_INVALID` line naming the alias, not a raw throw. An empty file and a file of only comments give `hydraloop.yaml: the file is empty`. A top-level list gives `hydraloop.yaml: must be a map of keys, not a list`. |
| 5 | test | No `hydraloop.yaml` in the folder gives `CONFIG_INVALID` with `hydraloop.yaml: not found in <dir>`. A folder named `hydraloop.yaml` gives `CONFIG_INVALID` with a "cannot read it" line. Neither is a raw throw. |
| 6 | test | Unknown keys warn and still load: an unknown top-level key and an unknown key inside `merge`, `limits`, `notify` (block form) and `run` each give `hydraloop.yaml: unknown key <path>; it is kept but not used`, in file order, and the value stays in the config. Keys inside `models.effort` and `models.roles` do not warn. A file with only known keys gives no warnings. |
| 7 | test | Union lines pick the right branch: `notify: email` gives `notify must be one of: agent-push, ntfy, telegram, none`; `notify: { channel: ntfy, server: 3 }` gives `notify.server must be text, not a number`; `run.timeout: 0` gives `run.timeout must be 1 or more`; `models.advisor: opus` gives `models.advisor must be agent/model`; `models.advisor: { max_per_run: 0 }` gives `models.advisor.max_per_run must be 1 or more`. |
| 7b | test | Empty unions and odd keys: `notify:` with no value gives `notify is empty; give it keys or remove the line`; `run: { start: x, timeout: }` gives `run.timeout is empty; give it a whole number or text or remove the line`; `runbook: true` gives `runbook must be text or a number, not true or false`; `limits.daily: .inf` gives `limits.daily must be a number, not .inf`; a blank key in `models.effort` gives `models.effort["  "] is a key that must be one line of text`; an unknown top-level key `"a.b"` warns as `unknown key ["a.b"]`; a list used as a key writes nothing on stderr (spy on `process.emitWarning`). |
| 8 | test | Other kinds: a missing `repo` and `id` each give "is required"; `limits.daily: 1.5` gives "must be a whole number"; `limits.daily: 0` gives "must be 1 or more"; `paused: "yes"` gives "must be true or false, not text"; `owner: ""` and `runbook: "  "` give a line with the schema's own message; `limits:` with no value gives `limits is empty; give it keys or remove the line`; `owner:` with no value gives `owner is empty; give it text` (no "remove the line" for a required key); `after_merge: { poll: x }` gives `after_merge.wait_for is required`; `notify: { server: x }` gives `notify.channel is required`; `models: { effort: [a] }` gives `models.effort must be a map of keys, not a list`; `run: { start: x, timeout: 1.5 }` gives `run.timeout must be a whole number`. |
| 9 | test | `parseRepoConfig(text, "x.yaml")` gives the same result as the loader for the same text, with `x.yaml` at the start of each line. `loadRepoConfig`, `parseRepoConfig`, `ConfigError`, `issueLines` and `REPO_CONFIG_FILE` import from `src/core/index.ts`. |
| 10 | command | The checks pass: `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`. `npm run lint` is not added yet. |
