# Tests: HL-206

Written by the tester before the code. Every test checks behaviour: the merged config, the source map, the thrown value, the loader results and the frozen state. No test reads a home folder or the env. The merge tests build both inputs in code, or parse the fixture text with `parseRepoConfig` and `parseGlobalConfig`. The loader tests that need a file write it to a fresh temp folder and remove it after.

## Files

| File | Tests | What it covers |
| --- | --- | --- |
| `test/core/config/merge.test.ts` | 84 | Items 1 to 9 and 11: `mergeConfig` and `CONFIG_FIELD_MAP`. |
| `test/core/config/merge-loaders.test.ts` | 13 | Items 10 and 12: `input` from the repo loaders, `parseGlobalConfig` unchanged, the core exports. |

No existing test file or fixture is changed.

## Which test proves which item

"Base" is the repo input `{ repo: "son/app", owner: "son", id: "AP" }`. Sources are compared as whole objects (`toEqual`), or as the entries under one prefix (`never`, `limits`, `models`).

| # | File | Describe block | Input | Expected |
| --- | --- | --- | --- | --- |
| 1 | merge | "item 1: a repo value wins" | One case per fill row (14): base plus the repo field, and a global file with a different value at the mapped field. Repo `max_new_issues: 0`. Repo `notify` block or name against a global block. Repo `approvers` and `models.effort` against longer global ones. Base with every fill field set, and a global file with every field. | The value at the repo path deep-equals the repo value, and its source is `repo`. `0` wins. `notify`, `approvers` and `models.effort` hold no global part. With every field set, the config equals `repoConfigSchema.parse(repo)` and no source is `global`. |
| 2 | merge | "item 2: the global file fills gaps" | The same 14 cases with base only. The owner case uses `{ repo, id }` cast to `RepoConfigInput`. No `limits` block, and `limits: {}`, with all four `defaults`. Global `max_new_issues: 0`. Repo `person: undefined` and `limits.daily: undefined`. No owner and no `person.github`. | The value is the global value, with source `global`. `person.github` fills `owner`. All four limits are `global` in both gap cases. `0` fills. A key holding `undefined` is a gap. The whole merged config equals the expected object. No owner and no `person.github`, with a global file or with `null`, throws. |
| 3 | merge | "item 3: the never lists are joined" | Repo `[repo one, repo two]` and global `[global one, global two]`; an item in both; duplicates inside each file; `Publish to npm` against `publish to npm` and `Publish to npm ` (end space); repo `[]`; no repo key; no global list; both empty; repo `[]` with `null`; neither file. | Repo items first, then global, each in order. First one kept, `===` only. `never[i]` is `repo` for repo items (also one in both) and `global` for the rest. Repo `[]` gets the global items. An empty merged list gives `never: []` and the one entry `never: repo`. Neither file: no `never` key and no `never` source. |
| 4 | merge | "item 4: defaults" | Base with a global file that sets no fill field; repo `limits.daily: 5` and global `defaults.review_rounds: 9`; global `daily_limit: undefined`; base with `checks`, `limits.daily` and `merge.method`, with `null`; the Homereel input with `null`; `{}` against `null`. | `limits.daily` 30, `merge.wait_for_ci` true, `memory.dir` `.hydraloop/memory`, `shape.review_rounds` 2, each `default`. One block mixes `repo`, `global` and `default`. With `null` the config equals `repoConfigSchema.parse(repo)` and the exact source map has only `repo` and `default`. Homereel with `null` equals its parsed config. `{}` gives the same result as `null`. |
| 5 | merge | "item 5: models merge per key" | Repo `models.default`, global `models.default` and `models.roles`; repo `roles` and `escalate`, global `effort`, `advisor` and `fallback`; repo `models: {}`; neither file. | `models` is `{ default: repo value, roles: global value }`, sources `models.default: repo`, `models.roles: global`. Each key keeps its own source. `models: {}` is a gap. Neither file: no `models` key and no `models` source. |
| 6 | merge | "item 6: what is not mapped" | A global file with only `version`, `person.style`, `person.timezone`, `person.nickname`, `github.transport`, `agents`, `defaults.weekly_limit`, `models.sparkle` and `extra`. Repo unknown keys `extra_top`, `limits.weekly`, `models.sparkle`, `limits["a.b"]` and `"my key"`. | None of the global keys is in the config, and `person` is not set. Config and sources equal those of `mergeConfig(null, repo)`. Repo unknown keys stay, each with source `repo`: `extra_top` (one entry), `limits.weekly`, `models.sparkle`, `limits["a.b"]`, `["my key"]`. |
| 7 | merge | "item 7: the source map" | Base plus `checks`, `rules`, `limits.daily`, `merge.method`, `models.default`, `never: [shared]`; a global file with `version`, `person` (name, github, timezone), `approvers`, `notify: agent-push`, `defaults.review_rounds`, `models` and `never: [shared, global one]`. A repo key named `constructor`. | The config and the source map each equal the exact expected object (20 keys: `rules` and `checks` one entry each, block keys one each, `never[0]` `repo`, `never[1]` `global`). `Object.getPrototypeOf(sources)` is `null`; `constructor` and `toString` are absent, and a repo `constructor` key is a plain `repo` entry. Every key resolves to a value in the config. No key for `merge.owner_paths`, `models.effort`, `never`, `limits`, `version`, `github`. Every source is `repo`, `global` or `default`. |
| 8 | merge | "item 8: the inputs stay as they are" | A repo input with lists, `limits: {}`, nested maps and an unknown nested key; a global file with blocks, lists, `agents`, and an unknown nested key in `notify`. | Both inputs `toStrictEqual` their `structuredClone` copies after the merge (so an added `undefined` key counts). The merge runs on deep-frozen inputs, with a global file and with `null`. No object reachable from the result is an object from either input. A push into the result does not reach the inputs. |
| 9 | merge | "item 9: CONFIG_FIELD_MAP" | `CONFIG_FIELD_MAP` | 15 rows that equal the design's table, in any order, each with only `global`, `repo`, `how`. One row per key of `BLOCK_KEYS.models`, with the same path on both sides. Only `never` is `join`. The list, each row and each path are frozen; a push, a row write and a path push throw `TypeError`. |
| 10 | merge-loaders | "item 10: parseRepoConfig returns input", "item 10: loadRepoConfig returns input", "item 10: parseGlobalConfig does not change" | The three required keys; `limits.daily: 5` and `merge.method`; `limits: {}`; unknown keys; the Homereel text; the same texts written to a temp `hydraloop.yaml`. | `input` is the YAML as written: no `limits`, `merge`, `memory` or `shape` filled, a block as written, unknown keys kept (with their warnings). Homereel `input` deep-equals `yaml.parse` of the text. `parseRepoConfig` gives `config`, `input`, `warnings`; `loadRepoConfig` adds `path`, and its `input` equals `parseRepoConfig`'s. `parseGlobalConfig` gives only `config` and `warnings`. |
| 10 | (existing) | All HL-201, HL-202 and HL-205 test files | Unchanged | They must pass as is. Today the full suite without the two new files gives `Test Files 16 passed`, `Tests 688 passed`. |
| 11 | merge | "item 11: the two fixtures together" | `global.yaml` parsed with `parseGlobalConfig`, merged into `homereel.yaml`'s `input` from `parseRepoConfig`. | Both parse with no warnings. The config equals the Homereel config plus `person: Son`, with `never` as the two Homereel items then `push to the default branch` and `publish to npm`. Homereel's `notify`, `approvers`, `limits` and `models` stay whole. The only `global` sources are `person`, `never[2]` and `never[3]`; no source is `default`. `version`, `github`, `agents` and `defaults` are not in the config. |
| 12 | merge-loaders | "item 12: core exports for the merge" | `import * as core from src/core/index.js` | Has `mergeConfig` (a function, the same one as in `merge.js`) and `CONFIG_FIELD_MAP` (the same object). Has no `formatPath`. `ConfigFieldRow`, `ConfigSource` and `MergedConfig` import from the index (checked by `npm run typecheck`). |

## Memory applied

- `config/zod-issue-internals.md`: before I wrote item 6 and item 7 I ran `repoConfigSchema.parse` in zod 4.6.7 on a repo input with a `constructor` key, a `"my key"` key and `limits["a.b"]`. It keeps all three. I also checked that zod copies known blocks, so the value of an unknown key is the one place a shared object can show. Item 8 puts one in the global `notify` block for that reason.

## Failing first

`npx vitest run test/core/config/merge.test.ts test/core/config/merge-loaders.test.ts` on the branch before the code:

~~~
 FAIL  test/core/config/merge-loaders.test.ts [ test/core/config/merge-loaders.test.ts ]
Error: Cannot find module '../../../src/core/config/merge.js' imported from .../test/core/config/merge-loaders.test.ts
 FAIL  test/core/config/merge.test.ts [ test/core/config/merge.test.ts ]
Error: Cannot find module '../../../src/core/config/merge.js' imported from .../test/core/config/merge.test.ts

 Test Files  2 failed (2)
      Tests  no tests
~~~

Both files fail at import, since `merge.ts` does not exist.

`npm run typecheck` gives 34 errors, all in the two new files: `Cannot find module '../../../src/core/config/merge.js'` (3), no exported member `ConfigFieldRow`, `ConfigSource`, `MergedConfig` in the index (3), no `mergeConfig` or `CONFIG_FIELD_MAP` on the core (4), `Property 'input' does not exist` on the `parseRepoConfig` result and on `LoadedRepoConfig` (21), and `Parameter 'row' implicitly has an 'any' type` (3), which follows from the missing `CONFIG_FIELD_MAP`. No other file has an error.

The old tests still pass. The full `npx vitest run`: `Test Files 2 failed | 16 passed (18)`, `Tests 688 passed (688)`.

To check that the tests agree with each other and with the design, I ran copies of them in a scratch folder outside the repo, against a throwaway sketch of the design. All 97 passed and the copies typecheck. With the sketch's merge but loaders that do not return `input`, 14 fail: every item 10 case that reads `input`, item 4's Homereel case and item 11. A few broken sketches were caught as well: a fill that ignores the repo value (24 fail), no dedupe inside the repo list (1), an input that gains a key (5), a shared global object (1) and every default marked `repo` (6). The sketch is not committed and is not the builder's code.

## Choices where design.md is open

- The order of `CONFIG_FIELD_MAP` is not fixed by the design, so item 9 checks the rows in any order. The source map order is not checked either (plan.md "Risks").
- A fill row with no value in the global file does not create the repo block. So a global file with only `models.sparkle` leaves `models` out of the config, and an unmapped-only global file gives the same result as `null` (item 6).
- A repo key that holds `undefined` is a gap (design "A gap"), and a global key that holds `undefined` fills nothing (design "Fill"). Both are tested.
- Item 2's owner case with no `person.github` checks only that the merge throws, not the error class. The design says the zod error there is a bug, not a config problem.
- An odd top-level key is written `["my key"]`, as `formatPath` gives for a first part that is not a plain word (D-013).
- A global `notify` block moves whole, unknown keys included. Item 8 uses that to show the result shares no object with the global file.

## Approved test files

Approved by a fresh test spec reviewer in round 1 (run 20261129-0544-8487). Do not change these without the code reviewer's OK.

| File | git hash-object |
| --- | --- |
| `test/core/config/merge.test.ts` | `dc9e8547360cc0fdd6f85af33577dc633a9b54d1` |
| `test/core/config/merge-loaders.test.ts` | `82b563bfbc6c1114825700a897fb2dba8250e5cb` |

## Added in review round 1

`test/core/config/merge-review.test.ts` (8 tests) is new, so the approved files stay as they are. It covers the round 1 findings: a key that holds `undefined` has no source, an empty `models: {}` block and an empty never list each get one entry with the right source, and a change to the merged config does not reach the loader's `config` or `input`. Three of its tests failed before the fix in `merge.ts`. Evidence: `evidence/review-1-test.txt`.

The item 3 row above covers a repo `never: []`. The case where only the global file holds an empty list is in `merge-review.test.ts` (source `global`).
