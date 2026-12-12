# Draft decisions: HL-111

Numbered at Land.

| Decision | Why | Replaces |
| --- | --- | --- |
| `package.json` lists `"files": ["dist/", "runbook/", "schema/", "README.md", "LICENSE"]`. npm adds `package.json` too. `runbook/` does not exist yet; E5 adds it. `prepack` runs `npm run clean && npm run build`, so `npm pack` and `npm publish` always ship a fresh `dist/` and `schema/`. | Story 1.4: the package holds only the built code, the runbook, README and LICENSE; D-045 adds the schema and left the rest of the list to HL-111. Cleaning first keeps a file from an older build out of the package. From HL-111. | D-045 |
| `tsconfig.json` sets `inlineSources: true`. Each `dist/**/*.js.map` holds its TypeScript source. | The package does not ship `src/`, so a map that points at `../src/*.ts` points at nothing. From HL-111. | — |
| `package.json` has no `"private": true`. The package stays publishable; only the owner publishes, by hand. `npm run pack:check` (`scripts/pack-check.sh`) packs the package into a temp folder, checks the file list, installs the tarball there and runs `hydraloop --version`. | A private flag would need an edit before each publish. Hard rule 5 and the `never` list in `hydraloop.yaml` already forbid a run from publishing. From HL-111. | — |
