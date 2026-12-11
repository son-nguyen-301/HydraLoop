# Investigation: HL-214 Write the command checker for git and gh

Issue #37. Story #35 (2.3, built-in never-rules and one checker). Epic #19 (E2). Sprint 2. Needs #36 (HL-213, closed).

## What exists

- `src/core/never/builtin.ts` (HL-213, D-046, D-047): the 7 built-in rules, frozen, each with an ID (`default-branch`, `force-push`, `repo-settings`, `tags-releases`, `other-repo`, `issue-text`, `real-token`) and one line of text. `NeverRuleId` is the union of the IDs. `neverRulesText` gives the rules as text. Nothing checks a command yet.
- `src/core/one-line.ts`: `oneLine(text)`, the D-041 fold. Not exported from the core.
- `src/core/index.ts` re-exports `./never/builtin.js`.
- `src/core/config/schema.ts`: `repo` is `owner/name`. The config has no default branch key; BASE is read from GitHub each run.
- No dependency parses shell text. `package.json` has commander, yaml and zod.
- `shell-quote` 1.12.0 (MIT, no dependencies, ships its own types) is the newest. Tried in a scratch folder:
  - `&&`, `||`, `;`, `|`, `&`, `(` and `)` come back as operator objects. `$(` comes back as a `$` word and a `(` operator.
  - An unquoted newline does not split commands: `a\nd` gives the words `a`, `d` in one command.
  - Backticks are not parsed: `` `git push -f` `` gives the words `` `git ``, `push`, `` -f` ``.
  - A comment swallows the rest of the text, past a newline.
  - A variable with no env gives an empty word. An env function that returns `$NAME` keeps it as text.
  - A heredoc body becomes plain words.
  - `index.d.ts` adds a global `join` overload to `Array` and `ReadonlyArray`. `parse.d.ts` alone does not.
- `planning/epics/E10-claude-adapter.yaml` plans HL-1012, `src/core/push-rules.ts` with `checkCommand(cmd)` and `checkPush(branch, flags)`, used by the hook (HL-1013) and `hydraloop push` (HL-1014). HL-215 (this story) also plans `hydraloop push` calling `checkCommand`. This task builds the checker in `src/core/never/`; the later tasks can call it.
- Memory `never/hard-rules-vs-story.md`: `CLAUDE.md` hard rules 1 and 5 are wider than story 2.3, and #437 asks Son whether npm publish is built in. #437 is open with no answer. Story 2.3 says only the built-in rules are checked by code, so npm publish stays out of the checker.

## What the issue asks

`checkCommand(cmd, ctx)` parses a shell command line and returns ok or the broken rule. It must catch:

- `git push` to main or `HEAD:main`;
- `--force`, `-f`, `--force-with-lease`;
- `--tags`, and `git push origin <tag>`;
- `git tag`;
- `gh release`, `gh repo edit`, `gh secret`;
- any push or gh call that names another owner/repo.

Commands joined with `&&`, `;` or `|` are each checked. Steps: `src/core/never/check.ts` with a small shell word splitter (use shell-quote), one rule function per built-in rule, return `{ ok: false, rule, reason }` with a plain message. Files: `src/core/never/check.ts`, `package.json`. Proof: `test/core/never/check.test.ts` has a table of at least 30 commands, allowed and refused, and checks each.

Step 3 of the issue body reads `[object Object]`. The plan source (`planning/epics/E02-config.yaml`) has the real text: "Return { ok: false, rule, reason } with a plain message." That is a bug in Son's issue generator, not in this task.

The story adds: the checker refuses `git push` to main, `--force` or `-f`, push with tags, `git tag` and `gh release create`; it refuses a push or API call to a repo other than the config's repo; only the built-in rules are checked by code.

## Depth

feature. The issue has the `size:feature` label. It is a new module with an API that HL-215, HL-1013 and HL-1014 will call, and a new dependency. No decision changes. Since an API is added, it gets a design stage (LOOP.md section 7) with a fresh reviewer.

## Open questions

- The shell-quote gaps above (newlines, backticks, comments, heredocs) need a small pre-pass, or the checker misses `a\ngit push --force` and checks heredoc bodies as commands.
- What the context holds: the config's repo is required. The default branch is not in the config, so the caller passes it, with `main` always refused too. The current branch is needed to judge `git push` with no refspec.
- `issue-text` and `real-token`: a command line cannot show who wrote an issue or what goes into a file. The issue asks for one rule function per built-in rule, so each needs a defined, narrow check.
- `gh api` is the way the runner reaches GitHub. `gh repo edit` and `gh secret` have REST twins that the checker should also catch, or the rule is easy to step around by mistake.
- Variables, aliases and scripts cannot be judged from the text. The checker guards against mistakes; it is not a sandbox.
