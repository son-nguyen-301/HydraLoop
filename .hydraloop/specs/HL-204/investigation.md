# Investigation: HL-204 Publish a JSON Schema for editors

Issue #24. Story #20 (2.1, repo config). Epic #19. Sprint 1. Needs #21 (HL-201, closed).

## What exists

- `src/core/config/schema.ts` holds `repoConfigSchema`, a zod 4 `looseObject` for `hydraloop.yaml` (HL-201, D-011, D-012). Every block is a `looseObject`, so unknown keys pass. String fields use the kinds in `src/core/config/kinds.ts` (`line`, `command`, `model`, `repoName`, `duration`), each a regex. No refine is used in the repo schema.
- `package.json`: `build` is `tsc -p .` (D-006). There is no `files` field, so `npm pack` today packs every file git does not ignore, `src/`, `test/` and `planning/` included. There is no `scripts/` folder and no `schema/` folder.
- `test/fixtures/config/homereel.yaml` is the Homereel example (HL-201). It has every block.
- `README.md` says `npm run build` writes the CLI to `dist/`. `CONTRIBUTING.md` has a scripts table with a `build` row.
- `.prettierignore` lists tool output under "Written by tools". `eslint .` lints `.js` and `.mjs` files without type info.

## Probes

- `zod-to-json-schema` 3.25.2 (the issue's step 1) gives `{"$schema":"http://json-schema.org/draft-07/schema#"}` and nothing else for a zod 4 schema. Its README says it is no longer maintained and that it does not support zod 4 schemas. zod 4 has `z.toJSONSchema` built in.
- `z.toJSONSchema(repoConfigSchema, { io: 'input', target: 'draft-07' })` gives about 6.8 KB. `required` is `repo`, `owner`, `id`; keys with a default are not required. `looseObject` gives `additionalProperties: {}`. Patterns are the kinds' regexes.
- ajv 8.20.0 (`Ajv`, draft-07, strict mode) compiles it with no warning. The Homereel fixture and this repo's `hydraloop.yaml` pass. `repo: ../x`, `id: hr`, `limits.daily: 0` and `checks: [' bad']` fail.
- `io: 'output'` (the default) would mark the defaulted keys `limits`, `merge`, `memory` and `shape` as required. An editor checks what the owner types, so the schema must use `io: 'input'`.
- Draft 2020-12 also works with `ajv/dist/2020`. Draft-07 is the draft most editor YAML and JSON tools read, and the schema needs nothing newer.

## What the issue asks

1. Make a JSON Schema from the zod schema at build time.
2. Ship it in the package as `schema/hydraloop.schema.json`.
3. Mention the `yaml-language-server` comment in the README.
4. Proofs: `npm run build` writes the file; `test/core/config/json-schema.test.ts` checks the Homereel example passes with ajv.

## Depth

small. The issue has the `size:small` label. One area (config), no new command, no decision change. It adds three new choices (zod's own generator instead of zod-to-json-schema, ajv as a dev dependency, a `files` list in `package.json`), each a draft decision.

## Open questions

- The issue names `scripts/build-schema.ts`. Node 20 cannot run TypeScript, and the repo has no TS runner. Pick: the generator is a typed, tested function in `src/core/config/json-schema.ts`, and `scripts/build-schema.mjs` is a small ES module that the build runs after `tsc`. It imports the built function from `dist/`.
- Commit the generated file or not: commit it, so the issue's file exists in the repo and the README can point at it, and a test fails when it is out of date.
