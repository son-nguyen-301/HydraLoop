# Investigation: HL-208

Run 20261211-0516-3e9d. Issue #29, story #25 (2.2), epic #19 (E2), Sprint 1.

## What exists today

- `src/core/config/load-global.ts` (HL-205): `hydraloopHome(env, userHome)` gives the HydraLoop home folder, `HYDRALOOP_HOME` (trimmed) when set and not blank, else `~/.hydraloop` (D-015). `loadGlobalConfig({ home, env, userHome })` reads `<home>/config.yaml`, gives null when it is missing, and throws `ConfigError` on any other problem. A private `shownPath(file, userHome)` shows the user's home as `~` in error lines.
- `src/core/config/parse-yaml.ts` (HL-205): `parseConfigText` parses with `parseDocument`, turns YAML errors into `<file>: line L, column C: <message>` lines (private `yamlLine`) and runs a schema. It only takes a map at the root ("must be a map of keys").
- `src/core/config/issue-lines.ts` (HL-202): `ConfigError` (code `CONFIG_INVALID`, one line per problem, D-013) and `issueLines(issues, input, file, schema)`, which names list indexes in brackets (`checks[1]`).
- `src/core/config/kinds.ts`: the shared value kinds (`line`, `command`, `login`, ...). `src/core/config/schema.ts` holds `TRIGGERS` (`claude-routine`, `github-actions`, `local`) and the `repo` rule `owner/name` with no part made only of dots.
- `src/core/index.ts` re-exports each config module. There is no `src/core/config/repos.ts` and nothing reads or writes `repos.yaml` yet.
- `yaml` 2.9.x (D-011) is installed. Probe in this run: `parseDocument` keeps comments and order on `toString()` after an item is pushed to or spliced from the root list. A comment right above the first list item (no blank line) belongs to that item, so a plain splice of that item drops the comment. An empty file and a file of only comments both give `contents: null`; the comments of the second sit in `doc.commentBefore` and survive when `contents` is set. A date such as `2026-12-11` parses as text (YAML 1.2 core schema).

## What the issue asks

1. `src/core/config/repos.ts` with `listRepos()`, `addRepo()` and `removeRepo()` for `~/.hydraloop/repos.yaml`: a list of `{ repo, path, trigger, added }`.
2. Refuse a duplicate repo with a clear message.
3. Keep the file's comments and order when writing, through the yaml document API.
4. Proof: `test/core/config/repos.test.ts` adds two repos, removes one and checks a comment is kept.

Story 2.2: "repos.yaml can be read and written, and keeps comments the owner added." D-024 names `repos.yaml` as one of the global files in `~/.hydraloop/`, for local runs. Later users in the plan: `init` adds a repo (HL-1129, E11), `status` lists them (E4), `sync` (E11) and `daemon` (E13) read the list. E11 also creates an empty `repos.yaml`.

## Depth

small, from the `size:small` label. One area (`src/core/config/`), no command, no decision change. It adds a new file format and a new API, so this run writes a short design and has a fresh reviewer approve it (LOOP.md section 1, phase 7: "when data or an API changes"). Spec and plan are short and self-checked (section 8).

## Open questions

None that stop the task. The design settles:

- The root of the file: a plain YAML list, as the plan says ("a list of").
- The value rule for each field (`repo`, `path`, `trigger`, `added`), and what `added` holds.
- What "duplicate" means: GitHub names are not case-sensitive, so `Son/Repo` and `son/repo` are the same repo.
- Which comments survive a remove (the probe above).
- The home folder rule: the same as the global config (D-015).
- The cloud rule: D-024 says the global files are for local runs. `repos.ts` is a file module; the commands that call it (`init`, `status`, `daemon`) are local.
