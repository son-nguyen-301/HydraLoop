# Plan: HL-207

Depth small: self-checked (LOOP.md section 8).

## Files

| File | Change |
| --- | --- |
| `src/core/env.ts` | New. `CLOUD_SIGNALS`, `LOCAL_OVERRIDE`, `runPlace`, `isCloudRun`, the types. |
| `src/core/config/index.ts` | New. `loadConfig` and its types. |
| `src/core/index.ts` | Re-export `env.js` and `config/index.js`. |
| `test/core/env.test.ts` | New (tester). Items 5, 6 and the `CLOUD_SIGNALS` part of 10. |
| `test/core/config/index.test.ts` | New (tester). Items 1 to 4 and 7 to 11. |
| `test/core/config/index-no-read.test.ts` | New (tester, test spec review round 1). Item 2: a cloud run never opens the global file. |

## Steps

1. The tester writes the acceptance tests. They fail first (`env.ts` and `config/index.ts` do not exist).
2. Write `env.ts`: the true test, `runPlace`, `isCloudRun`, and deep freeze `CLOUD_SIGNALS`.
3. Write `config/index.ts`: `runPlace`, `loadRepoConfig`, then skip or `loadGlobalConfig`, then `mergeConfig`, then the result.
4. Add the exports.
5. Run every check in `hydraloop.yaml`.

## Tests to add

The tests in `tests.md`, one or more per acceptance item 1 to 11.

## Risks

- A test that leans on `process.env` passes here (`CLAUDE_CODE_REMOTE=true`) and fails on Son's machine, or the reverse. Every test passes its own env, home and user home.
- The stderr default: the test for it must spy on `process.stderr.write` and restore it, and check stdout gets nothing.
- `loadGlobalConfig` takes `home: undefined` as "not set" today. `loadConfig` passes only the options the caller set, so this stays true if that changes.
