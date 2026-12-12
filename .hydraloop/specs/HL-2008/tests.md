# HL-2008 tests

The task has no `src/` code, so it adds no file to `test/` (hard rule 4). The proofs are commands and one run. `prove.sh` in this folder runs items 1, 2, 3, 5 and 6:

~~~
bash .hydraloop/specs/HL-2008/prove.sh <worktree>
~~~

It prints one line per item, `item N: pass` or `item N: fail: <why>`, and exits 1 if any item fails. Item 4 is the plain npm checks; the builder runs them.

## Map

| # | Proof | How it is proved | Expected |
| --- | --- | --- | --- |
| 1 | run | `prove.sh`: writes the doc's three code blocks into a scratch copy of the worktree, then runs `npm run typecheck`, `npx vitest run test/cli/hello.test.ts`, `npm run build` and `node dist/cli/main.js --help`. | All pass; `--help` lists `version`, `config`, `push` and `hello`. |
| 2 | command | `prove.sh`: compares the register block with `src/cli/commands.ts` by the rule below. | The block is the real file plus the hello import and `.register(helloCommand)` at the end of the chain. |
| 3 | command | `prove.sh`: fixed-string greps on the "Add a command" section and on the whole file. | The section holds `` `Registry.group` ``, `` `config check` ``, `` `registerConfigCommands` `` and D-036; the file has no `export function defaultRegistry(): Registry`. |
| 4 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, then `cd planning && npm run check`. | Each exits 0. |
| 5 | command | `prove.sh`: `git diff --name-only origin/main...HEAD`, each path checked by a `case` on its prefix. | Only `CONTRIBUTING.md`, `.hydraloop/specs/HL-2008/*` and `.hydraloop/memory/*`; none under `.hydraloop/memory/archive/`. |
| 6 | command | `prove.sh`: pipes the register block through `npx prettier --stdin-filepath commands.ts` from the worktree root and compares the bytes with `cmp`. | The block and the Prettier output are the same, byte for byte. |

## Rules

Shared steps:

- The section is the lines from `## Add a command` up to the next line that starts with `## `.
- Each fenced block that opens with a line of exactly ` ```ts ` in the section is cut out up to the closing ` ``` `.
- The blocks are found by content, not by position:
  - hello: the block with the line `// The hello command: greets a name.`
  - register: the block with the line `// The built-in commands.`
  - test: the block with both `import { defaultRegistry } from '../../src/cli/commands.js'` and `describe('hello', () => {`.
  A missing block fails items 1 and 2 with its name.

Item 1:

- The scratch copy is made with `mktemp -d` and `tar`, leaving out `node_modules`, `dist`, `.git` and `planning/node_modules`. `node_modules` is a symlink to the worktree's. The folder is removed on exit (trap).
- The three blocks are written to `src/cli/hello.ts`, `src/cli/commands.ts` and `test/cli/hello.test.ts`.
- Every step runs, so one fail line names all broken steps. The typecheck reason quotes the first `error TS` line.
- A command counts as listed when, after the `Commands:` line of `--help`, a line starts with two spaces, the name, then a space or the line end. So `config` matches the `config` group row and not the word inside a summary.

Item 2:

- Split each file at the line that starts `export function defaultRegistry(`.
- Head: the doc block's non-blank lines up to and including that line, less the one line `import { helloCommand } from './hello.js'`, must equal the real file's non-blank head lines, line by line, in order. The hello import must be there exactly once. Its place among the imports is free.
- Body: the lines after the split, joined, with every space, tab and newline removed, then each `,)` made `)`. The doc body must equal the real body with `.register(helloCommand)` put before the last `}`.
- Why: when the chain grows by one call, Prettier breaks it into one call per line and drops the trailing comma inside `.register(pushCommand(deps),)`. The body rule accepts that wrap and any other wrap of the same tokens. It rejects a missing call, an extra call, a call in another place, or a changed argument.
- Checked by hand: the Prettier output for the real file plus the hello lines passes items 1, 2 and 3.

Item 3:

- In the section: the fixed strings `` `Registry.group` ``, `` `config check` `` and `` `registerConfigCommands` `` (backticks included), and `D-036` as a name: `(^|[^A-Za-z0-9-])D-036([^0-9]|$)`, so `D-0360` or `XD-036` does not count. All case-sensitive.
- In the whole file: the fixed string `export function defaultRegistry(): Registry` must not appear.

Item 5:

- Each path from `git diff --name-only origin/main...HEAD` goes through a `case`: a path that starts `.hydraloop/memory/archive/` fails first; then `CONTRIBUTING.md`, `.hydraloop/specs/HL-2008/*` and `.hydraloop/memory/*` pass; any other path fails. The archive check is by name, so `.hydraloop/memory/a11y/x.md` passes.
- Checked by hand: `.hydraloop/specs/HL-2007/a`, `src/a.ts` and `.hydraloop/memory/archive/z.md` fail; `CONTRIBUTING.md`, `.hydraloop/specs/HL-2008/x` and `.hydraloop/memory/a11y/y.md` pass.
- Before the build, `CONTRIBUTING.md` is not in the diff yet. That is fine for this item.

Item 6:

- The block is cut out as in the shared steps: the lines between the fences, each ending in a newline.
- Prettier runs from the worktree root, so it reads the repo's `.prettierrc`. The file path `commands.ts` sets the TypeScript parser. `.prettierignore` does not match it.
- `cmp -s` compares the block with Prettier's output. On a miss, the fail line quotes the first changed lines.
- Checked by hand: a block with `import { Registry } from "./registry.js";` fails item 6, and the Prettier output for the real file plus the hello lines passes.

## Fails first

Run on commit `da46e51` (branch `hl/2008-contributing-command-groups`, spec with item 6, `CONTRIBUTING.md` not yet changed), with `bash .hydraloop/specs/HL-2008/prove.sh .`:

~~~
item 1: fail: typecheck failed (test/cli/config-check.test.ts(127,36): error TS2554: Expected 0 arguments, but got 1.); --help does not list: config push;
item 2: fail: the lines up to defaultRegistry differ from src/cli/commands.ts: -import { registerConfigCommands } from './commands/config.js'|-import { pushCommand, type PushDeps } from './commands/push.js'|-/** What the built-in commands read. Each one defaults to the real process. */|
item 3: fail: no `Registry.group` in the section; no `config check` in the section; no `registerConfigCommands` in the section; no D-036 in the section; the file still holds 'export function defaultRegistry(): Registry';
item 5: pass
item 6: pass
~~~

Exit code 1. Item 1 fails for both reasons: the old `defaultRegistry()` takes no argument, so the tests that pass `deps` do not type-check, and the built CLI drops `config` and `push` from `--help`. The hello test and the build pass on the old example. Item 5 passes, as expected.

Item 6 passes now, because the old block is already Prettier output. It is a guard on the new block, not a fail-first proof. The bad case above shows it can fail.

An earlier run on `9b5d6bf`, before item 6 and the `registerConfigCommands` token, gave the same lines for items 1, 2 and 5. Item 3 had no `registerConfigCommands` reason.

## Approved test files

Small depth: the code reviewer checks the test spec in review (LOOP.md section 8).

| File | git hash-object |
| --- | --- |
| `.hydraloop/specs/HL-2008/prove.sh` | `02b26e8925f7631d8a22dcafe7e0546092e75188` |
