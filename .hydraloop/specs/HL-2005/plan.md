# HL-2005 plan

## Files

- `.github/ISSUE_TEMPLATE/task.yml`: change line 40 to `      description: 'Each check names its proof type: test, command, run or live.'`. Single quotes, as the file uses for `title` and `placeholder`.
- `test/docs/issue-templates.test.ts` (new, written by the tester).
- `.hydraloop/specs/HL-2005/`: investigation, rules pack, spec, plan, tests, evidence.

## Steps

1. Tester writes `tests.md` and `test/docs/issue-templates.test.ts`, runs it on the code as it is, and records the failure on `task.yml`.
2. A fresh reviewer checks the test spec.
3. Build: quote line 40. Run the test and every check.
4. Prove items 1 to 5. Save the evidence.
5. Review: a code reviewer and a security reviewer (`.github/` is a guard path).

## Tests to add

`test/docs/issue-templates.test.ts`: lists the files in `.github/ISSUE_TEMPLATE/` that end in `.yml` or `.yaml`, expects at least `epic.yml`, `story.yml` and `task.yml`, and for each file checks no parse errors, no warnings, and a mapping with a string `name`, a string `description` and a non-empty `body` list. Reads only repo files. No network.

## Risks

- GitHub may also reject a form for a schema fault the test does not check. Item 6 is the live check for that.
- Quoting changes nothing in the value; item 3 proves it.
