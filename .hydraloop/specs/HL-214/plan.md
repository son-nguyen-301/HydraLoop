# Plan: HL-214 Write the command checker for git and gh

## Files

| File | Change |
| --- | --- |
| `package.json`, `package-lock.json` | Add `shell-quote` `~1.12.0` to `dependencies` with `npx -y npm@11 install shell-quote@~1.12.0 --save`. Then fix the range to `~1.12.0` if npm wrote `^`. |
| `src/core/never/shell.ts` | New. `splitCommands(cmd: string): SimpleCommand[]`, each `{ assigns, words }`. Pre-pass (substitutions cut out), `parse` from `shell-quote/parse.js`, the fallback split, post-pass, unwrap, nested `sh -c`, `eval`, `env -S` and substitutions up to 3 levels. |
| `src/core/never/targets.ts` | New. `sameRepo(a, b)` (A-Z fold), `isGitUrl(word)` and `repoFromGitUrl(word)` (host and the last two path parts), `repoFromGhArg(word)` (`owner/name`, `HOST/owner/name`, `https://github.com/owner/name/...`), `isGitHubUrl(word)`, `hasTokenShape(text)`. |
| `src/core/never/check.ts` | New. `CheckContext`, `CheckResult`, `checkCommand`, the context check, the git and gh readers, one rule function per built-in rule, the reasons table. |
| `src/core/index.ts` | `export { checkCommand, type CheckContext, type CheckResult } from './never/check.js'`. |
| `docs/architecture.md` | Core list: a line for `src/core/never/check.ts`. Planned line: drop "the never-rules checker". |
| `test/core/never/check.test.ts` | New, by the tester. The command table and items 1 to 13. |
| `test/core/never/shell.test.ts` | New, by the tester. Item 14. |
| `test/core/never/exports.test.ts` | New, by the tester. Item 15. |
| `.hydraloop/specs/HL-214/` | Stage files, `decisions.md`, `evidence/`. |

## Steps

1. Add shell-quote with npm 11. Check the lockfile diff adds only shell-quote. Run a plain `npm ci`.
2. Check that `import parse from 'shell-quote/parse.js'` typechecks under `NodeNext` and runs from `dist/`. A scratch test on 2026-12-11 says it does. If it fails, use `createRequire` in `shell.ts`, still typed by `parse.d.ts`.
3. Write `shell.ts`. The pre-pass is one loop over the text. A substitution's end is found by a scan with its own stack (no recursion, so deep nesting cannot overflow), and its text is cut out into a list. Heredoc words wait in a queue and their bodies start at the next newline. The post-pass walks the tokens once. The unwrap walks the words by index, never by repeated `slice`, so a long run of shell words stays linear.
4. Write `targets.ts`. No regex that can backtrack on long input; the token shape check uses a fixed prefix test and a counted scan.
5. Write `check.ts`. A table with no prototype (`Object.create(null)` or a `Map`) for gh subcommands and wrappers. Each rule function returns a reason key or null; the reasons table maps keys to fixed text. Freeze each result.
6. Export from `src/core/index.ts`. Update `docs/architecture.md`.
7. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. Scan the new files for real U+2028 and U+2029.
8. Write `decisions.md`.

## Tests to add

Written by the tester from `spec.md`: `test/core/never/check.test.ts` (items 1 to 13), `test/core/never/shell.test.ts` (item 14), `test/core/never/exports.test.ts` (item 15). They fail before the build because the modules do not exist.

## Risks

- shell-quote's own regex on a long input. Item 14 has a time limit; if it is slow, the pre-pass caps or splits the text first.
- `export =` types with a default import under `NodeNext`. Step 2 checks it first.
- Over-refusing: the version-tag shape, `gh secret list`, every `gh release`. Each is in the design on purpose and named in the decision.
- The global `join` overload in shell-quote's `index.d.ts`: never import `shell-quote` bare.
