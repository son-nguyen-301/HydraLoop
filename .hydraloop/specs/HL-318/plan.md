# HL-318 plan

## Files

- `scripts/smoke-github.ts`: the three flags, the recorder, `scrubAnswers`, the fixture writes, the new exports.
- `test/scripts/smoke-github-record.test.ts` (new, tester): items 2, 3 and 4.
- `test/scripts/smoke-github.test.ts`: the `USAGE` line only.
- `test/core/github/mappers.test.ts` (new, tester): item 1.
- `test/fixtures/github/*.json` (new, six files): recorded by the run in item 5.
- `CONTRIBUTING.md`: the `smoke:github` row.

## Steps

1. Tester writes the tests; they fail (no flags, no `scrubAnswers`, no fixtures).
2. `readArgs`: add `--issue`, `--pull` (string, checked by a regex and `Number.isSafeInteger`) and `--record` (boolean) to the `parseArgs` options.
3. `runSmoke(client, out, pick)`: issue number from `pick.issue` or the list; PR number and sha from `getPullRequest(pick.pull)` or the list.
4. `recordingFetch(base, kept)`: a `Fetch` that awaits `base`, and for `GET` and status 200 reads `answer.clone().json()` in a try, keeping the first value per `new URL(url).pathname`.
5. `scrubAnswers`: collect logins (one walk), then one walk that rebuilds each value and maps strings through the four replacements. Build each login regex with escaped text and the `i` flag, and lookarounds `(?<![A-Za-z0-9-])` and `(?![A-Za-z0-9-])`.
6. `main`: after `runSmoke`, when recording, pick the six answers by path regex, scrub them, write them, print the lines, and fold record failures into the exit code.
7. Entry: `makeClient: (repo, fetch) => createClient({ repo }, fetch === undefined ? {} : { fetch })`, `fetch: globalThis.fetch`, `writeFile` with `mkdirSync(dirname, { recursive: true })` and `writeFileSync`.
8. Record the fixtures live (item 5), run every check, update `CONTRIBUTING.md`.

## Risks

- A real answer may hold a login in a body text (a mention). The login walk replaces it anywhere in a string, so item 6 catches what is left.
- The `i` flag folds more than A-Z in some engines only with `u`; logins are ASCII, so plain `i` is enough.
- The status fixture has an empty `statuses` list (no repo uses commit statuses). The test checks its keys; the item's per-status checks run on zero items. Named here so the reviewer sees it.
