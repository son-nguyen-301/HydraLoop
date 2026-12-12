# Spec: HL-216 Scan for real tokens before a commit

## Goal

The never-rule `real-token` (D-046) is text in a prompt today. This task checks it by code: `scanSecrets` finds common token shapes in added lines, and `hydraloop push` refuses a branch whose diff adds one.

## In scope

### `src/core/never/secrets.ts` (new), exported from `src/core/index.ts`

Types:

- `SecretKind` = `'github-token' | 'sk-key' | 'slack-token' | 'aws-key' | 'named-hex'`.
- `ScanLine` = `{ line: number; text: string }`. `ScanFile` = `{ path: string; lines: readonly ScanLine[] }`.
- `SecretFinding` = `{ path: string; line: number; kind: SecretKind }`. It never holds the token text.

`scanSecrets(files: readonly ScanFile[]): readonly SecretFinding[]`

- Scans each line's `text` and gives at most one finding per line: the first shape in the table order below that hits the line (a later shape on the same line is not reported). Findings come in input order: file by file, line by line. The result and each finding are frozen.
- A wrong call throws `TypeError('scanSecrets needs a list of files, each { path, lines: [{ line, text }] }.')`: `files` is not an array, an item is not an object, `path` is not a string, `lines` is not an array, a line is not an object, `line` is not a whole number of 1 or more, or `text` is not a string. Any step on the argument that throws (a getter, a Proxy trap, a revoked Proxy) gives the same `TypeError`. The message never holds a value.

Shapes, in this order. "Start" means the shape starts at the start of the text or after a character that is not an ASCII letter or digit. "Body" is the part named in brackets.

| # | Kind | Shape |
| --- | --- | --- |
| 1 | `github-token` | start, then `ghp_`, `gho_`, `ghu_`, `ghs_` or `ghr_`, then [36 or more ASCII letters or digits] |
| 2 | `github-token` | start, then `github_pat_`, then [22 or more ASCII letters, digits or `_`] |
| 3 | `sk-key` | start, then `sk-`, then [20 or more ASCII letters, digits, `_` or `-`]; the body holds at least one letter and at least one digit |
| 4 | `slack-token` | start, then `xox` and one of `a b p o s r`, then `-`, then [10 or more ASCII letters, digits or `-`]; the body holds at least one digit |
| 5 | `aws-key` | start, then `AKIA`, then [exactly 16 upper-case ASCII letters or digits], then the end of the text or a character that is not an ASCII letter or digit |
| 6 | `named-hex` | [32 or more hex digits, either case], with no ASCII letter or digit right before or after the run, and right before the run, within the 64 characters before it: a name, an optional `"` or `'`, optional spaces, `=`, `:` or `=>`, optional spaces, an optional `"` or `'`. The name is a run of ASCII letters, digits, `_`, `.` or `-` that holds `key` or `token` in any case, and starts at the start of that 64-character window or after a character outside that set. A name cut by the window start counts from there: `KEY`, 60 `q`, `=`, then the run is a hit; with 61 `q` it is not. Any name that holds `key` or `token` counts (`monkey=` too). |

Each shape takes the longest body its run allows (the run ends at the first character outside its set). A run that fails the shape's extra rule (no digit, say) is not a hit, and the scan goes on after it. A hit whose body is a placeholder is not a hit either, and the scan of the line goes on: `ghp_` plus 36 `x`, then a real `sk-` key, gives `sk-key`.

**Placeholder.** A hit is not a finding when its body, in lower case: (a) holds 4 or fewer different characters (`xxxx…`, `0000…`, `abab…`), or (b) contains `xxxx`, `your`, `example`, `placeholder`, `changeme` or `redacted`. So `ghp_` plus 36 `x`, `AKIAXXXXXXXXXXXXXXXX`, `API_KEY=00000000000000000000000000000000` and `sk-your-token-here-0123456789` pass. `xxx` alone, or `your-token-here` after `TOKEN=`, is shorter than every shape, so it never hits.

**Linear.** Each line scans in time linear in its length; a 200,000-character line of any one repeated near-miss (`github_pat_` and a space, `sk-a1` and a space, 31 hex digits and a space, `key=`, `ghp_`, 35 letters and a space), and `sk-` followed by 200,000 letters with no digit, each scans in under 1 second and gives no finding.

`diffHeaderLines(diff: string): readonly string[]` (review round 1)

Gives every non-empty line outside a hunk (the same hunk rules as `addedLines`), frozen, in diff order: the lines that name the files (`diff --git`, `---`, `+++`, `rename to`, `Binary files`). A wrong call throws `TypeError('diffHeaderLines needs the diff text as a string.')`. Linear.

`addedLines(diff: string): readonly ScanFile[]`

Reads `git diff` output in the unified format and gives the added lines per new path. Rules:

- Outside a hunk, a line `+++ <name>` sets the path: `/dev/null` means no path; `b/<p>` gives `<p>`; `"b/<p>"` (git's quoted form) gives `"<p>"`, kept quoted; one trailing tab is dropped first. Any other `+++` name is kept as is.
- A line `@@ -<a>[,<b>] +<c>[,<d>] @@<anything>` starts a hunk: the next new line number is `<c>`, and the hunk holds `<b>` old and `<d>` new lines (1 when the count is left out).
- Inside a hunk, while old or new lines are left: `+<text>` is an added line at the next new number (then the number goes up by 1); `-<text>` uses one old line; ` <text>` (context) uses one of each and the number goes up by 1; an empty line counts as context too (git prints a blank context line that way with `diff.suppressBlankEmpty`, review round 1); a line that starts with `\` is skipped; any other line ends the hunk. A hunk line that starts with `+++` is an added line, not a header.
- Outside a hunk, a `diff --git ` line clears the path until the next `+++` line.
- A trailing `\r` on a line is dropped. Lines with no path (a deleted file) are dropped. Files with no added line are left out. Paths come in diff order; a path seen twice is two entries.
- A wrong call (`diff` not a string) throws `TypeError('addedLines needs the diff text as a string.')`.
- Linear in the size of the diff.

### `hydraloop push` (`src/cli/commands/push.ts`)

After the HL-215 refusals (step 5 of the HL-215 spec, `checkCommand` included) and before the first `git push`, the handler scans the branch. `<B>` is the branch, `<base>` is `config.base` when it is set and is not `default-branch`, else `main`. Each git call runs in the config folder through `deps.git`.

1. **Branch.** `['rev-parse', '--verify', '--quiet', 'refs/heads/<B>^{commit}']`. Exit not 0: there is no local branch to scan; skip to the push (git fails on the full refspec, exit 21, as in HL-215).
2. **From.** `['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/<base>^{commit}']`. Exit 0: `<from>` is `refs/remotes/origin/<base>`. Else the branch is all new: `['rev-parse', '--show-object-format']`; when its exit is 0 and its stdout, trimmed, is `sha256`, `<from>` is `6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321`, else `4b825dc642cb6eb9a060e54bf8d69288fbee4904` (the empty tree).
3. **Diff.** `['-c', 'core.quotePath=true', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-relative', '-M', '-U0', '--src-prefix=a/', '--dst-prefix=b/', '<from>', 'refs/heads/<B>', '--']`. Exit not 0: refuse with `push refused: cannot read the diff of <B> for the token scan.`
4. **Names.** `scanSecrets` on the lines of `diffHeaderLines(stdout)`, each with every C escape git writes in a quoted name (a backslash and 1 to 3 octal digits, or a backslash and any one character) made a space, so `\303\251` or `\t` right before a token does not hide it (review round 2). A finding refuses with `push refused (real-token): a file name in the diff holds what looks like a real token (<kind>).`, which never prints the name (review round 1).
5. **Scan.** `scanSecrets(addedLines(stdout))`. With findings, refuse with `push refused (real-token): <path> line <n> holds what looks like a real token (<kind>).` for the first finding, plus ` <m> more found.` when there are `<m>` more (`m >= 1`).

Each refusal is a `HydraError` code `USAGE` (exit 23), and no `git push` runs. A runner that rejects (git cannot start, a signal, too much output) gives `INTERNAL` (exit 22), as in HL-215. Success output and `data` do not change. The default runner also sets `GIT_NO_REPLACE_OBJECTS=1`, so a replace ref cannot change what the diff reads while git push sends the real objects (review round 1).

The module comment of `push.ts` and the "Does not see" list below say what the scan misses.

### Docs

`docs/architecture.md`: a line for `src/core/never/secrets.ts` after the `check.ts` line, and the `push` sentence in the CLI paragraph says it refuses a branch whose diff adds what looks like a real token.

### Draft decisions

In `decisions.md`.

## Does not see

The scan guards against mistakes; it is not a secret scanner. It does not see:
- shapes not in the table: other providers, AWS `ASIA` keys, secrets next to names without `key` or `token` (`SECRET=`, `password:`), a `Bearer` header, base64 secrets, a token split across lines or built by code;
- lines that were already on `origin/<base>`, files git calls binary, and a file removed or renamed with no change;
- commit messages and author names (the branch name is `checkCommand`'s);
- commits that are not on the branch tip's tree (a token added and then removed in a later commit of the same branch);
- git config that makes files binary (`core.bigFileThreshold`), which is the binary kind above; #481;
- an `origin/<base>` that is stale (the scan uses the local remote-tracking ref; it does not fetch);
- a token whose body hits a placeholder rule (about 1 in 10,000 real tokens contain `your` or `xxxx`, so they pass);
- a diff larger than the runner's output limit (10 MB): the runner rejects and the push stops with `INTERNAL`.

## Wrong refusals it can make

- The diff is tree to tree, not from the merge base. A token-shaped line that `origin/<base>` deleted after the branch was cut shows as added, so push refuses until the branch is rebased or merges `origin/<base>`.
- A header line holds the old name too, so removing or renaming a file whose old name looks like a token refuses.

## Out of scope

- The Claude Code hook (HL-1013) and a pre-commit hook. The issue title says "before a commit"; its steps put the scan in `hydraloop push`, which is the one place it runs.
- Any change to `checkCommand`, `hasTokenShape`, D-046, D-049 or D-074.

## Changed HL-215 tests

`test/cli/push.test.ts` must list the new git calls. Its fake git answers code 99 to any unscripted call, so these tests change and nothing else: item 7 "every push try runs in the config folder", item 2 "reads the branch, then runs git push -u origin <branch>, both in the config folder", item 3 "pushes the named branch and makes no symbolic-ref call" and "takes the --branch=<name> form too". The fake git gets answers for the three scan calls (a branch that exists, an `origin/main` that exists, an empty diff), and the expected call lists add the scan calls before the push. No expected output, exit code or other assertion changes.

## Acceptance items

| # | Proof | Item |
| --- | --- | --- |
| 1 | test | The issue's check: `test/core/never/secrets.test.ts` finds a fake `ghp_` token (built at run time, so the test file holds no token shape) and allows a placeholder (`ghp_` plus 36 `x`). |
| 2 | test | Each shape 1 to 6 gives its kind, path and line; each extra rule and each edge: 35 and 36 body characters for `ghp_`, 21 and 22 for `github_pat_`, 19 and 20 for `sk-`, `sk-` with no digit or no letter, `xoxb-` with no digit, `AKIA` with 15, 16 and 17 characters, 31 and 32 hex digits, a hex run with a non-hex letter right after it (a digit only makes the run longer), a name with no `key` or `token`, each of `=`, `:` and `=>`, quotes and spaces, a name that starts more than 64 characters before the run, and a shape right after a letter or digit (`xghp_…`, `task-…`, `disk-…`). |
| 3 | test | Placeholders: 4 or fewer different characters pass and 5 are found; each of the six words passes, in any case. |
| 4 | test | One finding per line (the first shape in table order); findings in input order; the result and each finding frozen; no finding holds the token text. |
| 5 | test | `addedLines`: two files, two hunks with and without counts, a hunk line that starts with `+++`, a `-` and a context line, a `\ No newline` line, a deleted file, a quoted path, a trailing tab, a binary file, a `\r`, a new file and a file with only removed lines. |
| 6 | test | Linear: each near-miss line of 200,000 characters in the spec scans in under 1 second, and a diff of 100,000 added lines reads in under 2 seconds. |
| 7 | test | Wrong calls throw the two fixed `TypeError` messages, for each case in the spec, a getter that throws, a Proxy whose trap throws and a revoked Proxy. |
| 8 | test | `push` with a fake git: the scan calls come in the spec's order with the exact args, after the HL-215 checks and before the push; a token in an added line refuses with the exact line and exit 23 and runs no push; a second and third finding add ` 2 more found.`; a placeholder pushes; a token only on a `-` line pushes; no local branch skips the diff and pushes; no `origin/<base>` uses the empty tree, the sha256 one when the format is `sha256`; `base: hl/release` reads `origin/hl/release`; a diff exit not 0 refuses with the exact line; a runner that rejects on a scan call gives exit 22. |
| 9 | test | Real git with a local bare remote: a branch that adds a file with a token (built at run time) exits 23 and the remote gets no branch; a branch that adds a placeholder pushes; with `origin/main` holding a token line, a branch that adds other lines pushes; with no `origin/main`, a branch whose first commit holds a token exits 23. No network. |
| 10 | test | `src/core/index.ts` exports `scanSecrets` and `addedLines` (the same functions) and the types. |
| 11 | test | The HL-215 tests pass, with only the changes listed in "Changed HL-215 tests". |
| 12 | run | After `npm run build`, `node dist/cli/main.js push` in a temp repo with a local bare remote: a branch that adds a token exits 23 with the refusal line; a clean branch prints `pushed hl/1-a to origin` and exits 0. |
| 13 | command | `scanSecrets(addedLines(<diff of the empty tree against HEAD>))` from `dist/` on this repo gives no finding, so the scan does not refuse this repo's own pushes. |
| 14 | command | `docs/architecture.md` names `src/core/never/secrets.ts` and says `push` refuses a branch whose diff adds what looks like a real token. |
| 15 | command | The checks pass: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `cd planning && npm ci && npm run check`. |
| 16 | command | The diff touches only `src/core/never/secrets.ts` (new), `src/core/index.ts`, `src/cli/commands/push.ts`, `docs/architecture.md`, `test/cli/push.test.ts`, new files under `test/`, `.hydraloop/specs/HL-216/` and `.hydraloop/memory/` (not `archive/`). |
| 17 | test | Review round 1: `test/core/never/secrets-review.test.ts` (an empty context line, `diffHeaderLines`) and `test/cli/push-review.test.ts` (real git: a name with `é` or a tab right before a token (round 2); `diff.suppressBlankEmpty` with `diff.interHunkContext` or `GIT_DIFF_OPTS=-u3`; a token in a file or folder name, refused without printing it; a replace ref) pass, and fail on the round 1 code. |
