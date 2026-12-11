# Tests: HL-208

The acceptance tests for items 1 to 12 of `spec.md`. Item 13 is a command proof.

- `test/core/config/repos.test.ts`: items 1 to 7 and 12. 73 tests.
- `test/core/config/repos-write.test.ts`: items 8 to 11. 47 tests.
- `test/core/config/repos-write-error.test.ts`: added by the builder, not by the tester (see "Builder additions"). 5 tests.

125 tests in all: 120 from the tester, 5 from the builder. Each test makes its own temp folder (`mkdtemp`, prefix `hl-208-`) with a stand-in user home `<root>/user` and the HydraLoop home `<root>/user/.hydraloop`, and removes it after the test. Every call passes `home` or `HYDRALOOP_HOME` in `env`, and `userHome`. No test reads `process.env`, `os.homedir()` or the real `~/.hydraloop`. Calls that add pass `now` (2026-12-11T10:00:00Z unless the test says).

`<file>` below is `~/.hydraloop/repos.yaml`. Each refusal is checked as a `ConfigError` and a `HydraError` with code `CONFIG_INVALID`, exit code 20, `message` equal to the lines joined with `; `, and no line break in a line. "Unchanged" means the file bytes are equal before and after. A write may redraw indentation and the space before an inline comment, so the comment checks look for each comment line and its place next to the entries, not for the whole file byte for byte.

## Item to test

| # | Test (describe > it) | Input | Expected |
| --- | --- | --- | --- |
| 1 | item 1 > add two repos, remove one, and both comments stay | A header comment right above the first entry (`son-nguyen-301/HydraLoop`), a comment above the second (`sandbox`). Add `son/one` and `son/two`, remove `son-nguyen-301/HydraLoop`. | Both comments in the file, header first, both above `sandbox`. `listRepos` gives `sandbox`, `son/one`, `son/two` with `added` 2026-12-11 for the new two. No warnings. |
| 1 | item 1 > add two repos, remove a new one, and the header and the entry comment stay in place | Header and a blank line, `son/first`, a comment above `son/main`. Add two, remove `son/one`. | Header at byte 0, entry comment between `son/first` and `son/main`. List `son/first`, `son/main`, `son/two`. |
| 2 | item 2 > gives each entry with exactly the four keys, in file order, and the path | A block entry, a block entry with keys out of order and quoted values, a flow-map entry. | `toStrictEqual` on `{ repos, warnings: [], path: <home>/repos.yaml }`; each entry's keys are `repo, path, trigger, added`; the path is absolute. |
| 2 | item 2 > a flow list reads the same as a block list | A flow list of two flow maps. | The two entries. |
| 2 | item 2 > reading does not change the file | Comments and an entry. | Unchanged. |
| 2 | item 2 > no file in the home folder / no home folder / no HYDRALOOP_HOME folder and no `<userHome>/.hydraloop` | No file; no folder. | `{ repos: [], warnings: [], path }`; no file or folder made. |
| 2 | item 2 > (8 tests) an empty file, blank lines, only comments, `[]`, `[]` with comments, `~`, `null`, `~` with a comment | Each text. | `{ repos: [], warnings: [], path }`; unchanged. |
| 2 | item 2 > REPOS_FILE is repos.yaml | | `'repos.yaml'`. |
| 3 | item 3 > options.home wins over HYDRALOOP_HOME | Files in both folders. | The option folder's entries and path; `reposFilePath` the same. |
| 3 | item 3 > options.home is trimmed | `home` with spaces and a tab around it. | The trimmed folder. |
| 3 | item 3 > a relative options.home gives an absolute path | `home` relative to the current folder. | The absolute path. |
| 3 | item 3 > a blank options.home falls back to HYDRALOOP_HOME | `home` of `''`, spaces, `\t\n`. | The env folder. |
| 3 | item 3 > a blank options.home with no HYDRALOOP_HOME falls back to `<userHome>/.hydraloop` | `home: '  '`, empty env. | `<userHome>/.hydraloop/repos.yaml`. |
| 3 | item 3 > HYDRALOOP_HOME is used when set, and trimmed | The env value, with and without spaces around. | The env folder, not the user one. |
| 3 | item 3 > a blank or missing HYDRALOOP_HOME falls back | `{}`, `undefined`, `''`, spaces, another key. | `<userHome>/.hydraloop`. |
| 3 | item 3 > addRepo and removeRepo use the same home rule | Only `HYDRALOOP_HOME` set. | The add writes there; `<userHome>/.hydraloop` is never made. |
| 3 | item 3 > reposFilePath reads nothing and makes nothing | A home whose `repos.yaml` is a folder; a home that is missing. | The path, no throw; nothing made. |
| 4 | item 4 > a YAML syntax error names its line and column | A duplicate key on line 2. | One line `<file>: line 2, column 3: <words>`, no code frame. |
| 4 | item 4 > a bad indent names its line and column, and gives no schema lines | A bad indent. | First line at line 1, column 9; every line a syntax line. |
| 4 | item 4 > more than one document gives the plain line | Two documents, `---` on line 5. | `<file>: line 5, column 1: the file holds more than one document; keep one`. |
| 4 | item 4 > a root that is a map is not a list | `repo: a/b` at the root. | `<file>: must be a list of repos, not a map of keys`. |
| 4 | item 4 > a root that is text, a number or true is not a list | `hello`, `5`, `true`. | `... not text`, `... not a number`, `... not true or false`. |
| 4 | item 4 > a null item | `-`; a good entry then `- ~`. | `<file>: [0] is empty; give it keys`; `[1]` for the second. |
| 4 | item 4 > an item that is text | `- son/app`. | `<file>: [0] must be a map of keys, not text`. |
| 4 | item 4 > a missing key | No `added`; a second item with no `repo`. | `<file>: [0].added is required`; `<file>: [1].repo is required`. |
| 4 | item 4 > a value toJS cannot build (too many aliases) gives one line | An item holding six levels of ten aliases each. The test checks yaml parses it with no error and `toJS` throws. | `<file>: <first line of yaml's message>`. |
| 4 | item 4 > a bad value for each key | `repo: son`, `path: code/app`, `trigger: cron`, `added: yesterday`. | `[0].repo must be owner/name`, `[0].path must be an absolute path`, `[0].trigger must be one of: claude-routine, github-actions, local`, `[0].added must be a date such as 2026-12-11`. |
| 4 | item 4 > a bad value in a later item names its index, one line per problem, in file order | Item 1 with a bad path and trigger, item 2 with a bad repo and no `added`. | Four lines in that order. |
| 4 | item 4 > the file is shown in full when it is outside userHome | Home outside the user home. | The full path as the label. |
| 4 | item 4 > the file is shown with ~ for a home folder elsewhere inside userHome | Home `<user>/config/hl`. | `~/config/hl/repos.yaml: ...`. |
| 4 | item 4 > the same-repo check runs only when every item passes | `a/b`, `A/B`, and a third item with a bad trigger. | Only the trigger line. |
| 5 | item 5 > repo / path / added: an empty value, only spaces, spaces at the ends and two lines each give one line | `''`, `'   '`, space before, after, both, a line break after, a line break before. | Exactly one line each: `<file>: [0].<key> <message>`. |
| 5 | item 5 > repo / path / added / trigger: a null value gives the empty line | `<key>:` with no value (`~` for trigger). | `<file>: [0].<key> is empty; give it text`. |
| 5 | item 5 > repo: a part made only of dots is rejected | `../app`, `./app`, `.../app`, `son/..`, `son/.`, `../..`. | `[0].repo must be owner/name`. |
| 5 | item 5 > repo: other shapes that are not owner/name are rejected | `son`, `son/app/x`, `son app/x`, `/app`, `son/`, `son/app!`. | The same line. |
| 5 | item 5 > repo: dots, dashes and underscores inside a part pass | `son/.github`, `son.n/my_app-2`, `a-b/c.d`, `_x/y.`. | Read as written. |
| 5 | item 5 > path: relative or starting with ~ is rejected | `code/app`, `./app`, `../app`, `app`, `"~"`, `~/code/app`, `~son/app`. | `[0].path must be an absolute path`. |
| 5 | item 5 > path: an absolute path with spaces inside passes as written | `/home/son/my code/app`. | Read as written. |
| 5 | item 5 > added: a date that is not real is rejected | `2026-02-30`, `2026-13-01`, `2026-02-29`, `2026-00-10`, `2026-12-00`, `2026-12-32`, `2026-04-31`. | `[0].added must be a date such as 2026-12-11`. |
| 5 | item 5 > added: a value that is not YYYY-MM-DD is rejected | `2026-1-5`, `2026-12-1`, `26-12-11`, `2026/12/11`, a timestamp, `20261211` as text, `today`. | The same line. |
| 5 | item 5 > added: a leap day passes | `2024-02-29`. | Read as written. |
| 5 | item 5 > added: a number gives the wrong-type line | `added: 20261211`. | `[0].added must be text, not a number`. |
| 5 | item 5 > repo: a number gives the wrong-type line | `repo: 5`. | `[0].repo must be text, not a number`. |
| 5 | item 5 > an unquoted date is read as text, also under a %YAML 1.1 line | `added: 2026-12-11` with no head, and under `%YAML 1.1` and `---`. | The text `2026-12-11`. |
| 5 | item 5 > each trigger passes | The three triggers. | Read as written. |
| 6 | item 6 > each unknown key gives one warning, in file order, and is not in the result | `note` in item 0, `extra` and `owner` in item 2. | Three warnings `<file>: unknown key [i].<key>; it is kept but not used` in that order; entries with only the four keys. |
| 6 | item 6 > an odd unknown key is in brackets | `"x y": 1`. | `unknown key [0]["x y"]` (D-013 brackets). |
| 6 | item 6 > an unknown key is kept in the file after an add / after a remove | The same file; add `g/h`, or remove `c/d`. | The three keys still in the text; the warnings again, with new indexes after the remove. |
| 6 | item 6 > a YAML warning comes before the unknown keys | `repo: !foo a/b` and `note: x`. | Two warnings: the tag warning at line 1, column 9, then the unknown key. |
| 7 | item 7 > a repo listed twice with only case different throws | `son/app`, `Son/App`. | `<file>: [1].repo is the same repo as [0].repo`. |
| 7 | item 7 > a repo listed twice as written throws | `x/y`, `son/app`, `son/app`. | `[2].repo is the same repo as [1].repo`. |
| 7 | item 7 > one line per later copy, each naming the first | `son/app`, `x/y`, `SON/app`, `son/APP`. | `[2] ... as [0]`, `[3] ... as [0]`. |
| 7 | item 7 > the Kelvin sign is not k | `kate/app`, then the same with U+212A for `k`. | `[1].repo must be owner/name`, no same-repo line. |
| 7 | item 7 > a dotted capital I is not i | `ivy/app`, then U+0130 for `i`. | The same. |
| 7 | item 7 > names that differ in more than case are different repos | `son/app`, `son/app2`, `son2/app`. | All three read. |
| 8 | item 8 > makes the home folder and the file, and returns the entry | No home folder. | Returns exactly the four keys with `added` 2026-12-11; the file parses to that one entry. |
| 8 | item 8 > makes a nested home folder | Home `<root>/a/b/c`. | The file is made. |
| 8 | item 8 > writes a block entry with the keys in the order repo, path, trigger, added | The entry object with keys in the other order. | `- repo: son/app` line, no `{`, keys in that order in the text and when parsed. |
| 8 | item 8 > appends after the entries already there, in order | Two entries, add two. | Four, in order. |
| 8 | item 8 > added left out is the UTC date of now | `now` at 10:00Z, at 23:30-05:00, at 00:30+02:00, on a leap day. | `2026-12-11`, `2026-12-12`, `2026-12-10`, `2024-02-29`. |
| 8 | item 8 > added given is kept as given, and an added of undefined is today | `added: '2025-01-31'`; `added: undefined`. | `2025-01-31`; today. |
| 8 | item 8 > writes only the four keys | The entry with `note` and `id` too. | Return value and file hold only the four. |
| 8 | item 8 > adds to an empty file / to a file of only comments / to `[]` / to `[]` under a comment | Each text. | One block entry; comments kept above it; no `[` left. |
| 8 | item 8 > adds to a ~ or null root | `~`, `null`. | One block entry. |
| 8 | item 8 > adds to a ~ root with comments and keeps them at the top | `# Repos.` then `~ # none yet`. | Both comments, in that order, above the entry. |
| 8 | item 8 > keeps a flow list with items flow | A flow list with one item. | Still starts with `[`, no `- ` line, both repos in order. |
| 8 | item 8 > earlier entries keep their comments, key order, quoting and blank lines | A header, a blank line, a comment, an entry with keys out of order, single and double quotes and an inline comment, a blank line, a commented entry with a comment between its keys. | Every piece in order; `trigger: claude-routine # set by hand` on one line; with leading spaces and the space before `#` set aside, the old text is the start of the new text; key order kept. |
| 8 | item 8 > a long path is not wrapped | A path over 200 characters with spaces in it, in an old entry and in the new one, and a long comment. | Each path on one `path:` line; the comment on one line. |
| 9 | item 9 > a repo already listed throws, and the file is unchanged | `son/app` at `[1]`. | `<file>: son/app is already listed at [1] as son/app; remove it first`; unchanged. |
| 9 | item 9 > a repo listed with other case throws, naming both spellings | `Son/App` listed, add `son/APP`. | `<file>: son/APP is already listed at [0] as Son/App; remove it first`; unchanged. |
| 9 | item 9 > a bad new entry throws one line per bad key and writes nothing | 11 bad entries: repo `son`, `../app`, Kelvin; path relative, `~/`, spaces at the ends, empty; added `2026-02-30`, `2026-1-5`, empty; trigger `cron`. No home folder. | `<file> (new entry): <key> <phrase>`; the home folder is not made. |
| 9 | item 9 > a new entry with several bad keys gives a line each, in key order | All four bad. | Four lines: repo, path, trigger, added. |
| 9 | item 9 > a new entry with a missing key says it is required | No `repo`. | `<file> (new entry): repo is required`. |
| 9 | item 9 > a bad new entry leaves a file already there unchanged | A good file, a relative path. | The path line; unchanged. |
| 9 | item 9 > a bad file throws its own lines and is unchanged | A bad trigger; the same repo twice; a map root. | The file's own lines; unchanged. |
| 9 | item 9 > a YAML syntax error throws and the file is unchanged | A duplicate key. | One `<file>: line 2, column 3: ` line; unchanged. |
| 10 | item 10 > removes the entry and returns true | Three entries, remove the middle. | `true`; the other two. |
| 10 | item 10 > matches any case of A-Z | `Son/App` listed, remove `sON/aPP`. | `true`. |
| 10 | item 10 > keeps the comment block above the entry and the comment lines after it, on the next entry | Two comment lines above `a/two`, an indented end note in it, a comment above `a/three`. | All in order before `a/three`: the two lines, the end note, then `a/three`'s own comment. |
| 10 | item 10 > removing the first entry keeps the header right above it | Header right above the first entry. | Header above `a/two`. |
| 10 | item 10 > an indented end comment, then a column-0 comment about the next entry: both stay | Spec case. | Both lines, in order, above `a/two`. |
| 10 | item 10 > an indented end comment, then a column-0 end-of-file comment: both stay, at the end | Spec case, the last entry removed. | Both lines after `a/one`, in order. |
| 10 | item 10 > the last of several: its comments go to the end, before the end comment | A comment above the last entry and an end comment after a blank line. | `a/one`, the entry comment, the end comment. |
| 10 | item 10 > removing an entry that is not last keeps the end comment at the end | An end comment. | After `a/two`. |
| 10 | item 10 > comments inside the removed entry go with it | Inline comments on `repo` and `path`, a comment between keys. | None of them left. |
| 10 | item 10 > every comment line stays once, not twice | A header, an end note, a next-entry comment and an end comment. | Each once, in order. |
| 10 | item 10 > a repo not listed returns false and leaves the file unchanged | | `false`; unchanged. |
| 10 | item 10 > an empty file or an empty list returns false and is unchanged | `''`, only a comment, `[]`, `~`. | `false`; unchanged. |
| 10 | item 10 > no file returns false and makes nothing | No home folder; then a home folder with no file. | `false`; nothing made. |
| 10 | item 10 > removing the only entry leaves the header above an empty list | Header right above the only entry. | Header, then `[]`; parses to `[]`; `listRepos` gives no repos, no warnings. |
| 10 | item 10 > removing the only entry keeps a header with a blank line and the entry comments, above [] | Header, blank line, an entry comment, an indented end note. | All three, then `[]`. |
| 10 | item 10 > a removed repo can be added again | Remove with other case, add back. | Added at the end. |
| 10 | item 10 > a bad repo throws the remove line, with or without a file | `son`, `''`, spaces, spaces at the ends, `../app`, two lines, Kelvin. | `<file> (remove): repo must be owner/name`; no folder made; a file there is unchanged. |
| 10 | item 10 > the Kelvin sign does not remove a k repo | `kate/app` listed. | Throws; `kate/app` stays. |
| 10 | item 10 > a bad file throws its own lines and is unchanged | The same repo twice. | The same-repo line; unchanged. |
| 11 | item 11 > an add and a remove keep the file mode (skipped on win32) | Mode 0600, then 0640. | The mode stays after each write. |
| 11 | item 11 > a symlinked repos.yaml stays a symlink, and the target changes | `<home>/repos.yaml` links to a file elsewhere. | After an add and a remove, still a symlink; the target holds the change and its comment. |
| 11 | item 11 > a folder named repos.yaml: each call throws cannot read it (EISDIR) | | `<file>: cannot read it (EISDIR)` from `listRepos`, `addRepo` and `removeRepo`; the folder stays. |
| 11 | item 11 > a home folder that is a file: cannot read it (ENOTDIR), not an empty list | | `<file>: cannot read it (ENOTDIR)` from `listRepos` and `removeRepo`; the file stays. |
| 12 | item 12 > exports the repos API from the core | | `REPOS_FILE`, `reposFilePath`, `listRepos`, `addRepo`, `removeRepo` from `src/core/index.ts` are the module's own. |
| 12 | item 12 > does not export the value kinds or the YAML helpers | | No `repoName`, `absolutePath`, `isoDate`, `yamlLine`, `shownPath` on the core. |
| 12 | item 12 > exports the types | | `RepoEntry`, `NewRepoEntry`, `ReposOptions`, `RepoList` from the core typecheck and match the module's. |
| 12 | (no new test) every earlier test passes as is | | `npm test` (item 13). |
| 13 | command | | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`. |

## Fails first

Run on branch `hl/208-repos-yaml` at `e804ae9`, before `src/core/config/repos.ts` exists:

~~~
$ npx vitest run test/core/config/repos*.test.ts

 FAIL  test/core/config/repos-write.test.ts [ test/core/config/repos-write.test.ts ]
Error: Cannot find module '../../../src/core/config/repos.js' imported from .../test/core/config/repos-write.test.ts

 FAIL  test/core/config/repos.test.ts [ test/core/config/repos.test.ts ]
Error: Cannot find module '../../../src/core/config/repos.js' imported from .../test/core/config/repos.test.ts

 Test Files  2 failed (2)
      Tests  no tests
~~~

`npx eslint test/core/config/repos*.test.ts` gives 238 errors now, all from the missing module: its types do not resolve, so the type-checked rules see `any` (`no-unsafe-*`, and one `no-unnecessary-type-assertion` on a cast to `NewRepoEntry`). Prettier passes.

To check the tests themselves, the tester wrote a throwaway build of `design.md` in a scratch folder, outside the repo (nothing under `src/` was written). In a scratch copy of the repo with that build in place: `tsc -p tsconfig.test.json` and `eslint` on both files were clean, and all 120 tests passed. Each of these wrong builds failed at least one test: a plain splice on remove, the default line width, no A-Z fold, no `[]` to block change, dropping the comments of a `~` root, a temp file and rename, carried comments put after the next entry's own, no same-repo check, and a read error taken as no file.

## Notes for the builder

1. **The UTC date test needs a zone that is not UTC to bite.** This session runs in UTC, where a build that takes the local date still passes. The test uses times with offsets, so it does catch it elsewhere: with `TZ=America/New_York` a local-date build failed `added left out is the UTC date of now`. Run `TZ=America/New_York npx vitest run test/core/config/repos-write.test.ts` once.
2. **Lines the tests pin that the design implies but does not spell out.** Each follows from D-013, `issueLines` or the design's step order. Say so if any is wrong, and the tests go back to the tester:
   - an odd unknown key is shown in brackets: `unknown key [0]["x y"]`;
   - a null `repo`, `path` or `trigger` gives `[0].<key> is empty; give it text` (the design names it for `added`);
   - a root that is a number or `true`: `not a number`, `not true or false` (`kindOf`);
   - each later copy of a repo names the first copy: `[3].repo is the same repo as [0].repo`;
   - a bad new entry gives its lines in key order (repo, path, trigger, added), and a missing key gives `(new entry): repo is required`;
   - `removeRepo` checks `repo` before it reads, so a bad repo throws even with no file;
   - `addRepo` and `removeRepo` give the same `cannot read it (EISDIR)` line as `listRepos`, and a home folder that is a file gives `cannot read it (ENOTDIR)`.
3. **No test for `cannot write it (<code>)`.** Spec item 11 does not list it, and this session runs as root, so a read-only folder does not stop a write. The builder added one later; see "Builder additions".
4. **The symlink test runs on win32 too**, as asked; only the mode test is skipped there. Windows needs a symlink right to make one. CI is Linux only.
5. **Item 8, "keeps quoting and blank lines".** The test sets aside leading spaces and the spaces before `#`, then checks the old text is the start of the new text. Any other change to an untouched entry fails it.

## Builder additions

`test/core/config/repos-write-error.test.ts` is new. It does not change an approved file. It covers points the reviews found after the test spec was approved:

- the test spec reviewer (round 1): a dangling symlink reads as no file, then `addRepo` throws `<file>: cannot write it (ENOENT)`;
- the code reviewer (round 1): a text the yaml library cannot build (an alias whose anchor was in the removed entry) throws a `ConfigError` with one line and leaves the file unchanged; a CRLF file stays CRLF on an add and a remove, and an LF file stays LF; an add after an end comment that yaml folds into the last entry keeps every comment line, in order.

## Approved test files

Approved by a fresh test spec reviewer in run 20261211-0536-a6f2 (round 1). Do not change these files without the code reviewer's OK.

| File | git hash-object |
| --- | --- |
| `test/core/config/repos.test.ts` | `5f6467a83b1ff38faa446496d499054bfb66d033` |
| `test/core/config/repos-write.test.ts` | `072904d9c85dbbf5c61ed2719fb734496e87a7a6` |
