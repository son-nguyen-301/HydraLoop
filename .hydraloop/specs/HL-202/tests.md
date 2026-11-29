# Tests: HL-202

All tests are in `test/core/config/load-repo.test.ts`, one `describe` per acceptance item 1 to 9 (7b has its own). They import from `src/core/index.ts`. The bad file for item 2 is `test/fixtures/config/broken.yaml`. `homereel.yaml` is read, not changed.

Each test that needs a file writes it as `hydraloop.yaml` in a fresh folder from `fs.mkdtemp(os.tmpdir())`, and the folder is removed after the test. No network, no GitHub, no model.

"base" below means the three required keys: `repo: son-nguyen-301/HydraLoop`, `owner: son-nguyen-301`, `id: HL`, on lines 1 to 3. Most cases add lines after it. Every line below starts with `hydraloop.yaml: `; the tables leave that out.

Every failing load is checked the same way first: it throws a `ConfigError` (not a raw error) with code `CONFIG_INVALID`, at least one line, no line holding a line break, and a `message` equal to the lines joined with "; ".

101 tests in all.

## Which test proves which item

| Item | Tests | Input | Expected |
| --- | --- | --- | --- |
| 1 | item 1 (5) | A copy of `homereel.yaml`; a copy of this repo's `hydraloop.yaml`; the base in a folder named by a relative path; the base alone. | homereel: `id` HR, `limits.daily` 20, `memory.dir` `.hydraloop/memory`, no warnings, `path` is absolute and equals `<dir>/hydraloop.yaml`, and `config` equals `repoConfigSchema.parse` of the file. Own file: `planning` sprint, `id` HL, `limits.daily` 30, no warnings. Relative folder: `path` is still absolute. Base alone: the limits, merge, memory and shape defaults, no warnings. |
| 2 | item 2 (5) | `broken.yaml` copied as `hydraloop.yaml`. It has no `owner`, and holds `notify: { channel: email }`, `trigger: nightly`, `checks: [npm test, 5]`, `limits.daily: "many"`, `shape:` with no value, `run.timeout: 1h30m`, and the unknown key `colour`. | First a check that the fixture holds each of those. Then `lines` equal, in this order: `owner is required`; `notify.channel must be one of: agent-push, ntfy, telegram, none`; `trigger must be one of: claude-routine, github-actions, local`; `checks[1] must be text, not a number`; `limits.daily must be a number, not text`; `shape is empty; give it keys or remove the line`; `run.timeout must be a duration such as 60s, 30m or 2h`. `message` is those joined with "; ". The error is a `HydraError`, code `CONFIG_INVALID`, `exitCode` 20, `name` "HydraError", and `toHydraError` returns it as is. No line names `colour`; base without owner plus `colour: blue` gives only `owner is required`. `new ConfigError(["a.yaml: x is required", "a.yaml: y is required"], { cause })` joins the two with "; " and keeps the cause. |
| 3 | item 3 (7) | Base plus: `limits:` with `daily` at 4 spaces and `review_rounds` at 2 (bad indent); a second `owner:` (duplicate key); `person: "Son` with no closing quote; `limits:` then a tab before `daily: 5`; the duplicate owner and the tab together. Also `repo: a/b`, `repo: c/d`, `limits: { daily: many }` with no owner or id. Also base, `---`, `repo: c/d`. | One line each, at line 6 column 1, line 4 column 1, line 6 column 1, line 5 column 1. Two errors give two lines, at 4,1 and 6,1. The file with no owner gives one line only (2,1): no schema lines. Each line is `line L, column C: ` then yaml's first line with no code frame: no line break, no `^`, no trailing " at line L, column C:" and no trailing colon. yaml's own words are not checked. Two documents give exactly `line 4, column 1: the file holds more than one document; keep one`. |
| 4 | item 4 (7) | Base plus `person: *nope`; an empty file; a file of two comments; a file of blank lines; `- a`, `- b`; `5`; `hello`; `true`; base plus `person: !foo Son`. | The alias gives one line that starts with `hydraloop.yaml: ` and names `nope`. The three empty files give `the file is empty`. The list gives `must be a map of keys, not a list`; the number, text and true give `not a number`, `not text`, `not true or false`. The unknown tag loads (`person` is Son) with one warning at line 4 column 9 that names `!foo`, in the syntax line form. |
| 5 | item 5 (3) | An empty folder; a folder that does not exist; a folder with a folder named `hydraloop.yaml` in it. | `not found in <dir>` for the first two, with the folder path as given (absolute here). The third gives one line matching `cannot read it (E...)` (EISDIR on Linux). |
| 6 | item 6 (16) | Base plus `colour: blue`, `merge.wait_for_cl`, `limits.weekly`, `notify.room` (block form), `run.port`, `models.effort` and `models.roles` keys, and `later: 1` at the end. Then each of the 10 blocks in `BLOCK_KEYS` with `extra: 1`. Then free keys in `models.effort`/`roles`, extra keys in `models.advisor`/`escalate`, `notify: ntfy`, and known keys only. | Warnings, exactly and in file order: `unknown key colour`, `merge.wait_for_cl`, `limits.weekly`, `notify.room`, `run.port`, `later`, each as `unknown key <path>; it is kept but not used`. `later` comes last, so all top-level keys first is wrong. The values stay in the config and the defaults still fill (`merge.wait_for_ci` true). Each block gives `unknown key <block>.extra; ...`. The rest give no warnings. |
| 7 | item 7 (8) | Base plus `notify: email`; `notify: { channel: ntfy, server: 3 }`; `run.timeout: 0`; `models.advisor: opus`; `models.advisor: { max_per_run: 0 }`; `after_merge.done_when: 5`; `run.timeout: true`; `after_merge.every: 1h30m`. | `notify must be one of: agent-push, ntfy, telegram, none`; `notify.server must be text, not a number`; `run.timeout must be 1 or more`; `models.advisor must be agent/model`; `models.advisor.max_per_run must be 1 or more`; `after_merge.done_when must be text or a map of keys, not a number`; `run.timeout must be a whole number or text, not true or false`; `after_merge.every must be a duration such as 60s, 30m or 2h`. One line each. |
| 7b | item 7b (14) | Base plus `notify:` with no value; `run.timeout:` with no value, in block and flow form; `runbook: true`; `limits.daily` `.inf`, `-.inf`, `.nan`; `"  ": low` in `models.effort`; `"a.b c": ""` in `models.effort`; `rules.hard: [x, ""]`. Unknown top-level keys `"a.b"`, `"a b"`, `"a\nb"`, `a-b_1`. A list used as a key (`? [a, b]`). | `notify is empty; give it keys or remove the line`; `run.timeout is empty; give it a whole number or text or remove the line` (both forms); `runbook must be text or a number, not true or false`; `limits.daily must be a number, not .inf` (and `-.inf`, `.nan`); `models.effort["  "] is a key that must be one line of text`; `models.effort["a.b c"] must be one line of text`; `rules.hard[1] must be one line of text`. Warnings `unknown key ["a.b"]`, `["a b"]`, `["a\nb"]` (the two characters `\n`, on one line), `a-b_1`. The list key calls neither `process.emitWarning` nor `console.warn`, and warns as `unknown key ["[ a, b ]"]`. |
| 8 | item 8 (22) | Owner only. Base plus `limits.daily` 1.5 and 0; `limits.max_new_issues: -1`; `paused: "yes"`; `owner: ""`; `runbook: "  "`; `person: "  "` and a two-line person; `memory.dir: ""`; `id: hl`; `limits:` and `owner:` with no value; `after_merge: { poll: x }`; `notify: { server: x }`; `run` with no start; `models.effort: [a]`; `checks: npm test`; `limits: 5`; `limits: [1]`; `run.timeout: 1.5`. Then `after_merge.wait_for:` and `notify.channel:` with no value. | `repo is required` then `id is required`. Then one line each: `limits.daily must be a whole number`; `limits.daily must be 1 or more`; `limits.max_new_issues must be 0 or more`; `paused must be true or false, not text`; `owner must be one command line with no space at the start or end`; `runbook must be one line of text`; `person must be one line of text` (twice); `memory.dir must be one line of text`; `id must be 2 to 5 capital letters`; `limits is empty; give it keys or remove the line`; `owner is empty; give it text`; `after_merge.wait_for is required`; `notify.channel is required`; `run.start is required`; `models.effort must be a map of keys, not a list`; `checks must be a list, not text`; `limits must be a map of keys, not a number`; `limits must be a map of keys, not a list`; `run.timeout must be a whole number`. The two empty name lists start with `<path> is empty; give it ` and do not say "remove the line" (the kind word for a name list is not fixed by the design). |
| 9 | item 9 (14) | The API from `src/core/index.ts`. `homereel.yaml` plus `colour: blue`. `broken.yaml` with no file name. Seven texts (broken.yaml, two syntax errors, two documents, a missing alias, an empty file, a list, a missing repo and id) with `x.yaml`. Base plus `colour` and `merge.wait_for_cl` with `x.yaml`. `issueLines` on the schema issues of `broken.yaml`. | `REPO_CONFIG_FILE` is `hydraloop.yaml`; `loadRepoConfig`, `parseRepoConfig` and `issueLines` are functions; a `ConfigError` is a `HydraError`. `parseRepoConfig` gives the loader's config and warnings (`unknown key colour`). With no file name its lines equal item 2's. With `x.yaml` each text throws at once (no promise) and gives the loader's lines with `x.yaml: ` in place of `hydraloop.yaml: `. The warnings start with `x.yaml: ` too. `issueLines(issues, data, "hydraloop.yaml")` equals item 2's lines, and `"a.yaml"` changes only the start. Each issue given twice still gives each line once. No issues give no lines. |

Item 10 is a command proof, not a test.

## How the expected lines were found

- Line and column: each syntax case was run through yaml 2.9.1 `parseDocument(text, { logLevel: "error" })`, and the test uses `linePos[0]` of each error. The bad indent case gives `BAD_INDENT`; a deeper indent on the second key gives two other errors, so it was not used.
- Schema lines: each input was run through `repoConfigSchema.safeParse` (zod 4.6.7) and the line worked out from the rules in `design.md`. Where `spec.md` or `design.md` gives a line, the test uses it as written.
- zod reports the issues in the order of the schema's keys, not the file's. So the item 2 lines follow `repoConfigSchema`: owner, notify, trigger, checks, limits, shape, run.

The tester also wrote a scratch loader from `design.md`, in a copy outside the repo. All 101 tests pass on it and `tsc -p tsconfig.test.json` is clean. Eight changes to the scratch loader each made tests fail: keeping yaml's code frame (8 fail), no dedupe (1), yaml's default log level (1, the list key), always taking the last union branch (5), only the first syntax error (1), no block warnings (12), dotted paths for odd keys (5), no empty check (10).

One thing for the builder: `design.md` says a field's `_zod.optin` is `"optional"` for optional, default and prefault keys. In zod 4.6.7 it is `"optional"` for `.optional()` and `"defaulted"` for `.default()` and `.prefault()` (limits, shape, memory, merge). A check for `=== "optional"` drops "or remove the line" from `shape:` and `limits:`, and items 2 and 8 fail.

## Run before the build

`src/core/config/load-repo.ts` and `issue-lines.ts` do not exist yet, so every test that calls the API fails. The one that passes only checks that `broken.yaml` holds the problems item 2 lists.

~~~
$ npx vitest run test/core/config/load-repo.test.ts
 FAIL  test/core/config/load-repo.test.ts > item 1: a good file loads > homereel.yaml gives the config, no warnings and the absolute path
TypeError: loadRepoConfig is not a function
 ❯ test/core/config/load-repo.test.ts:114:44
...
 Test Files  1 failed (1)
      Tests  100 failed | 1 passed (101)
~~~

`npm run typecheck` exits 2 with 6 errors, all in the new test and all from the missing module: TS2305 or TS2724 (`src/core/index.js` has no exported member) for `ConfigError`, `REPO_CONFIG_FILE`, `issueLines`, `loadRepoConfig`, `parseRepoConfig` and `LoadedRepoConfig`.

~~~
$ npm run typecheck
test/core/config/load-repo.test.ts(13,3): error TS2305: Module '"../../../src/core/index.js"' has no exported member 'ConfigError'.
test/core/config/load-repo.test.ts(18,3): error TS2724: '"../../../src/core/index.js"' has no exported member named 'loadRepoConfig'. Did you mean 'RepoConfig'?
test/core/config/load-repo.test.ts(23,15): error TS2305: Module '"../../../src/core/index.js"' has no exported member 'LoadedRepoConfig'.
~~~

The rest of the suite still passes: `npx vitest run --exclude test/core/config/load-repo.test.ts` gives 9 files, 393 tests passed. `npm run build` passes.

## Approved test files

Approved by a fresh test spec reviewer in run 20261129-0412-ddaf (round 1). The build must not change these.

| File | git hash-object |
| --- | --- |
| `test/core/config/load-repo.test.ts` | `49c0e494c7e1e746a202c13d6aa2177a070962d7` |
| `test/fixtures/config/broken.yaml` | `05dfdb5c07c0f886e70e3c5bd15d9ab7d81914a4` |

The reviewer left three optional notes, not changed here: the 10 blocks in the item 6 test are listed by hand (a new block in `BLOCK_KEYS` gets no warning test); yaml puts an unclosed quote at the line after the file ends, not at the quote; `runbook: 1.0` in `broken.yaml` is valid and has no comment.
