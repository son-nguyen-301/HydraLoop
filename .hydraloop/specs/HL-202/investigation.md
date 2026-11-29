# Investigation: HL-202

Run 20261129-0311-2874. Issue #22, story #20 (2.1), epic #19 (E2), Sprint 1.

## What exists today

- `src/core/config/schema.ts` (HL-201, PR #391): `repoConfigSchema`, the `RepoConfig` type, `REPO_CONFIG_KEYS` (31 top-level keys) and `BLOCK_KEYS` (the known keys of the 10 object blocks; `notify` is its block form). Unknown keys are kept at every level (D-012). It reads no file and parses no YAML.
- `src/core/errors.ts`: `HydraError` with a code from the exit table. `CONFIG_INVALID` is 20 (D-008).
- `src/cli/output.ts` line 55: a thrown error prints on one line; newlines in the message become spaces (D-009).
- `src/core/index.ts` re-exports `errors.js` and `config/schema.js`.
- `test/fixtures/config/homereel.yaml`: the Homereel-shaped file. It is an approved test file of HL-201 (hash in `.hydraloop/specs/HL-201/tests.md`), and Son will paste the design's example over it (HL-201 item 12). This task reads it and does not change it.
- zod 4.6.7 and yaml 2.9.1 are installed (D-011).
- No loader, no `broken.yaml`, no `load-repo.test.ts` yet.

## What the probes showed (zod 4.6.7, yaml 2.9.1)

- A missing key gives `invalid_type`, message "Invalid input: expected string, received undefined". The plain words must come from the loader.
- A union gives one `invalid_union` issue at the union's path, with the inner issues of each branch in `errors`. `notify: { channel: email }` shows only "Invalid input" at `notify` unless the loader digs into the branches. The same holds for durations, `models.advisor` and `after_merge.done_when`.
- A block with no value (`limits:`) reads as null and gives "expected object, received null" at `limits`.
- `parseDocument` collects syntax errors with `linePos` (line and column, 1-based): `BAD_INDENT`, `DUPLICATE_KEY` (with `uniqueKeys`, the default), `MISSING_CHAR`, `MULTIPLE_DOCS`, `TAB_AS_INDENT`. Each message ends with " at line L, column C:" and a code frame.
- `toJS()` throws on an alias to a missing anchor (`a: *nope`) with no entry in `errors`. An unknown tag (`!foo`) is a warning, not an error.
- An empty file and a file of only comments give null. A top-level list gives an array.

## What the issue asks

`loadRepoConfig(dir)`: read `hydraloop.yaml` from the repo root, parse the YAML, run the schema, return the typed config. Each zod issue becomes one line like "hydraloop.yaml: limits.daily must be a number". A bad file throws `HydraError` `CONFIG_INVALID` with all lines. A YAML syntax error names its line and column. Unknown top-level keys come back as warnings.

The review of PR #391 left four notes on #22:
1. Warn on unknown keys inside each block too, with `BLOCK_KEYS`. In scope: a typo such as `merge.wait_for_cl` silently keeps the default.
2. A bad notify block must show the inner issue (`notify.channel` and the allowed channels). In scope: it is the union digging above.
3. A block with no value must say it is empty and how to fix it. In scope.
4. `owner` takes inner spaces. Check it as a GitHub login where it goes into a REST path. Out of scope: this loader puts nothing in a REST path. The run carries it to #54 (HL-308, `whoAmI`, Sprint 2), the first task that compares `owner` with a GitHub login, as a `note` comment, and lists it under "Found, not fixed" in the PR.

## Depth

small, from the `size:small` label. One area (`src/core/config/`), no new command, no change to an existing decision. It adds one new API (`loadRepoConfig`) and an error-line format that HL-203 and HL-205 will reuse, so this run writes a short design and has it reviewed (LOOP.md section 7: "when data or an API changes"). The format goes in `decisions.md` as a draft.

## Open questions

None that stop the task. Choices made in `design.md`:
- D-009 prints one line, so the thrown message joins the lines with "; ", and the error also carries the lines as a list for HL-203.
- The loader does not search parent folders. `dir` is the repo root.
