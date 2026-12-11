# Tests: HL-204

All tests are in `test/core/config/json-schema.test.ts`, one `describe` per acceptance item. They import `repoConfigJsonSchema` and `repoConfigJsonSchemaText` from `src/core/config/json-schema.ts`, and `repoConfigSchema` and the whole core from `src/core/index.ts`. They read `schema/hydraloop.schema.json`, `test/fixtures/config/homereel.yaml` and this repo's `hydraloop.yaml` from disk, and parse the YAML with `yaml`. No network, no npm, no model.

ajv (the `Ajv` class from `ajv`, which reads draft-07) compiles the committed file with `strict: true` and `allErrors: true`. So the tests check the file that ships, not only the function.

Every sample gets two verdicts: ajv's, and `repoConfigSchema.safeParse(sample).success`. Each test asserts both equal the expected verdict, so ajv and zod also agree on every sample. When a verdict is wrong, the ajv errors show in the failure message.

Most samples add to a base of `repo: son-nguyen-301/HydraLoop`, `owner: son-nguyen-301`, `id: HL`.

38 tests in all.

## Which test proves which item

| Item | Tests | Input | Expected |
| --- | --- | --- | --- |
| 2 | item 2 (2) | The committed `schema/hydraloop.schema.json`; `test/fixtures/config/homereel.yaml` | ajv compiles the file in strict mode with no error. The Homereel example passes ajv and zod. |
| 3 | item 3 (12) | This repo's `hydraloop.yaml`; the base alone; the base with `repo`, `owner` or `id` left out; `future_key` at the top level; an unknown key inside `limits`, `merge`, `shape`, `run`, `notify` (block form) and `models.escalate` | `hydraloop.yaml` passes. The base alone passes, so keys with a default are not required. Each file missing one of the three fails. Every unknown key passes (D-012). |
| 4 | item 4 (18) | Fails: `repo: ../x`, `id: hr`, `limits.daily: 0`, `checks: ['npm test ']`, `checks: [' npm test']`, `checks: ["npm\ntest"]`, `notify: smoke`, `runner: ''`, `runner: '   '`, `runner: "HydraLoop\ntask runner"`, `runner: "a\rb"` (a CR, so ajv's `u` flag and zod are compared on CR too). Passes: `repo: son-nguyen-301/homereel`, `id: HR`, `limits.daily: 1`, `checks: ['npm test']`, `notify: ntfy`, `runner: HydraLoop task runner`, `runner: '  HydraLoop task runner  '` | Each "fails" sample fails in ajv and in zod. Each "passes" sample passes in both. The passing twins show the failures come from the bad value, not from the base. |
| 5 | item 5 (6) | The committed file text; `repoConfigJsonSchemaText()`; `repoConfigJsonSchema()`; `import * as core` | The file text equals `repoConfigJsonSchemaText()`, which is `JSON.stringify(repoConfigJsonSchema(), null, 2)` plus one LF. The file parses to `repoConfigJsonSchema()`. `$schema` is `http://json-schema.org/draft-07/schema#`, `title` is `hydraloop.yaml`, `required` holds `repo`, `owner`, `id` (order not checked). `$comment` names `npm run build` and `src/core/config/schema.ts`. The core exports both functions, the same ones as the module. |

Items 1, 6, 7 and 8 are command proofs, not tests.

The tests do not pin the schema text beyond these checks. A change to the zod schema changes the file; the build writes it again and item 5 then passes.

## Run before the build

`src/core/config/json-schema.ts` and `schema/hydraloop.schema.json` do not exist yet, so the test file fails to load.

~~~
$ npx vitest run test/core/config/json-schema.test.ts
 FAIL  test/core/config/json-schema.test.ts [ test/core/config/json-schema.test.ts ]
Error: Cannot find module '../../../src/core/config/json-schema.js' imported from /home/user/HydraLoop.worktrees/hl-204-json-schema/test/core/config/json-schema.test.ts
 ❯ test/core/config/json-schema.test.ts:8:1

 Test Files  1 failed (1)
      Tests  no tests
~~~

`npm run typecheck` fails once, on the missing module:

~~~
test/core/config/json-schema.test.ts(11,8): error TS2307: Cannot find module '../../../src/core/config/json-schema.js' or its corresponding type declarations.
~~~

`npm run lint` gives 4 errors, all `no-unsafe-call` on calls to the two missing functions (lines 133, 137 and 141). They go away once the module exists. No other lint error.

## Check against a scratch build

The tester ran the tests in a copy of the worktree outside the repo, with a scratch `json-schema.ts` built as spec.md says and the file written from it. All 38 pass, and `tsc -p tsconfig.test.json` and `eslint` on the test file are clean. Three changes each made tests fail:

- `io: 'output'`: the defaulted blocks become required, so the base-only file and every sample built on it fail.
- `target: 'draft-2020-12'`: ajv's draft-07 class does not compile the file.
- A stale committed file (title changed by hand): the item 5 text, parse and title tests fail.

## Approved test files

Approved by the test spec reviewer (round 1), with its three optional fail samples added in 7178cd5.

| File | git hash-object |
| --- | --- |
| `test/core/config/json-schema.test.ts` | `b9c6c31e903c630af33d921e82732cc289ebb1ed` |
