# Plan: HL-205

Depth small: self-checked (LOOP.md section 8).

## Files

| File | Change |
| --- | --- |
| `src/core/config/kinds.ts` | New. The value kinds from `schema.ts`, plus `login` and `timeZone`. |
| `src/core/config/schema.ts` | Import the kinds. No other change. |
| `src/core/config/parse-yaml.ts` | New. `parseConfigText(text, file, spec)`: YAML errors, empty file, non-map, schema, unknown keys. The helpers from `load-repo.ts` move here. |
| `src/core/config/load-repo.ts` | `parseRepoConfig` calls `parseConfigText` with `empty: "error"`. |
| `src/core/config/issue-lines.ts` | A `custom` issue with `params.phrase` reads `<path> <message>`. |
| `src/core/config/global-schema.ts` | New. The schema and the key lists. |
| `src/core/config/load-global.ts` | New. `hydraloopHome`, `loadGlobalConfig`, `parseGlobalConfig`, the label, the style file. |
| `src/core/index.ts` | Re-export the two new modules. |
| `test/fixtures/config/global.yaml` | New (tester). |
| `test/core/config/load-global.test.ts`, `test/core/config/global-schema.test.ts` | New (tester). |
| `test/core/config/exports.test.ts` | The tester may add a new test file for the new exports instead, so this approved file stays as is. |

## Steps

1. The tester writes the fixture and the acceptance tests. They fail first (the modules do not exist).
2. Move the kinds to `kinds.ts`. Run the HL-201 tests.
3. Move the YAML code to `parse-yaml.ts`. Run the HL-202 tests.
4. Add the `custom` phrase case to `issue-lines.ts`.
5. Write `global-schema.ts`, then `load-global.ts`, then the exports.
6. Run every check in `hydraloop.yaml`.

## Tests to add

The tests in `tests.md`, one or more per acceptance item 1 to 12.

## Risks

- `Intl.DateTimeFormat` differs on offsets across Node versions. Tests use named zones only.
- The refactor could change a repo line. The HL-202 tests are unchanged and must pass.
- A test could read the real home folder. Every test passes `home` or `HYDRALOOP_HOME`, and `userHome`, inside a temp folder.
