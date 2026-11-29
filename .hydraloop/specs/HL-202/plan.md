# Plan: HL-202

## Files

| File | Change |
| --- | --- |
| `src/core/config/issue-lines.ts` | new: `ConfigError`, `issueLines`, the kind words, the union pick |
| `src/core/config/load-repo.ts` | new: `REPO_CONFIG_FILE`, `LoadedRepoConfig`, `parseRepoConfig`, `loadRepoConfig`, the warnings walk |
| `src/core/index.ts` | add the two re-exports |
| `test/core/config/load-repo.test.ts` | new (tester): items 1 to 9 |
| `test/fixtures/config/broken.yaml` | new (tester): the bad file for item 2 |

`test/fixtures/config/homereel.yaml`, `src/core/config/schema.ts` and `src/core/errors.ts` do not change.

## Steps

1. The tester writes `tests.md`, `broken.yaml` and `load-repo.test.ts`, runs them, and records the failure (the module does not exist).
2. Write `issue-lines.ts`: the path format, the kind words (from the input value at the path), the per-code table, the union pick (recursive), dedupe.
3. Write `load-repo.ts`: `parseRepoConfig` (parseDocument, errors to lines, toJS in a try, null and non-map checks, schema, `issueLines`, warnings walk over `REPO_CONFIG_KEYS` and `BLOCK_KEYS`), then `loadRepoConfig` (`path.resolve`, `readFile` in a try, ENOENT to "not found", other codes to "cannot read it").
4. Re-export from `src/core/index.ts`.
5. Run the checks until all pass.

## Tests to add

`test/core/config/load-repo.test.ts`, one `describe` per acceptance item 1 to 9. Tests that need a file write it to a fresh folder from `fs.mkdtemp(os.tmpdir())` and remove it after. No network.

## Risks

- yaml's message text may change in a minor release; tests check the line and column and the start of the message, not yaml's full wording. The pin `~2.9.1` holds it for now.
- A zod issue code not in the table gets the fallback line; the tests cover every code the schema can give today.
