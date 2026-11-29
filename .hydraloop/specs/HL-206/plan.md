# Plan: HL-206

Depth small: self-checked (LOOP.md section 8).

## Files

| File | Change |
| --- | --- |
| `src/core/config/parse-yaml.ts` | `parseConfigText` returns `input`, the data the schema checked. |
| `src/core/config/load-repo.ts` | `parseRepoConfig` and `LoadedRepoConfig` gain `input: RepoConfigInput`. |
| `src/core/config/merge.ts` | New. `CONFIG_FIELD_MAP`, `mergeConfig`, the types. |
| `src/core/index.ts` | Re-export `merge.js`. |
| `test/core/config/merge.test.ts` | New (tester). Items 1 to 9 and 11. |
| `test/core/config/merge-loaders.test.ts` | New (tester). Items 10 and 12, so the approved `load-repo.test.ts` and the export tests stay as is. |

## Steps

1. The tester writes the acceptance tests. They fail first (`merge.ts` does not exist, and `input` is not returned).
2. Return `input` from `parseConfigText` and the repo loader. Run the HL-202 and HL-205 tests.
3. Write `CONFIG_FIELD_MAP` and deep freeze it.
4. Write `mergeConfig`: clone the repo input, fill each gap by the table, join `never`, parse once, then build the source map with `formatPath`.
5. Add the export.
6. Run every check in `hydraloop.yaml`.

## Tests to add

The tests in `tests.md`, one or more per acceptance item 1 to 12.

## Risks

- A typed caller could pass a `RepoConfig` (defaults filled) in place of the input. Then every default reads as `repo`. The name `input` and the doc comment say which one to pass.
- `structuredClone` throws on a function. Both inputs come from YAML, which gives plain data only.
- The order of the source map follows zod's output order. Tests compare maps as objects, not as key lists, except where an item index matters.
