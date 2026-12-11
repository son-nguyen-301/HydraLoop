# Spec: HL-204 Publish a JSON Schema for editors

## Goal

An editor can check `hydraloop.yaml` while the owner types. `npm run build` makes a JSON Schema from the zod schema and writes it to `schema/hydraloop.schema.json`, and the package ships it.

## In scope

- A core function that turns `repoConfigSchema` into a JSON Schema: `repoConfigJsonSchema()` gives the object, `repoConfigJsonSchemaText()` gives the file text. Both exported from the core.
- The schema is draft-07, made with `z.toJSONSchema(repoConfigSchema, { io: 'input', target: 'draft-07' })`, with `title: "hydraloop.yaml"` and a `$comment` that says it is made by `npm run build` from `src/core/config/schema.ts`. The text is `JSON.stringify(schema, null, 2)` plus one LF.
- `scripts/build-schema.mjs` writes that text to `schema/hydraloop.schema.json`. `npm run build` runs it after `tsc`.
- The generated file is committed. A test fails when it is out of date.
- `package.json` gets `"files": ["dist/", "schema/"]`, so the package holds the built code and the schema, and no source, tests or planning files.
- ajv as a dev dependency, for the tests only.
- README: the `yaml-language-server` comment. CONTRIBUTING: the `build` row of the scripts table.
- `.prettierignore` skips `schema/` (tool output, like `dist/`).

## Out of scope

- `zod-to-json-schema`. It does not support zod 4 schemas (see investigation.md). A draft decision records the switch.
- A schema for the global file `~/.hydraloop/config.yaml` or `repos.yaml`.
- Adding the comment to this repo's own `hydraloop.yaml` (Son's file).
- A hosted URL for the schema.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | command | `rm -f schema/hydraloop.schema.json && npm run build` exits 0 and writes `schema/hydraloop.schema.json`. Then `git diff --exit-code -- schema/` exits 0: the committed file is what the build writes. |
| 2 | test | `test/core/config/json-schema.test.ts`: the Homereel example `test/fixtures/config/homereel.yaml`, parsed with yaml, passes the JSON Schema with ajv (draft-07, strict mode). |
| 3 | test | Same file: this repo's `hydraloop.yaml` passes. A file with only `repo`, `owner` and `id` passes. A file missing any one of them fails. Unknown keys pass at the top level and inside a block (D-012). |
| 4 | test | Same file: bad values fail, and for every sample in items 2 to 4 ajv's verdict equals `repoConfigSchema.safeParse(...).success`. Samples: `repo: ../x`, `id: hr`, `limits.daily: 0`, a `checks` item with a space at the end, `notify: smoke`, and a string field (`runner`, a `line`) that is empty, only spaces, or holds two lines. `runner` with spaces at the ends passes, as it does in zod (only a `command` rejects them). Each bad sample has a valid twin that passes. `required` is compared as a set. |
| 5 | test | Same file: the committed `schema/hydraloop.schema.json` text equals `repoConfigJsonSchemaText()`, and parses to `repoConfigJsonSchema()`. Its `$schema` is `http://json-schema.org/draft-07/schema#`, its `title` is `hydraloop.yaml`, and its `required` list is `repo`, `owner`, `id`. `repoConfigJsonSchema` and `repoConfigJsonSchemaText` are exported from `src/core/index.ts`. |
| 6 | command | After `npm run build`, `npm pack --dry-run --json` lists `schema/hydraloop.schema.json` and `dist/cli/main.js`, and no path under `src/`, `test/`, `planning/`, `.hydraloop/` or `scripts/`. |
| 7 | command | `grep -Fx '# yaml-language-server: $schema=./node_modules/hydraloop/schema/hydraloop.schema.json' README.md` finds the line, and the `npm run build` row in CONTRIBUTING.md names `schema/hydraloop.schema.json`. |
| 8 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` all pass. |
