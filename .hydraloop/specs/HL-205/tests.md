# Tests: HL-205

Written by the tester before the code. Every test checks behaviour: the returned config and fields, the thrown `ConfigError` lines, and the warnings.

## Files

| File | Tests | What it covers |
| --- | --- | --- |
| `test/fixtures/config/global.yaml` | (fixture) | The stand-in for the design's global example. Every key in design.md "The data", all known, so it parses with no warnings. |
| `test/core/config/global-schema.test.ts` | 91 | The schema, the key lists, item 8 (one line per bad value), good values, item 11 (the custom phrase case). |
| `test/core/config/load-global.test.ts` | 73 | Items 1 to 7, 9 and 10. |
| `test/core/config/global-exports.test.ts` | 4 | Item 12. A new file, so the approved `exports.test.ts` stays as is. |

No existing test file or fixture is changed.

## The home folder rule

No test reads the real home folder. Each test makes a fresh temp folder with `fs.mkdtemp` under `os.tmpdir()` and removes it after. The user's home is `<temp>/user` and the default HydraLoop home is `<temp>/user/.hydraloop`. Every `loadGlobalConfig` call passes `userHome` and either `home` (with `env: {}`) or `env: { HYDRALOOP_HOME }`. Every `hydraloopHome` call passes `env` and `userHome`. No call leans on `process.env` or `os.homedir()`. Relative paths are built with `path.relative(process.cwd(), <temp path>)`, so they still point inside the temp folder. Time zones are named zones only (`UTC`, `utc`, `Europe/Berlin`, and the bad `Mars/Base`), never offsets.

## The fixture

`person.style` is `~/.hydraloop/style.md`, the form design.md names in "Which tests read which path". With `userHome` set to the temp user folder it means `<temp>/user/.hydraloop/style.md`. `parseGlobalConfig` keeps it as written and reads no file.

## Which test proves which item

`config.yaml` is the default file name of `parseGlobalConfig`. `~/.hydraloop/config.yaml` is the loader's label when the home folder is `<userHome>/.hydraloop`.

| # | File | Tests (describe block) | Input | Expected |
| --- | --- | --- | --- | --- |
| 1 | load-global | "item 1: parseGlobalConfig parses the fixture" | The fixture text; `version: 1`; `defaults: { daily_limit: 5 }`; `person.style: style.md` | Warnings `[]`. Config equals the fixture's YAML as written: version 1, person name/github/style/timezone, approvers, `github.transport` rest, the four defaults, `agents.claude-code.command` `claude -p`, models, never. No defaults filled (`{ version: 1 }` stays `{ version: 1 }`). No style file read, no warning. |
| 1 | global-schema | "the global schema" | `{}`, the fixture data, a partial `defaults` block, unknown keys | `{}` passes as `{}`. The data comes back as written. Unknown keys are kept. |
| 2 | load-global | "item 2: loadGlobalConfig loads a copy of the fixture" | The fixture copied to `<temp>/user/.hydraloop/config.yaml`, with and without `style.md`; the fixture in a home outside `userHome`; a file with no `person.style` | `config` equals `parseGlobalConfig`'s. `path` is `<home>/config.yaml`, `home` is the home folder, both absolute. `style` is the UTF-8 text as is; `stylePath` is `<temp>/user/.hydraloop/style.md`. With no style file: one warning `~/.hydraloop/config.yaml: person.style file ~/.hydraloop/style.md is not found; no style is used`, `style` null. No `person.style`: `style` and `stylePath` null. `GLOBAL_CONFIG_FILE` is `config.yaml`. |
| 3 | load-global | "item 3: no file gives null" | A home with no `config.yaml`; a home folder that does not exist (by `home` and by `HYDRALOOP_HOME`); no `HYDRALOOP_HOME` and no `<userHome>/.hydraloop` | `null` each time. |
| 4 | load-global | "item 4: the home folder" | `hydraloopHome` with `HYDRALOOP_HOME` set, unset, `undefined`, `""`, `"   "`, `"\t\n"`, relative, and a `userHome` with a trailing slash; the loader with env only, a blank env, `home` and env together, a relative env, a relative `home` | `HYDRALOOP_HOME` when set. Blank or unset gives `<userHome>/.hydraloop`. A relative value resolves against the current folder. The loader reads the env folder; a blank env is ignored; `options.home` wins over the env; `home` and `path` are absolute. |
| 5 | load-global | "item 5: a file that cannot be read" | A folder named `config.yaml`; a home path that is a file | `~/.hydraloop/config.yaml: cannot read it (EISDIR)`. `~/.hydraloop/config.yaml: cannot read it (ENOTDIR)`, not null. |
| 6 | load-global | "item 6: the label" | Homes inside and outside `userHome`; `userHome` with a trailing slash; a relative `userHome`; `<temp>/sonia/.hydraloop` with `userHome` `<temp>/son`; `parseGlobalConfig` with and without a file name | `~/.hydraloop/config.yaml: defaults.daily_limit must be 1 or more`, `~/config/hl/config.yaml: ...` inside; the absolute path outside and for `sonia`. A read error uses the same label. `parseGlobalConfig` uses `config.yaml`, or the name it is given in lines and warnings. |
| 7 | load-global | "item 7: empty files, non-maps and YAML errors" | `""`, only comments, only blank lines; a top-level list, number, text, `true`; a duplicate key, a bad indent, two documents, a missing alias | Empty: config `{}`, warnings `[]`, style null. Non-map: `<label>: must be a map of keys, not a list` (and `a number`, `text`, `true or false`). Syntax: `<label>: line L, column C: <words>` with the right line and column, one line, no schema lines. Two documents: `<label>: line 2, column 1: the file holds more than one document; keep one`. The loader's lines equal `parseGlobalConfig`'s with the label in front. |
| 8 | global-schema | "item 8: one line per bad value" and "item 8: good values pass as written" | 68 bad values, one per case (see below); good values | Exactly one line `config.yaml: <path> <phrase>` per case. Good values pass and stay as written. |
| 9 | load-global | "item 9: unknown keys warn and are kept" | Unknown keys at the top, in `person`, `notify`, `github`, `defaults`, `models`, and in two agent blocks; odd keys; an unknown tag | One warning each, in file order: `colour`, `person.nickname`, `notify.room`, `github.proxy`, `agents.claude-code.flags`, `agents.codex.model`, `defaults.weekly`, `models.extra`, `later`, each as `<file>: unknown key <path>; it is kept but not used`. The values stay in the config. Agent names, keys in `models.effort`, `models.roles`, `models.advisor`, and `notify` as a name never warn. Odd keys go in brackets (`["a.b"]`, `person["x y"]`). A YAML warning comes before the unknown keys. |
| 10 | load-global | "item 10: the style file" | `style.md` and `notes/style.md` (relative, also with a moved home); `~/notes/style.md`; an absolute path; `~son/style.md`; text with CRLF and no final newline; an empty file; missing files (relative, `~/`, absolute inside `userHome`, outside `userHome`, in a missing folder); a folder; `"~"` | Read from `<home>/...`, `<userHome>/...`, the absolute path, and `<home>/~son/style.md`, as is. Empty file gives `""`. Missing: `<label>: person.style file <shown path> is not found; no style is used`, with `~` shown inside `userHome` and the full path outside. A folder: `... cannot be read (EISDIR); no style is used`. `"~"` is `userHome` itself, so EISDIR with shown path `~`. The style warning comes after the YAML warning and the unknown keys. No style problem throws. |
| 11 | global-schema | "item 11: a custom issue with params.phrase" | Tiny zod schemas with `refine`, with `params: { phrase: true }`, `phrase: false`, other params, none; at `a`, `b.c` and the root | `a.yaml: a must be x`, `a.yaml: b.c must be x`, `a.yaml: must be x` with the flag. `a.yaml: a: must be x` without it. |
| 11 | (existing) | `schema.test.ts`, `schema-review.test.ts`, `load-repo.test.ts`, `issue-lines.test.ts`, `exports.test.ts` | Unchanged | They must pass as is. This proves the repo loader keeps its lines and warnings after the move to `parse-yaml.ts` and `kinds.ts`. |
| 12 | global-exports | "core exports for the global config" | `import * as core from src/core/index.js` | Has `globalConfigSchema`, `GLOBAL_CONFIG_KEYS`, `GLOBAL_BLOCK_KEYS`, `loadGlobalConfig`, `parseGlobalConfig`, `hydraloopHome`, `GLOBAL_CONFIG_FILE`, and still the repo API. Has none of `parseConfigText`, `line`, `command`, `duration`, `model`, `positiveInt`, `lines`, `commands`, `login`, `timeZone`. The types `GlobalConfig`, `GlobalConfigInput` and `LoadedGlobalConfig` import from the index (checked by `npm run typecheck`). |

The item 8 cases, all `config.yaml: <line>`:

- `version`: `0` gives `must be 1 or more`; `1.5` gives `must be a whole number`; `"1"` gives `must be a number, not text`.
- `person`: `Son` gives `must be a map of keys, not text`; no value gives `is empty; give it keys or remove the line`.
- `person.name`: `""`, `"  "`, two lines give `must be one line of text`; `5` gives `must be text, not a number`.
- `person.github`: `""`, `"  "`, `" son "`, two lines, `-son`, `son_x`, `son.x`, 40 characters give `must be a GitHub login`; `5` gives `must be text, not a number`. Good: `a`, `9lives`, 39 characters, `son--x`, `son-`.
- `person.style`: `" style.md "`, `""`, `"  "`, two lines give `must be one command line with no space at the start or end`; a bare `~` (YAML null) gives `is empty; give it text or remove the line`.
- `person.timezone`: `Mars/Base` and `" UTC "` give only `must be a time zone such as UTC or Europe/Berlin`, with no colon after the path; `""`, `"  "`, two lines give only `must be one line of text`; `5` gives `must be text, not a number`. Good: `UTC`, `utc` (kept as `utc`), `Europe/Berlin`.
- `approvers`: text gives `must be a list, not text`; `[son, -ann]` gives `approvers[1] must be a GitHub login`; `[""]` and `[" son "]` give `approvers[0] must be a GitHub login`; `[son, "  "]` and `[son, "ann\nbo"]` (two lines) give `approvers[1] must be a GitHub login`.
- `notify`: `email`, `channel: email`, `server: 3`, no channel, as in the repo file.
- `github`: `5` gives `must be a map of keys, not a number`; `transport: graphql` gives `github.transport must be one of: rest`.
- `defaults`: `review_rounds`, `daily_limit`, `stale_lock_minutes` at `0` give `must be 1 or more`; `daily_limit` `1.5` and `many`; `max_new_issues: -1` gives `must be 0 or more`; `defaults: 5`.
- `agents`: names `Claude`, `claude_code`, `1agent`, `-agent`, `"a.b"` give `agents.<name> is a key that must be a lower-case name such as claude-code` (`agents["a.b"]` for the dot); no command gives `agents.claude-code.command is required`; `""`, `"  "`, `" claude -p"`, two lines give the command message; `5`; an agent given as text; `agents` as a list.
- `models`: `default: opus`, `roles.reviewer: opus` give `must be agent/model`; `models: [a]`.
- `never`: text gives `must be a list, not text`; `[ok, ""]` and `[ok, "a\nb"]` (two lines) give `never[1] must be one line of text`; `["  "]` gives `never[0] must be one line of text`.
- Three bad values give exactly three lines. A bad value with an unknown key gives the line and no warning line.

## Memory applied

- `config/string-kinds.md`: every new string field (`person.name`, `person.github`, `person.style`, `person.timezone`, `approvers[]`, agent `command`, `never[]`) is tested with an empty value, only spaces, spaces at the ends (where the kind rejects them) and two lines.
- `config/name-kind-messages.md`: each new kind's exact phrase is checked (`must be a GitHub login`, `must be a time zone such as UTC or Europe/Berlin`, `is a key that must be a lower-case name such as claude-code`), and each bad value gives exactly one line. The time zone refine gives no second line for `""`, `"  "` or two lines, and its line has no colon.
- `config/zod-issue-internals.md`: before writing the item 8 and item 11 lines I printed the real zod 4.6.7 issues with `safeParse`: a `refine` with `params: { phrase: true }` gives `code: "custom"` with `params.phrase` set, and a bad record key gives `invalid_key` with the key in the path. I also checked `Intl.DateTimeFormat` in Node 22: `utc` and `europe/berlin` pass, `" UTC "`, `""` and `Mars/Base` throw.

## Fails first

`npx vitest run test/core/config/global-schema.test.ts test/core/config/load-global.test.ts test/core/config/global-exports.test.ts` on the branch before the code:

~~~
 FAIL  test/core/config/global-schema.test.ts [ test/core/config/global-schema.test.ts ]
Error: Cannot find module '../../../src/core/config/global-schema.js' imported from .../test/core/config/global-schema.test.ts
 FAIL  test/core/config/load-global.test.ts [ test/core/config/load-global.test.ts ]
Error: Cannot find module '../../../src/core/config/global-schema.js' imported from .../test/core/config/load-global.test.ts
 FAIL  test/core/config/global-exports.test.ts > core exports for the global config > exports the global API
AssertionError: expected { …(33), …(1) } to have property "globalConfigSchema"
 FAIL  test/core/config/global-exports.test.ts > core exports for the global config > exports the types
TypeError: Cannot read properties of undefined (reading 'parse')

 Test Files  3 failed (3)
      Tests  2 failed | 2 passed (4)
~~~

The two schema and loader files fail at import, since the modules do not exist. In the exports file, "does not export the parser or the kinds" and "still exports the repo API" pass today, as they should.

The old tests still pass. `npx vitest run` with the three new files left out:

~~~
 Test Files  12 passed (12)
      Tests  507 passed (507)
~~~

The full `npx vitest run`: `Test Files  3 failed | 12 passed (15)`, `Tests  2 failed | 509 passed (511)`.

After test spec review round 1 added six string cases to item 8 (`approvers[]` with `"  "`, `" son "` and two lines; `never[]` with `"  "` and two lines; an agent command of `"  "`), the three new files ran again. They still fail first, with the same output: the two schema and loader files fail at import (`Cannot find module '../../../src/core/config/global-schema.js'`), and global-exports gives `Tests  2 failed | 2 passed (4)`. The old tests still give `Test Files  12 passed (12)`, `Tests  507 passed (507)`.

To check that the tests agree with each other and with the design, I ran them against a throwaway sketch of the design in a scratch copy, outside the repo. All 162 new tests of the first version and all 507 old ones passed, and `npm run typecheck` passed. The sketch is not committed and is not the builder's code.

## Choices where design.md is open

- A bare `style: ~` is YAML null, not the text `~`. The test for "`~` expands to `userHome`" quotes it (`style: "~"`), and a bare `~` is an item 8 case: `person.style is empty; give it text or remove the line`.
- `style: "~"` points at `userHome`, a folder, so the expected warning is `cannot be read (EISDIR)` with the shown path `~`.
- An empty style file gives `style: ""`, not null: the text is read as is.
- A `custom` issue with the phrase flag at the root path reads the message alone, as the other phrases do. `phrase: false` or other params keep the colon: only `phrase: true` drops it.
- `GLOBAL_AGENT_KEYS` is named in "The data" but not in the Parts table or item 12, so no test imports it.
- The order of `GLOBAL_CONFIG_KEYS` and of each `GLOBAL_BLOCK_KEYS` list is not fixed by the design, so the tests compare them sorted.
- A home path that is a file gives `ENOTDIR` and throws, as design.md "Missing file" says. This is one more case than spec item 5 names.

## Approved test files

Approved by the test spec reviewer in round 2 (run 20261129-0517-fc97). Round 1 asked for six more string cases; round 2 approved. A spaces-at-the-ends case is tested only where the kind rejects it, as stated above.

| File | git hash-object |
| --- | --- |
| `test/fixtures/config/global.yaml` | `4af039f079906b479eb61cbdb4b460f408d5cda8` |
| `test/core/config/global-schema.test.ts` | `e62ae4020bc7aedab541f4fca77766627adf2704` |
| `test/core/config/load-global.test.ts` | `8dcf9927aa4698a8fc7e3d526e83ecc7cc17350a` |
| `test/core/config/global-exports.test.ts` | `295260824981233dd313942f5621ee5d9d22005a` |

## Added in review round 1

`test/core/config/global-review.test.ts` (13 tests; round 2 added the two U+2212 cases, which failed before the fix) covers the round 1 fixes: time zone offsets, a trimmed `HYDRALOOP_HOME` and `home`, a blank `home`, and the names the core exports. It is new; no approved test file changed. 9 of its tests failed before the fix, and all pass after.
