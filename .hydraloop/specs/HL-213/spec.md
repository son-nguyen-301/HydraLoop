# Spec: HL-213 Define the built-in never-rules as data and text

## Goal

The core holds the built-in never-rules once, as a frozen list. Each rule has an ID, so the checker (HL-214) can say which rule a command broke, and one plain line of text, so prompts and the rules pack (HL-902) can show it. `neverRulesText(config)` gives the built-in rules, then the extra rules from config. No config value can change or remove a built-in rule.

## In scope

- `src/core/never/builtin.ts`, new, with:
  - `BUILTIN_NEVER_RULE_IDS`: the 7 IDs, in this order, frozen: `default-branch`, `force-push`, `repo-settings`, `tags-releases`, `other-repo`, `issue-text`, `real-token`.
  - `type NeverRuleId`: the union of those IDs.
  - `interface NeverRule { readonly id: NeverRuleId; readonly text: string }`.
  - `BUILTIN_NEVER_RULES`: the 7 rules in the order of the IDs. The list and each rule are frozen. The text of each, exactly:

    | ID | Text |
    | --- | --- |
    | `default-branch` | `Never push to main or the default branch.` |
    | `force-push` | `Never force-push.` |
    | `repo-settings` | `Never change repo settings, branch protection or secrets.` |
    | `tags-releases` | `Never push tags or publish releases.` |
    | `other-repo` | `Never touch another repo.` |
    | `issue-text` | `Never edit issue text you did not write.` |
    | `real-token` | `Never put a real token in any file, .env included.` |

  - `neverRulesText(config?)`: the rules as text. One rule per line, each line `- <text>`, lines joined with LF, no LF at the end. The 7 built-in lines come first, in list order. Then each extra rule from `config.never`, in its order, made one line: split on runs of line breaks (CR, LF, VT, FF, U+0085, U+2028, U+2029), make each other control character but a tab a space, trim each part, drop empty parts, join with one space. Linear time. An extra is left out when it is empty after that, when it equals a built-in rule's text, or when it equals an earlier extra (exact match after the fold). An item that is not a string is left out. A `config` that is missing, null or not an object, or whose `never` is missing, null or not a list, gives the 7 built-in lines only. It never throws for those inputs and never changes its input.
  - Parameter type: `NeverRulesConfig`, exported, `{ readonly never?: readonly unknown[] | null } | null | undefined`, so a `RepoConfig` and `MergedConfig.config` both fit.
- The fold lives in one helper, `src/core/one-line.ts` (`oneLine(text)`, not exported from the core), which `src/core/log.ts` also uses, so the two folds cannot drift (D-041). The log line does not change.
- `src/core/index.ts` exports `BUILTIN_NEVER_RULE_IDS`, `BUILTIN_NEVER_RULES`, `neverRulesText` and the three types (`NeverRule`, `NeverRuleId`, `NeverRulesConfig`).
- `docs/architecture.md`: the list of what the core has today names `src/core/never/builtin.ts`, and the planned line keeps the checker as planned.
- A draft decision for the IDs, the text and the text format.

## Out of scope

- The command checker (HL-214), `hydraloop push` (HL-215), the token scan (HL-216), the rules pack (HL-902).
- Reading the global file or merging. The caller passes a config (D-016 already joins both `never` lists).
- Any change to `CLAUDE.md`, `AGENTS.md` or `hydraloop.yaml`.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/never/builtin.test.ts`: `BUILTIN_NEVER_RULES` has exactly 7 rules, with the IDs in the order above and each text exactly as in the table. IDs are unique. `BUILTIN_NEVER_RULE_IDS` equals the rules' IDs in order. |
| 2 | test | Same file: `BUILTIN_NEVER_RULES`, each rule in it and `BUILTIN_NEVER_RULE_IDS` are frozen. Pushing a rule, setting a rule's `text` or `id`, or setting an ID throws (ES modules are strict). |
| 3 | test | Same file: `neverRulesText()` with no argument, `undefined`, `null`, `{}`, `{ never: [] }`, `{ never: null }` and `{ never: undefined }` each gives exactly the 7 lines `- <text>` in order, joined with LF, with no LF at the end. |
| 4 | test | Same file: `{ never: ['a', 'b'] }` gives the 7 built-in lines, then `- a`, then `- b`. A config made by `parseRepoConfig` from YAML text in the test (with `repo`, `owner`, `id` and a `never` list of two lines) gives its two lines after the 7 built-in lines, in order. A config from `mergeConfig` with a global `never` list gives the repo lines, then the global lines (D-016), after the built-in lines. |
| 5 | test | Same file: no config removes or changes a built-in rule. An extra equal to a built-in text (also with spaces at the ends) is left out, so that line shows once. An extra equal to a built-in ID shows as its own line and all 7 built-in lines stay. After any call, `BUILTIN_NEVER_RULES` is unchanged. |
| 6 | test | Same file: an extra with spaces at the ends is trimmed; an empty or blank extra is left out; a repeat of an earlier extra (also after trim or fold) shows once; `'a\nb'`, `'a\r\nb'`, `'a \n\n b'` and each of VT, FF, U+0085, U+2028 and U+2029 between `a` and `b` give `- a b`; any other control character but a tab (U+0000 to U+001F and U+007F to U+009F, for example ESC, NUL, DEL, U+009B) between `a` and `b` gives `- a b`; an extra that is only line breaks or control characters is left out; a tab stays. |
| 7 | test | Same file: a `never` that is not a list (a string, a number, an object), a config that is not an object (a string, a number), and list items that are not strings (number, null, object) give the built-in lines plus only the string extras, with no throw. The input config and its `never` list are not changed. |
| 8 | test | Same file: an extra of `a`, 100,000 spaces, LF, 100,000 spaces, `b` gives `- a b` in under 1 second. `a`, 100,000 CR LF pairs, `b` gives `- a b`, and `a`, 100,000 spaces, `b` with no line break keeps the extra as is, each in under 1 second (the slow case of the old fold, memory `cli/fold-lines-linear.md`). |
| 9 | test | Same file: `src/core/index.ts` exports `BUILTIN_NEVER_RULES`, `BUILTIN_NEVER_RULE_IDS` and `neverRulesText`, the same objects as `src/core/never/builtin.ts`. |
| 10 | test | The existing logger tests (`test/core/log*.test.ts`) still pass after the fold moves to `src/core/one-line.ts`. |
| 11 | command | `grep -F 'src/core/never/builtin.ts' docs/architecture.md` finds the line in the list of what the core has today. |
| 12 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` all pass. |
