# HL-318 investigation

Task: HL-318 - Record real API answers as fixtures (issue #67). Story #64 (3.5 Fake GitHub for tests), epic #44. Needs #63 (HL-315), closed.

## What exists today

- `scripts/smoke-github.ts` (HL-315): `main(argv, deps)` reads `--repo` with `node:util` `parseArgs`, builds the client with `deps.makeClient(repo)`, and `runSmoke(client, out)` makes the 12 read calls. It takes the first open issue and the first PR of the lists. It prints one line per call and a count line. Exit 0, 1 or 2 (D-092).
- `createClient({ repo }, { fetch })` (`src/core/github/client.ts`) takes a fetch, so a wrapper can see every answer the client reads.
- The mappers are private in `src/core/github/rest-client.ts` (`toIssue`, `toPullRequest`, `toComment`) and `src/core/github/ci.ts` (`readRunPage`, `readStatusPage`). The blocked-by list goes through `toIssue` (`dependencies.ts`). A test reaches them through the client with a fake fetch, as `test/core/github/dependencies.test.ts` does.
- The mappers default a missing field (a missing `body` gives `''`, a missing `milestone` gives `null`, a missing `draft` gives `false`). So "maps with no error" alone does not catch a renamed field. The test must also check each field the mapper reads is in the answer.
- `test/fixtures/` is ignored by Prettier and ESLint, so fixture JSON stays as written.
- Real answers checked with `gh api` on 2026-12-12: issue #67 has a milestone, 5 labels, a dependency summary, 1 comment and 1 blocker. PR #483's head has 2 check runs and 0 commit statuses (combined status `pending`, empty list). The first open issue (#484, the smoke's pick) has 0 comments and 0 blockers.

## What the issue asks

1. A `--record` flag on the smoke script that writes answers to `test/fixtures/github/`.
2. Logins, emails and repo names replaced with fixed fake values before saving.
3. `test/core/github/mappers.test.ts` maps every fixture with no missing field.

Answers to save: one issue, one PR, a comment list, check runs, a combined status, a blocked-by list.

## Depth

small (the `size:small` label). One area, no new module in `src/`, no decision change. Two additions get draft decisions: the record flag with its file set, and the `--issue` and `--pull` flags.

## Open questions

- The smoke takes the first open issue, which has no comments and no blockers today, so its comment and blocker fixtures would be empty lists and prove little. Pick: add `--issue <n>` and `--pull <n>` to choose them. This changes the usage line, so the HL-315 test's `USAGE` constant changes with it (one line, named in the spec).
- User ids and avatar URLs stay as GitHub sent them: the issue names logins, emails and repo names only.
