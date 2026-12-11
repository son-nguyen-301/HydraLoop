# Tests: HL-213

The tester wrote these before the build. Items 1 to 9 are in `test/core/never/builtin.test.ts` (91 tests, vitest), one `describe` block per item. Item 10 is the existing logger tests. Items 11 and 12 are command proofs, not tests.

Every config is built in the test, or parsed from YAML text in the test with `parseRepoConfig` and `parseGlobalConfig`. No file read, no GitHub call. Control characters are written only as `\u` escapes; a python `ord()` scan of the file finds no real control character but LF, and no character above ASCII.

## Names used below

| Name | Value |
| --- | --- |
| `EXPECTED` | The 7 `{ id, text }` pairs from the spec table, in order |
| `BUILTIN_TEXT` | The 7 lines `- <text>`, in order, joined with LF, no LF at the end |
| `withExtras(...x)` | `BUILTIN_TEXT`, then one line `- <x>` per extra, joined with LF |
| `never(...items)` | `neverRulesText({ never: items })`, called with any value |
| `textLoose(v)` | `neverRulesText(v)`, called with any value |

## Which test proves which item

| Item | Test (describe / it) | Inputs | Expected |
| --- | --- | --- | --- |
| 1 | `item 1: the 7 built-in rules` / `has exactly 7 rules` | `BUILTIN_NEVER_RULES` | Length 7 |
| 1 | same / `has the IDs in the spec order and each text exactly as in the spec table` | `BUILTIN_NEVER_RULES` | Equals `EXPECTED` |
| 1 | same / `each rule holds only an id and a text` | Each rule | Keys `id`, `text` |
| 1 | same / `the IDs are unique` | The 7 IDs | 7 distinct |
| 1 | same / `BUILTIN_NEVER_RULE_IDS equals the rules IDs in order` | `BUILTIN_NEVER_RULE_IDS` | The rules' IDs, and the 7 spec IDs in order |
| 1 | same / `a rule fits the NeverRule type and its id fits NeverRuleId` | First rule, typed | Typechecks; id `default-branch` |
| 2 | `item 2: the list, each rule and the IDs are frozen` / `the list, each rule and the ID list are frozen` | `Object.isFrozen` | true for the list, each rule, the ID list |
| 2 | same / `pushing a rule throws` | `push`, `pop`, set `[0]` on the list | `TypeError` each |
| 2 | same / `setting a rule text or id throws` | Set `text` and `id` on each rule | `TypeError` each |
| 2 | same / `setting or pushing an ID throws` | Set `[0]`, `push` on the ID list | `TypeError` each |
| 2 | same / `the rules and IDs are unchanged after those tries` | After the tries | Still `EXPECTED` and the 7 IDs |
| 3 | `item 3: no extra rules gives the 7 built-in lines` / `no argument gives the 7 lines` | `neverRulesText()` | `BUILTIN_TEXT` |
| 3 | same / `%s gives the 7 lines` (6 cases) | `undefined`, `null`, `{}`, `{ never: [] }`, `{ never: null }`, `{ never: undefined }` | `BUILTIN_TEXT` |
| 3 | same / `the text is 7 lines "- <text>" in order, joined with LF, with no LF at the end` | `{}` | The 7 literal lines; no CR; no LF at the end |
| 4 | `item 4: extra rules from config come after the built-in lines` / `{ never: ['a', 'b'] } gives the 7 lines, then - a, then - b` | `{ never: ['a', 'b'] }` | `withExtras('a', 'b')` |
| 4 | same / `a config from parseRepoConfig gives its two lines after the 7, in order` | YAML with `repo`, `owner`, `id`, `never: [publish to npm, use GraphQL in src/]`, `.config` | `withExtras` of the two, in order |
| 4 | same / `a config from mergeConfig gives the repo lines, then the global lines (D-016)` | Repo `never: [repo one, repo two]`, global `never: [global one, global two]`, `mergeConfig(...).config` | `withExtras('repo one', 'repo two', 'global one', 'global two')` |
| 4 | same / `a merged config with only a global never list gives the global lines` | No repo `never`, global `never: [global one]` | `withExtras('global one')` |
| 4 | same / `a merged config with no never list in either file gives the 7 lines` | `mergeConfig(null, input)` | `BUILTIN_TEXT` |
| 5 | `item 5: no config removes or changes a built-in rule` / `an extra equal to the %s text is left out, so that line shows once` (7 cases) | Each built-in text, as is, with spaces at the ends, with tab and LF at the ends | `BUILTIN_TEXT`; the line shows once |
| 5 | same / `an extra equal to a built-in text after the fold is left out` | `'Never\nforce-push.'`, `'Never \r\n force-push.'` | `BUILTIN_TEXT` |
| 5 | same / `only an exact match is left out: a text that differs in case shows as its own line` | `'never force-push.'` | `withExtras('never force-push.')` |
| 5 | same / `an extra equal to a built-in ID shows as its own line, and all 7 built-in lines stay` | The 7 IDs as extras | `withExtras` of the 7 IDs; each built-in line once |
| 5 | same / `a config with %s still has the 7 built-in lines first, in order` (4 cases) | Keys named like rules, a `builtin` key, a `rules` key, extras `'!force-push'` and `'-Never force-push.'` | First 7 lines are the built-in lines; line 8 is `- a` |
| 5 | same / `after any call, BUILTIN_NEVER_RULES is unchanged` | Calls with built-in texts, IDs, non-strings, bad shapes | List still `EXPECTED`; `neverRulesText()` still `BUILTIN_TEXT` |
| 6 | `item 6: each extra becomes one line` / `an extra with spaces at the ends is trimmed` | `'  a  '`, `'\ta b\t'` | `- a`, `- a b` |
| 6 | same / `the empty or blank extra %j is left out` (9 cases) | `''`, spaces, tab, LF, CR LF, `' \n \n '`, a lone U+2028, a lone ESC; alone and between `a` and `b` | `BUILTIN_TEXT`; `withExtras('a', 'b')` |
| 6 | same / `a repeat of an earlier extra shows once: %s` (4 cases) | `['a','a']`, `['a','  a  ']`, `['a b','a\nb']`, `['a\nb','a \r\n b']` | One line: `- a` or `- a b` |
| 6 | same / `a repeat keeps the place of the first one` | `a, b, a, c, b` | `withExtras('a', 'b', 'c')` |
| 6 | same / `%s between a and b gives - a b` (10 cases) | LF, CR LF, CR, `'a \n\n b'`, VT, FF, U+0085, U+2028, U+2029, a mixed run | `withExtras('a b')` |
| 6 | same / `three lines become one line` | `'one\ntwo\nthree'` | `- one two three` |
| 6 | same / `ESC between a and b gives - a b` | `'a\u001bb'` | `withExtras('a b')` |
| 6 | same / `%s between a and b gives - a b` (3 cases) | NUL, DEL, C1 U+009B | `withExtras('a b')` |
| 6 | same / `a tab inside an extra stays` | `'a\tb'` | `- a\tb` |
| 6 | same / `spaces inside an extra with no line break stay` | `'a  b'` | `- a  b` |
| 6 | same / `a faked rule line stays inside its one line` | `'a\n- Never mind.\u001b[2K'` | `- a - Never mind. [2K`; 8 lines in all |
| 6 | same / `the text holds no line break but the LF between lines, and no control character but a tab` | 5 extras with CR LF, U+2028, U+0085, ESC, NUL, tab | 12 lines; no control character but LF and tab |
| 7 | `item 7: a config or list of the wrong shape` / `a never that is %s gives the 7 lines, with no throw` (4 cases) | `never` a string, 42, an array-like object, `true` | No throw; `BUILTIN_TEXT` |
| 7 | same / `a config that is %s gives the 7 lines, with no throw` (3 cases) | Config a string, 7, `true` | No throw; `BUILTIN_TEXT` |
| 7 | same / `list items that are not strings are left out, and the string extras stay in order` | `['a', 1, null, { text: 'b' }, 'c', undefined, ['d'], true]` | No throw; `withExtras('a', 'c')` |
| 7 | same / `a list with holes gives only its strings` | `list[0] = 'a'`, `list[3] = 'b'` | `withExtras('a', 'b')` |
| 7 | same / `a config with no prototype works like a plain one` | `Object.create(null)` with `never: ['a']` | `withExtras('a')` |
| 7 | same / `the input config and its never list are not changed` | A config with a mixed `never` list and another key | Deep equal to its clone before; same list object; length 7 |
| 7 | same / `a frozen config and frozen never list work, so nothing is written to them` | Frozen `{ never: frozen ['a', ' b ', 2] }` | No throw; `withExtras('a', 'b')` |
| 8 | `item 8: the fold takes linear time` / `a, 100,000 spaces, LF, 100,000 spaces, b gives - a b in under 1 second` | The spec input | `withExtras('a b')`; `performance.now()` time under 1000 ms |
| 8 | same / `a, 100,000 spaces, b with no line break keeps the spaces, in under 1 second` | `a`, 100,000 spaces, `b` | The extra as is; under 1000 ms |
| 8 | same / `a, 100,000 line breaks, b gives - a b in under 1 second` | `a`, 100,000 CR LF, `b` | `withExtras('a b')`; under 1000 ms |
| 9 | `item 9: the core exports the never-rules` / `src/core/index.ts gives the same objects as src/core/never/builtin.ts` | `core.*` against `builtin.*` | Same objects (`toBe`) for `BUILTIN_NEVER_RULES`, `BUILTIN_NEVER_RULE_IDS`, `neverRulesText` |
| 9 | same / `the core export works as the module one does` | `core.neverRulesText()`, `({ never: ['a'] })` | `BUILTIN_TEXT`, `withExtras('a')` |
| 9 | same / `the core types fit the rules` | `core.NeverRule`, `core.NeverRuleId` | Typechecks; id `force-push` |
| 10 | `test/core/log.test.ts`: `item 4: the line`, `item 4: the levels`, `item 4: the default write`, `item 4: the logger object` | The fold cases of the log line | Same output after the fold moves to `src/core/one-line.ts` |
| 10 | `test/core/log-safe.test.ts`: `item 12: a safe log line` | Control characters, U+2028, a 200,000-space run | Same output, under 1000 ms |
| 10 | `test/core/log-exports.test.ts`: `item 7: core exports` | The core logger exports | Same objects |

Item 10 today: `node_modules/.bin/vitest run test/core/log` gives `Test Files 3 passed (3)`, `Tests 85 passed (85)`. They must give the same after the build.

## Failure before the build

~~~
node_modules/.bin/vitest run test/core/never/
~~~

~~~
 ❯ test/core/never/builtin.test.ts (0 test)
⎯⎯⎯⎯⎯⎯ Failed Suites 1 ⎯⎯⎯⎯⎯⎯⎯
 FAIL  test/core/never/builtin.test.ts [ test/core/never/builtin.test.ts ]
Error: Cannot find module '../../../src/core/never/builtin.js' imported from /home/user/HydraLoop.worktrees/hl-213-never-rules/test/core/never/builtin.test.ts
 ❯ test/core/never/builtin.test.ts:11:1
 Test Files  1 failed (1)
      Tests  no tests
~~~

It fails because `src/core/never/builtin.ts` does not exist yet. `eslint test/core/never/builtin.test.ts` fails now for the same reason only: 71 `no-unsafe-*` errors on the types it cannot resolve. `prettier --check` passes.

To check the tests themselves, the tester ran them once against a throwaway module written from the spec, with `export * from './never/builtin.js'` added to `src/core/index.ts`. Both were removed before the commit. With it: 91 tests pass, `eslint` on the file is clean, and `tsc -p tsconfig.test.json` is clean. Each of these wrong builds fails tests: rules not frozen, no check against the built-in texts, an LF at the end, and the old fold regex `/\s*[\r\n]+\s*/g` (the no-line-break case took 3.3 s).

## Tester notes

Notes 1 to 3 are folded into spec items 6 and 8 (commit 44a56d8, and item 8 reworded after the test spec review). Note 4 is answered in decisions.md.

1. Item 8 as written does not catch the slow fold. With `a`, 100,000 spaces, LF, 100,000 spaces, `b`, the old regex `/\s*[\r\n]+\s*/g` finishes fast, because the LF ends each match. The slow case in memory `cli/fold-lines-linear.md` is a long run of spaces with no line break. The tests add that case (`a`, 100,000 spaces, `b`, under 1 second). The spec could name it in item 8.
2. Item 6 names only ESC among the other control characters. The tests also check NUL, DEL and C1 U+009B, taking "control character" as U+0000 to U+001F and U+007F to U+009F, the range in `src/core/log.ts`. The spec puts the fold in one helper shared with the logger, so this follows.
3. An extra that is only a line break or a control character, such as a lone U+2028 or ESC, is blank after the fold, so it is left out. The spec implies this ("empty after that"); the tests check it.
4. Not a contradiction for this task, but worth a look: `CLAUDE.md` hard rule 5 lists "never publish to npm" with the built-in never-rules. The spec's 7 rules, from story 2.3, leave it out. Today it is in the `never` list of `hydraloop.yaml`, so it still reaches `neverRulesText` as an extra.

## Approved test files

| File | git hash-object |
| --- | --- |
| `test/core/never/builtin.test.ts` | `1bc5afe43ebe86f6594f9eee008ba52a4564aad3` |
