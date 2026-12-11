# Investigation: HL-213 Define the built-in never-rules as data and text

Issue #36. Story #35 (2.3, built-in never-rules and one checker). Epic #19. Sprint 2. Needs #21 (HL-201, closed).

## What exists

- No `src/core/never/` folder. No code names the never-rules today.
- `src/core/config/schema.ts`: the repo config has `never: lines.optional()`, a list of one-line texts (`line` in `src/core/config/kinds.ts`: one line with at least one non-space character).
- `src/core/config/global-schema.ts` has a `never` list too. `src/core/config/merge.ts` joins both lists, repo items first, exact duplicates removed (D-016). So a merged config and a repo-only config both carry `never?: string[]`.
- `src/core/index.ts` re-exports each core module with `export *`.
- `src/core/log.ts` folds a run of line breaks to one space in linear time (D-041, memory `cli/fold-lines-linear.md`).
- `CLAUDE.md` hard rule 1 and 5 hold the repo's own never-rules. They are wider than the story's list: "default branch" (not only main), "branch protection", and "a real token in any file" (not only `.env`).
- `docs/architecture.md` lists what the core has today and says the never-rules checker is planned (E2).

## What the issue asks

1. `src/core/never/builtin.ts` with the 7 rules from the design, as a frozen list. Each rule has an ID and a plain-text line.
2. `neverRulesText(config)`: the built-in rules, then the extra rules from config.
3. Proof: `test/core/never/builtin.test.ts` checks the 7 rules are there and an empty config still has them.

The design doc needs a connector this session does not have. Story 2.3 in `planning/epics/E02-config.yaml` copies the design's list: never push to main, never force-push, never change repo settings or secrets, never push tags or publish releases, never touch another repo, never edit issue text you did not write, never put a real token in .env. That is the 7.

Later tasks lean on this: HL-214 (`checkCommand` returns the broken rule's ID), HL-216 (the token rule), HL-902 (the rules pack puts the built-in rules first at level hard), HL-1103 (global never-rules on top of the built-in ones).

## Depth

small. The issue has the `size:small` label. One new file in one area, no command, no file format, no decision change. It adds one new choice (the rule IDs and text, and the text format), written as a draft decision.

## Open questions

- Wording: take the story's 7 rules, widened to match `CLAUDE.md` where it says more (default branch, branch protection, any file). A wider rule is never weaker. Pick: widen.
- IDs: short kebab-case names, so a checker message reads well: `default-branch`, `force-push`, `repo-settings`, `tags-releases`, `other-repo`, `issue-text`, `real-token`.
- Extra rules that repeat a built-in rule's text, or each other, are left out of the text once. The built-in list never changes.
