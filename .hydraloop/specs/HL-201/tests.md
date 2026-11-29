# Tests: HL-201

All tests are in `test/core/config/schema.test.ts`, one `describe` per acceptance item. They import from `src/core/index.ts`. They read `test/fixtures/config/homereel.yaml` and this repo's `hydraloop.yaml` from disk and parse them with `yaml`. No network.

Every case adds to a base of `repo: son-nguyen-301/HydraLoop`, `owner: son-nguyen-301`, `id: HL`. "passes" means `repoConfigSchema.safeParse` succeeds with no issues. "fails" means it does not succeed.

220 tests in all.

## Which test proves which item

| Item | Tests | Input | Expected |
| --- | --- | --- | --- |
| 1 (a) | item 1, "(a) ..." (2) | `test/fixtures/config/homereel.yaml` | The fixture holds all 26 blocks from story 2.1, and it passes. |
| 1 (b) | item 1, "(b) ..." (3) | The base only. `after_merge: { wait_for: deploy }`. | limits `{ daily: 30, review_rounds: 3, stale_lock_minutes: 90, max_new_issues: 3 }`; merge `{ wait_for_ci: true }`; memory `{ dir: .hydraloop/memory }`; shape `{ review_rounds: 2 }`. The top-level keys are exactly id, limits, memory, merge, owner, repo, shape: no merge.method, no paused, no after_merge. An after_merge with only wait_for gets no on_fail. |
| 1 (c) | item 1, "(c) ..." (2) | `limits: { daily: 5 }`; `merge: { method: merge }` | The other three limits get their defaults; merge gets `wait_for_ci: true`. |
| 2 | item 2 (3) | `hydraloop.yaml` as it is; `runbook: 1.0`; `runbook: "1.0"` | The file passes. limits.daily 30, planning sprint, runbook the number 0.1, trigger claude-routine. `1.0` gives the number 1 and `"1.0"` the string "1.0" (recorded on purpose). |
| 3 | item 3 (4) | `trigger: cron`; the base with owner, repo or id left out | Fails, with an issue whose `path` is `trigger`, `owner`, `repo` or `id`. |
| 4 | item 4 (17) | id `HL`, `ABCDE`; `H`, `ABCDEF`, `hl`, `H1`. branch `hl`; `HL`, `h l`, `hl/x`, `hl-2`, `""`. repo `son-nguyen-301/HydraLoop`; `HydraLoop`, `a/b/c`, `/x`, `""`. | The first value in each group passes (both for id); the rest fail. |
| 5 | item 5 (26) | One entry in ops.allow, checks, before_build (commands) and ops.never (lines) | A plain command or line passes. A two-line entry, `""`, `"   "` and the number 5 fail in all four. `" npm test"` and `"npm test "` fail in the three command lists. |
| 6 | item 6 (36) | trigger, planning, notify as a string, notify.channel, after_merge.on_fail | Each allowed value passes. `cron`/`kanban`/`email`/`retry`-style values, a wrong case (`Local`, `Sprint`, `NTFY`), `""` and the number 1 fail. A notify block with no channel fails; `{ channel: ntfy, server, topic }` passes and is kept as written. |
| 6b | item 6b (39) | run with and without start; after_merge with and without wait_for; wait_for `release`, `deploy`, `merge`, `Deploy`, `""`, 1. Durations in run.timeout, after_merge.every, after_merge.timeout, each written as a YAML scalar. | run without start fails, with start passes. after_merge without wait_for fails; release and deploy pass; the rest fail. `60s`, `30m`, `2h`, `120` (the number) pass and are kept as written. `1h30m`, `0`, `0s`, `-5`, `10d`, `1.5` fail. |
| 7 | item 7 (65) | An unknown top-level key; an unknown key in limits, shape, run, models. `[{}]` in each of the 31 top-level keys and in each known block key. | Unknown keys pass and stay in the result. `REPO_CONFIG_KEYS` is exactly the 26 story blocks plus runner, person, workdir, base, found_id_start, and equals the keys of `repoConfigSchema`. Each of the 31 top-level keys rejects `[{}]`. `BLOCK_KEYS` has one entry each for notify, rules, limits, merge, models, memory, shape, run, ops, after_merge, and each entry equals the keys of its sub-schema. Each block passes with its base (`{}`, or the required key), and then every key in its entry rejects `[{}]`. limits, shape and ops are the exact lists in the spec. rules has tool_check_after. A number in shape.migration_paths or shape.service_paths fails; tool_check_after `"three"` fails and 3 passes. |
| 8 | item 8 (22) | models.default, a role and a fallback entry set to `sonnet`, `claude-code/`, `/sonnet`, `a/b/c`, `claude code/sonnet`; roles as a list; advisor as a model and as a block; max_per_run 0; escalate.to `claude-code/opus` and `opus` | `agent/model` values pass; every other form fails. roles as a list fails. Both advisor forms pass. max_per_run 0 fails. escalate to `claude-code/opus` passes, to `opus` fails. |
| 9 | item 9 (1) | Type checks with `expectTypeOf` | `RepoConfig` equals `z.infer<typeof repoConfigSchema>`. `config.limits.daily` is `number`. `config.trigger` is `"claude-routine" \| "github-actions" \| "local" \| undefined`. `RepoConfig["limits"]` and `["shape"]` equal the output of `limitsSchema` and `shapeSchema`; `["ops"]`, `["after_merge"]` and `["models"]` equal the output of their schema or undefined. A `@ts-expect-error` line builds a `RepoConfig` with `limits: { ...config.limits, daily: "30" }`. `npm run typecheck` checks all of it. |

Items 10, 11 and 12 are command and live proofs, not tests.

## How the key checks work

The sub-schema keys come from zod's public `shape`. The helper looks through optional, default and prefault wrappers, and takes the object form of the notify union. The `[{}]` case checks each listed key from the outside: no value kind in the design accepts it, so a key the schema does not check (or types as unknown) would let it through. Each block test first checks that its base passes alone, so a bad base cannot hide an unchecked key. The top-level loop uses the 31 keys written out in the test, which the exact-list test ties to `REPO_CONFIG_KEYS`.

## Run before the build

`src/core/config/schema.ts` does not exist yet, so every test that uses the schema fails. The one that passes only checks the fixture has all 26 blocks.

~~~
$ npx vitest run test/core/config/schema.test.ts
 FAIL  test/core/config/schema.test.ts > item 1: the Homereel fixture parses and defaults fill > (a) the fixture parses
TypeError: Cannot read properties of undefined (reading 'safeParse')
 ❯ test/core/config/schema.test.ts:115:37
    114|   it("(a) the fixture parses", () => {
    115|     const result = repoConfigSchema.safeParse(homereel);
...
 Test Files  1 failed (1)
      Tests  219 failed | 1 passed (220)
~~~

`npm run typecheck` exits 2 with 15 errors, all in the new test: 14 times TS2305 (`src/core/index.js` has no exported member `repoConfigSchema`, `RepoConfig`, `BLOCK_KEYS` and the rest), and once TS2578 (unused `@ts-expect-error`, since `RepoConfig` is not there to break).

~~~
$ npm run typecheck
test/core/config/schema.test.ts(17,3): error TS2305: Module '"../../../src/core/index.js"' has no exported member 'repoConfigSchema'.
test/core/config/schema.test.ts(22,15): error TS2305: Module '"../../../src/core/index.js"' has no exported member 'RepoConfig'.
test/core/config/schema.test.ts(491,5): error TS2578: Unused '@ts-expect-error' directive.
~~~

The tester also ran the tests against a scratch schema written from `design.md`, in a copy outside the repo: all 220 pass and `tsc -p tsconfig.test.json` is clean. Six changes to that scratch schema each made a test fail: `.default({})` in place of `.prefault({})` on limits, a strict limits object, a string allowed in limits.daily (typecheck), an extra top-level key not in the list, a run key missing from `BLOCK_KEYS.run`, and runner typed as `z.unknown().optional()`. A bad run base (start typed as a number) also fails, at the base check.

## Approved test files

Approved by a fresh test spec reviewer in run 20261129-0252-96d0, after the tester applied its four nits. The build does not change these files.

| File | git hash-object |
| --- | --- |
| `test/core/config/schema.test.ts` | `4c89df87a09bf55a560c70785d7a19fb7bb1fe77` |
| `test/fixtures/config/homereel.yaml` | `42fd0a37c8b64896dfb91e72ff8783259b13c45d` |
