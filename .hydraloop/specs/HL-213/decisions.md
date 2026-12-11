# Draft decisions: HL-213

These get D-numbers when the task lands.

| Decision | Why |
| --- | --- |
| The built-in never-rules are 7 rules in `src/core/never/builtin.ts`, frozen, in this order, each with a fixed ID and one line of text: `default-branch` "Never push to main or the default branch.", `force-push` "Never force-push.", `repo-settings` "Never change repo settings, branch protection or secrets.", `tags-releases` "Never push tags or publish releases.", `other-repo` "Never touch another repo.", `issue-text` "Never edit issue text you did not write.", `real-token` "Never put a real token in any file, .env included." An ID never changes; a new rule is a new row. | Story 2.3 lists these 7. Three are worded as `CLAUDE.md` hard rules 1 and 5 have them, which are wider than the story: the default branch, branch protection, and any file. The checker (HL-214) names a broken rule by its ID. |
| `neverRulesText(config)` gives one line per rule, `- <text>`, joined with LF and no LF at the end: the 7 built-in rules first, then each extra from `config.never` in order. An extra is made one line the way a log line is (D-041, through `src/core/one-line.ts`), and is left out when it is empty, equals a built-in text, or repeats an earlier extra. A missing or odd `config` or `never`, or a non-string item, gives no extra and no throw. No config value removes or changes a built-in rule. | The story says extra rules are added and never remove a built-in one. One list item per rule fits a Markdown rules pack and a prompt. A repeat would only make the text longer. |
