# Draft decisions: HL-103

No numbers. Land gives each one the next D-number.

| Date | Decision | Why | Replaces |
| --- | --- | --- | --- |
| 2026-11-29 | Code style is Prettier 3, pinned to `~3.10.1`, with `singleQuote: true`, `semi: false`, `printWidth: 100` and the other options at their defaults. Lint is ESLint 10 (`~10.16.0`) flat config in `eslint.config.js`: `@eslint/js` recommended, typescript-eslint (`~8.74.0`) `recommendedTypeChecked` typed through `tsconfig.test.json`, type-checked rules off for `.js`, `.mjs` and `.cjs`, and `eslint-config-prettier` (`~10.1.9`) last. A rule is turned off on one line only, with a reason. | A tool checks style, not the reviewer. One tsconfig gives the typed rules both `src/` and `test/` (D-006). ESLint 10 needs Node 20.19, the same floor as Vitest (D-005), and only in development. From HL-103 (PR #407). | — |
| 2026-11-29 | Prettier skips Markdown, `planning/`, `.hydraloop/`, `.github/`, `hydraloop.yaml`, `test/fixtures/` and `package-lock.json` (`.prettierignore`). ESLint skips `planning/`, `.hydraloop/`, `.github/` and `test/fixtures/` (the `ignores` in `eslint.config.js`); it does not lint Markdown, YAML or JSON at all. | These are Son's files, owner paths, run records, files written by hand in Son's style, or test inputs that must stay byte for byte (one is broken YAML on purpose). A format run must never rewrite them. From HL-103 (PR #407). | — |
