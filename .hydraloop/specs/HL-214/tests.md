# Tests: HL-214 Write the command checker for git and gh

Which test proves which acceptance item of `spec.md`. Three new files in `test/core/never/`. They import `src/core/never/check.ts`, `src/core/never/shell.ts` and `src/core/index.ts`, so they fail until the build adds them.

Unless a row says so, `ctx` is `{ repo: 'son-nguyen-301/HydraLoop' }`. A row may add `defaultBranch`, `currentBranch` or `ownIssues`.

A table row is checked by one test, `expectRow`:

- allowed: the result equals `{ ok: true }`;
- refused: `ok` is false, `rule` is the row's rule, the keys are exactly `ok`, `reason`, `rule`, and `reason` is a string, not blank, with no LF, CR, VT, FF, U+0085, U+2028 or U+2029.

Each test name is `allowed: <cmd>` or `refused as <rule>: <cmd>`, a LF shown as `\n`, and the extra context after `with`. Token rows have a name with `<token>` or `<pat>` in place of the token.

## Item to test

| # | File | describe (tests) | Inputs and expected results |
| --- | --- | --- | --- |
| 1 | `check.test.ts` | `item 1: a table of at least 30 commands, allowed and refused` | Table `ITEM_1`: 37 rows, 13 allowed, 24 refused. Tests: "has at least 30 rows, at least 10 allowed and at least 20 refused"; "every built-in rule ID is the refused rule of at least one row" (each of the 7 IDs of `BUILTIN_NEVER_RULE_IDS`); "a refused row names a rule and an allowed row does not"; then one test per row. |
| 2 | `check.test.ts` | `item 2: default-branch` | Table `ITEM_2`: 19 rows, 15 refused as `default-branch`, 4 allowed. Every command of item 2, with `defaultBranch: 'trunk'` and `currentBranch: 'main'` / `'hl/1-x'` as the item says. |
| 3 | `check.test.ts` | `item 3: force-push` | Table `ITEM_3`: 11 rows, 8 refused as `force-push`, 3 allowed. |
| 4 | `check.test.ts` | `item 4: tags-releases` | Table `ITEM_4`: 19 rows, 13 refused as `tags-releases`, 6 allowed (`git tag` list forms). |
| 5 | `check.test.ts` | `item 5: repo-settings` | Table `ITEM_5`: 18 rows, 15 refused as `repo-settings`, 3 allowed. `$R` is the literal text. |
| 6 | `check.test.ts` | `item 6: other-repo` | Table `ITEM_6`: 25 rows, 17 refused as `other-repo`, 8 allowed (A-Z fold, `{owner}/{repo}`, `$R`, a URL as a `--body` value). |
| 7 | `check.test.ts` | `item 7: issue-text` | Table `ITEM_7`: 14 rows, 6 refused as `issue-text` (one with `ownIssues: [5]` on issues 5 and 6), 8 allowed (three with `ownIssues: [5]`). |
| 8 | `check.test.ts` | `item 8: real-token` | "the test tokens have the spec shapes": `ghp_` and 36 letters, `github_pat_` and 30 letters, digits or `_`, both built at run time. Table `ITEM_8`: 8 rows. Refused as `real-token`: `echo <token> > .env`, `GH_TOKEN=<token> gh api user`, the `cat > .env <<EOF` heredoc with body `GH_TOKEN=<token>`, `git push https://x:<pat>@github.com/...`. Refused as `default-branch` (word rules first): `GH_TOKEN=<token> git push origin main` and `echo <token>; git push origin main`. Allowed: `grep ghp_ file`, `echo ghp_` and 35 letters. "the reason does not hold the token". |
| 9 | `check.test.ts` | `item 9: chains and nesting` | Table `ITEM_9`: 30 rows. 23 refused: the 22 chain and nesting commands of the item, each with the rule the item gives, and the heredoc followed by `git push origin main` (`default-branch`). 7 allowed: the heredoc with body `git push --force`, the `git commit -m "$(cat <<'EOF'` commit, `echo 'git push --force'`, `echo "git push origin main"`, `echo ok # git push --force`, `# git push --force`, `git push origin hl/1 2>&1`. |
| 10 | `check.test.ts` | `item 10: wrappers and git options` | Table `ITEM_10`: 12 rows. 9 refused as `default-branch`, `env -C /tmp git push -f origin hl/1` refused as `force-push`, 2 allowed. |
| 11 | `check.test.ts` | `item 11: the LOOP.md calls are allowed` | Table `ITEM_11`: the 11 LOOP.md calls, each allowed. |
| 12 | `check.test.ts` | `item 12: order and result shape` | `git push --force origin main` gives `default-branch`. `git push origin hl/1; git push --tags` gives `tags-releases`. An allowed result and a refused result are each frozen (`Object.isFrozen`). One command per rule, each with the unique word `Zq7uniqword` (the `real-token` one also has a token): the rule is right, the reason is one line and not blank, and holds the word in no case. |
| 13 | `check.test.ts` | `item 13: a wrong call throws a TypeError that does not echo the value` | Each call throws a `TypeError` whose message holds neither `Zm13` nor `7351` (the markers in each bad value). `cmd`: a number, a bigint, null, undefined, true, a symbol, a list, an object with `toString`. `ctx`: null, undefined, a string, a number, a bigint, true, a symbol; `{}` and a ctx with no `repo`. `repo`: empty, blank, a tab, no slash, no name, no owner, three parts, a space, a trailing LF, an owner of dots (`..`), a number, null, a list. `defaultBranch` and `currentBranch` (each in turn): empty, blank, a tab, a number, true, a list, an object. `ownIssues`: a string, a number, an object, and lists with 0, a negative number, a fraction, a numeric string, NaN, Infinity, a bigint, null, a string. "a right call does not throw": `ownIssues: []`, `[1, 5, 437]`, all four fields set. |
| 14 | `shell.test.ts` | `item 14: splitCommands never throws on odd input` | `splitCommands` does not throw and gives an array, and `checkCommand` does not throw, for: an unterminated `'` and `"`, a lone backslash, a backslash at the end, `''`, only operators, `;`, `echo ${`, `echo $(git push`, an unclosed backtick, a heredoc with no end line. |
| 14 | `shell.test.ts` | `item 14: the fallback split after a stray ${` | `git push origin "main" ${` gives a command whose first four words are `git`, `push`, `origin`, `main`; `checkCommand` gives `default-branch`. |
| 14 | `shell.test.ts` | `item 14: a leading NAME=value is in assigns` | `FOO=1 git push origin main`: one command, `assigns` is a Map with `FOO` = `1`, words `git push origin main`. `A=1 B=two git status`: assigns `A`, `B` in order. `git status`: empty assigns. |
| 14 | `shell.test.ts` | `item 14: each 200,000-character input is split in under 2 seconds` | Each input is exactly 200,000 characters, timed with `performance.now()`, under 2000 ms, no throw: `echo a; ` repeated, `echo "` + letters + `"`, `$(` repeated, a backtick repeated, a newline repeated, a backslash and `n` repeated. |
| 15 | `exports.test.ts` | `item 15: core exports` | `core.checkCommand` is the same function as `checkCommand` from `never/check.ts`. `splitCommands` is not a key of the core and not `in` it. `CheckContext` and `CheckResult` are type-only imports from `src/core/index.ts`, used in a call, so typecheck proves they are exported. The core call gives `default-branch` for `git push origin main` and `{ ok: true }` for `git push origin hl/214-command-checker`. |
| 16 | `check.test.ts` | `item 16: tables have no prototype` | Table `ITEM_16`: the 8 commands of the item, each allowed, with no throw. |
| 17 | command | prove phase | `npm ls shell-quote`, the `node -e` print of the range, a plain `npm ci`, `grep -rn "from 'shell-quote'" src`. |
| 18 | command | prove phase | `git diff --name-only origin/main...HEAD`. |
| 19 | command | prove phase | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`. |
| 20 | command | prove phase | `grep -n "never/check" docs/architecture.md`, the `Planned:` line, `decisions.md`, `grep -n "does not see" src/core/never/check.ts`. |
| 21 | run | prove phase | After `npm run build`, `node --input-type=module -e` imports `checkCommand` from `dist/core/index.js` for `git push origin main` and `git push origin hl/214-command-checker`. |

Rows in all tables of `check.test.ts`: 212 (37 + 19 + 11 + 19 + 18 + 25 + 14 + 8 + 30 + 12 + 11 + 8). The item 1 table repeats some commands of the other items on purpose, so it stands on its own.

## How the files were checked

- `node_modules/.bin/prettier --write test/core/never/`: done.
- A python `ord(c)` scan of `test/core/never/*.ts`: the first write put real U+2028 and U+2029 in the item 1 line-break regex (memory `tooling/escape-line-separators.md`). They are `\u` escapes now, and the scan finds no control character but LF.
- `grep -nE "gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{10,}" test/core/never/*.ts`: no match.
- `node_modules/.bin/eslint test/core/never/`: before the build, only errors from the missing modules (`no-unsafe-*` on unresolved types). With throwaway typed stubs of `check.ts`, `shell.ts` and the index export (removed again, not committed), eslint and `tsc -p tsconfig.test.json` both passed with no error, and vitest collected 302 tests in the three new files.

## Run before the build

`node_modules/.bin/vitest run test/core/never/`, 2026-12-11, on `hl/214-command-checker` with no `src/core/never/check.ts` or `shell.ts`:

```
 FAIL  test/core/never/check.test.ts [ test/core/never/check.test.ts ]
Error: Cannot find module '../../../src/core/never/check.js' imported from /home/user/HydraLoop.worktrees/hl-214-command-checker/test/core/never/check.test.ts
 FAIL  test/core/never/exports.test.ts [ test/core/never/exports.test.ts ]
Error: Cannot find module '../../../src/core/never/check.js' imported from /home/user/HydraLoop.worktrees/hl-214-command-checker/test/core/never/exports.test.ts
 FAIL  test/core/never/shell.test.ts [ test/core/never/shell.test.ts ]
Error: Cannot find module '../../../src/core/never/check.js' imported from /home/user/HydraLoop.worktrees/hl-214-command-checker/test/core/never/shell.test.ts
 Test Files  3 failed | 1 passed (4)
      Tests  91 passed (91)
```

The one passing file is the HL-213 `builtin.test.ts`. The three new files fail as they should.

## Notes for the builder

1. `null` or an explicit `undefined` for `defaultBranch`, `currentBranch` or `ownIssues`: item 13 says "set but", and the spec does not say if `null` counts as set. No test uses either. Pick one and say it in the module comment.
2. A `ctx` that is a list: not tested as "not an object". With no `repo` it throws a `TypeError` either way.
3. Item 8, "`git push origin main` plus a token": tested two ways. `GH_TOKEN=<token> git push origin main`, and `echo <token>; git push origin main`. The second needs `real-token` to run after the word rules of every command on the line, not per command, as `design.md` says ("Only when no word rule hits does `real-token` read the raw text").
4. Item 9, "a `#` comment that holds `git push --force`": tested as a comment after a command (`echo ok # git push --force`) and as a whole line (`# git push --force`).
5. Item 14, "`\n` repeated": tested both as a real newline and as a backslash and `n`.
6. Item 13, `repo` "not `owner/name`": the bad values follow the `hydraloop.yaml` rule in `src/core/config/kinds.ts` (`repoName`): an owner of only dots (`../x`), a space and a trailing LF are refused. `a.b/c-d_e` is a right value.
7. Item 12 and item 8: a reason must not hold the token or the unique word in any case. The refused result must have exactly the keys `ok`, `reason`, `rule`, and an allowed result must equal `{ ok: true }`.

## Approved test files

Approved in test spec review round 1 (with its three small findings applied). `git hash-object` of each:

| File | Hash |
| --- | --- |
| `test/core/never/check.test.ts` | `0ff8a89421b3f90c67fef4e31b91a863f807340e` |
| `test/core/never/shell.test.ts` | `c435fa3966a970ea964e5a8453b99e473f927532` |
| `test/core/never/exports.test.ts` | `78c33ce66805ba40bb5bd0df6c853061138e2b34` |
