# Spec: HL-206

Depth small: self-checked, no stage reviewer (LOOP.md section 8). The design is approved by a fresh reviewer (round 1, three nits applied).

## Goal

Merge the owner's global file into `hydraloop.yaml` on a local run: the global file fills what the repo leaves out, a repo value always wins, and the never lists are joined. Say where each value came from, so `config show` (HL-203) can print it.

## In scope

- `src/core/config/merge.ts`: `CONFIG_FIELD_MAP`, `mergeConfig`, `ConfigSource`, `MergedConfig`, `ConfigFieldRow`, as in `design.md` ("The interfaces", "The field map", "Rules", "The source map").
- `parseConfigText`, `parseRepoConfig` and `loadRepoConfig` return the repo file as written (`input`).
- The exports in `src/core/index.ts`.

## Out of scope

- Deciding when the global file is read, `loadConfig` and the cloud check (HL-207).
- Printing the merged config (`config show`, HL-203).
- A deeper merge inside a models key (HL-1401).
- Letting a repo file leave `owner` out.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | Repo wins: for every fill row, when both files set the field, the merged config has the repo value, and its source is `repo`. A repo `notify`, `approvers` or `models.effort` wins whole, with no global part mixed in. |
| 2 | test | Global fills gaps: for every fill row, when only the global file sets the field, the merged config has the global value, and its source is `global`. A missing `limits` block and a repo `limits: {}` are gaps. The `person.github` row fills `owner` for an input built in code with no `owner`. |
| 3 | test | Never lists are joined: repo items first, then global items, each in order; exact duplicates removed (across and inside the files, first one kept, no trim or case change); a repo `never: []` still gets the global items; no `never` key when neither file has one. Each item has its own source (`never[0]`); an item in both is `repo`; an empty merged list has one entry `never`: `repo` when the repo holds the list, else `global`. An empty `models: {}` block also has one entry, `models`. A key that holds `undefined` in an input built in code has no entry. |
| 4 | test | Defaults: a value neither file sets comes from the repo schema, with source `default` (`limits.daily` 30, `merge.wait_for_ci` true, `memory.dir`, `shape.review_rounds` 2). `mergeConfig(null, repo)` equals the parsed repo config, with every source `repo` or `default`. |
| 5 | test | Models merge per key: the repo sets `models.default`, the global file fills `models.roles`, and the sources say so. |
| 6 | test | Not mapped: `version`, `person.style`, `person.timezone`, `github.transport`, `agents` and unknown global keys never show up in the merged config. Unknown repo keys are kept with source `repo`, at the top level and in a block, and an odd key is written in brackets (`limits["a.b"]`). |
| 7 | test | The source map: for a small repo input and a global file, it equals the exact expected map (keys and sources), has no prototype, and lists no key the config does not hold. |
| 8 | test | Inputs stay as they are: after the merge, both inputs deep-equal copies made before it, and no object in the result is the same object as one in either input. |
| 9 | test | `CONFIG_FIELD_MAP` holds the rows in `design.md` "The field map", one row per models key, and is deep frozen (the list, each row and each path). |
| 10 | test | `parseRepoConfig` and `loadRepoConfig` return `input`: the file as written, with no defaults and unknown keys kept. `parseGlobalConfig` still returns only `config` and `warnings`. Every HL-201, HL-202 and HL-205 test passes as is. |
| 11 | test | The fixtures together: `test/fixtures/config/global.yaml` merged into `test/fixtures/config/homereel.yaml` (both parsed with the loaders) keeps every Homereel value, fills only what Homereel leaves out, and joins the never lists. |
| 12 | test | `src/core/index.ts` exports `mergeConfig` and `CONFIG_FIELD_MAP`, and still does not export `formatPath`. |
| 13 | command | `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` pass. `npm run lint` is not added yet (HL-103). |
