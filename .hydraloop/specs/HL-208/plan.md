# Plan: HL-208

Depth small: self-checked (LOOP.md section 8).

## Files

| File | Change |
| --- | --- |
| `src/core/config/repos.ts` | New. The file module in `design.md`. |
| `src/core/config/kinds.ts` | Add `repoName`, `absolutePath`, `isoDate`. |
| `src/core/config/schema.ts` | `repo` uses `repoName`. |
| `src/core/config/parse-yaml.ts` | Export `yamlLine`; add `shownPath` (moved from `load-global.ts`). |
| `src/core/config/load-global.ts` | Import `shownPath` from `parse-yaml.ts`. |
| `src/core/index.ts` | `export * from './config/repos.js'`. |
| `test/core/config/repos.test.ts` | New (tester). Items 1 to 12. |

## Steps

1. The tester writes the acceptance tests. They fail first (`repos.ts` does not exist).
2. Add the kinds; switch `schema.ts` to `repoName`. Run the earlier tests.
3. Move `shownPath`, export `yamlLine`. Run the earlier tests.
4. Write `repos.ts`: home and path, read and check (YAML, root, schema, unknown keys, same repo), add, remove, write.
5. Add the export.
6. Run every check in `hydraloop.yaml`.

## Tests to add

The tests in `tests.md`, one or more per acceptance item 1 to 12.

## Risks

- The yaml library attaches a comment to the node below it. A remove must keep the comment above the removed item; item 10 tests the header case.
- `toString()` folds long lines at 80 by default. Write with `lineWidth: 0`; item 8 tests a long path.
- A test that reads the real home folder passes here and fails on Son's machine. Every test passes `home` and `userHome`.
- Moving `shownPath` must not change a global config line; the HL-205 tests pin them.
