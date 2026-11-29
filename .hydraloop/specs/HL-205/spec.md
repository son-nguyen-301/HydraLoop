# Spec: HL-205

Depth small: self-checked, no stage reviewer (LOOP.md section 8). The design is approved by Son (PR #397, option a).

## Goal

Check and load the owner's global file, `~/.hydraloop/config.yaml`, so HL-206 can merge it into the repo config. `HYDRALOOP_HOME` moves the folder, so tests never read the real home folder.

## In scope

- `globalConfigSchema` with the keys in `design.md` ("The data"). Every key optional, no defaults, unknown keys kept (D-012).
- `loadGlobalConfig`, `parseGlobalConfig`, `hydraloopHome` and `GLOBAL_CONFIG_FILE`, as in `design.md` ("The interfaces" and "Rules").
- Reading `person.style` as plain text. A style problem is only a warning.
- The shared YAML parser `parse-yaml.ts` and the value kinds in `kinds.ts`, with no change to the repo loader's lines.
- The `custom` issue case with `params.phrase` in `issue-lines.ts`.
- The fixture `test/fixtures/config/global.yaml`, the stand-in for the design's example.

## Out of scope

- Merging the global file into the repo config, and the source of each value (HL-206).
- Skipping the global file in a cloud run (HL-207).
- Writing the file (`init --global`, HL-1103).
- Any CLI command.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `parseGlobalConfig` parses `test/fixtures/config/global.yaml` with no warnings, and the config holds the fixture's values as written, with no defaults filled. |
| 2 | test | `loadGlobalConfig` with a temp home and a temp `userHome` loads a copy of the fixture, and returns `path`, `home`, `style` and `stylePath`. |
| 3 | test | `loadGlobalConfig` returns null when `config.yaml` is missing, and when the home folder is missing. |
| 4 | test | `HYDRALOOP_HOME` moves the folder. A blank value is ignored. `options.home` wins over the env. `hydraloopHome` falls back to `<userHome>/.hydraloop`. A relative value resolves against the current folder. |
| 5 | test | Any other read error (a folder named `config.yaml`) throws `ConfigError` with `<label>: cannot read it (EISDIR)`. |
| 6 | test | The label shows `~` when the file is inside `userHome` (also with a trailing slash), and the absolute path when it is not (`/home/sonia` is not inside `/home/son`). |
| 7 | test | An empty file and a file of only comments give `{}` with no warnings. A non-map file and a YAML syntax error give the D-013 lines. |
| 8 | test | Bad values give one D-013 line each: version, `person.name`, `person.github` (`must be a GitHub login`), `person.style`, `person.timezone` (`must be a time zone such as UTC or Europe/Berlin`, one line per bad value), `approvers`, `notify`, `github.transport`, `defaults.*`, an agent name, an agent with no or a bad `command`, `models`, `never`. |
| 9 | test | Unknown keys warn at the top level, one level into each block, and at `agents.<name>.<key>`, in file order. Agent names never warn. |
| 10 | test | `person.style` is read as UTF-8 text, as is: a relative path from the home folder, a `~/` path from `userHome`, and an absolute path. A missing style file is a warning `<label>: person.style file <shown path> is not found; no style is used`, and `style` is null. Another read error is the "cannot be read (<code>)" warning. No style problem throws. |
| 11 | test | The repo loader keeps its lines and warnings: every HL-201 and HL-202 test passes as is. A `custom` issue with `params.phrase` reads `<path> <message>`; one without keeps `<path>: <message>`. |
| 12 | test | `src/core/index.ts` exports the global API (`globalConfigSchema`, `GLOBAL_CONFIG_KEYS`, `GLOBAL_BLOCK_KEYS`, `loadGlobalConfig`, `parseGlobalConfig`, `hydraloopHome`, `GLOBAL_CONFIG_FILE`) and not `parseConfigText` or the kinds. |
| 13 | command | `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` pass. `npm run lint` is not added yet (HL-103). |
| 14 | live | The design's own global example parses with no warnings: save it as `example.yaml`, run `npm run build`, then run `parseGlobalConfig` on it from `dist/core/index.js` (the exact command is in `evidence/14-live.txt`). Pass: it prints `[]` and throws nothing. Do not paste it over the fixture. This session cannot read the design doc. |
