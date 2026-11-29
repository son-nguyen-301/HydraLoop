# Investigation: HL-205

Run 20261129-0435-140c. Issue #26, story #25 (2.2), epic #19 (E2), Sprint 1.

## What exists today

- `src/core/config/schema.ts` (HL-201, PR #391): `repoConfigSchema`, the value kinds (line, command, duration, model), and exported block schemas, among them `notifySchema` and `modelsSchema`. Unknown keys are kept at every level (D-012). `REPO_CONFIG_KEYS` and `BLOCK_KEYS` list the known keys.
- `src/core/config/load-repo.ts` (HL-202, PR #394): `loadRepoConfig(dir)` and `parseRepoConfig(text, file)`. It parses the YAML with `parseDocument`, turns syntax errors into `<file>: line L, column C: <message>`, rejects an empty file and a non-map, runs the schema, and warns on unknown keys at the top level and one level into each block. The helpers (`yamlLine`, `unknownKeys`, `messageOf`, `errorCode`, `unique`) are private to that file and tied to the repo schema's key lists.
- `src/core/config/issue-lines.ts` (HL-202): `ConfigError` (a `HydraError` with code `CONFIG_INVALID`, `lines` and a "; " joined message) and `issueLines(issues, input, file, schema)`. It already takes the schema as an argument, so it works for a second schema. A `custom` issue (from `refine`) has no plain phrase: it prints as `<path>: <message>`, with a colon.
- `src/core/index.ts` re-exports `errors.js`, `config/schema.js`, `ConfigError`, `issueLines` and `config/load-repo.js`. `test/core/config/exports.test.ts` checks the helpers `formatPath` and `kindOf` stay inside.
- D-013 sets the line format for config problems and unknown-key warnings.
- No global schema, no global loader, no `test/fixtures/config/global.yaml` yet.

## Sources for the global file

The design's global example lives in the Claude Docs design doc. This session cannot read it: the Artifact read gives only the viewer, and there is no Claude Docs connector. HL-201 hit the same wall (its investigation, "Open questions"). The keys come from these sources instead:

- Issue #26: version, person, notify, github.transport, defaults, agents, models, never.
- Story #25 (2.2): person holds name, github, style and timezone. The owner sets "my name, approvers, alert channel and default limits" once.
- E11 HL-1102 and HL-1103: approvers default to the owner; the alert channel is agent-push, ntfy, telegram or none with the topic or chat; the defaults are review_rounds 3, daily_limit 30, stale_lock_minutes 90, max_new_issues 3.
- E11 HL-1104: the agents block holds each agent's headless command, "for example claude-code with command claude -p".
- E11 HL-1117 and E3 story 3.1: `github.transport: rest` is the only transport.
- E14 story 14.1: the global models block has the same shape as the repo one; the repo value wins per key.
- E2 HL-206: the merge maps `person.github` to `owner`, `defaults.review_rounds` to `limits.review_rounds`, `defaults.daily_limit` to `limits.daily`. It records where each value came from (repo, global, default).

## What the issue asks

1. `src/core/config/global-schema.ts`: the zod schema for `~/.hydraloop/config.yaml`.
2. `src/core/config/load-global.ts`: `loadGlobalConfig()`, which returns null when the file is missing. `HYDRALOOP_HOME` moves the folder, so tests never touch the real home folder.
3. Read `style.md` as plain text when `person.style` points to it. A missing style file is a warning.
4. Proof: `test/core/config/load-global.test.ts` parses the design's global example and returns null for no file.

## Depth

small, from the `size:small` label. One area (`src/core/config/`), no new command, no change to a decision in force. It adds a new data format (the global file) and a new API (`loadGlobalConfig`), so this run writes a short design and has it reviewed (LOOP.md section 1, phase 7: "when data or an API changes"). Spec and plan are short and self-checked (section 8).

## Open questions

None that stop the task. Choices made in `design.md`:

- The design's own example cannot be read. Build the fixture from the sources above and send Son a live check. (Replaced in review round 1: Son runs `parseGlobalConfig` on the example as `evidence/14-live.txt` says, and does not paste it over the fixture.) Unknown keys only warn (D-012), so an extra key in the design's example still parses.
- `approvers` is not in the issue's key list but is in the story. Add it as an optional top-level key.
- The global schema fills no defaults, so HL-206 can tell a global value from a built-in default.
- The YAML and unknown-key code in `load-repo.ts` moves to one shared parser, so both loaders give the same lines (D-013).
