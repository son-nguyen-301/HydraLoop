# HL-2011 tests

Two new files prove items 1 to 6 of `spec.md`. Items 7 and 8 are command proofs at Prove.

- `test/core/markers/index-quoted.test.ts`: items 1 to 4 and 6. 78 tests (it.each rows counted one by one).
- `test/core/markers/query-quoted.test.ts`: item 5. 48 tests.

They test through the public exports only: `parseMarkers` with `options.debug`, `latestMarker` and `lastApprovedStage`. Marker text is literal or from `writeMarker`. No GitHub, npm or model call. `M(x)` below is `<!-- hydraloop:claim run=x -->`; `Q` is the debug line `marker skipped: in a quote line`; `F` is `marker skipped: in a code fence`. Each test checks the markers and the full list of debug lines.

## Which test proves which item

### `index-quoted.test.ts`

| Item | describe > it | Input | Expected |
| --- | --- | --- | --- |
| 1 | item 1 > `%s` (11 rows: `>` at the start, with no space after it, after 1, 3 and 4 spaces, after a tab, after spaces and tabs, `>>`, `> >`, with text before the marker, on a later line) | `> M(a)`, `>M(a)`, ` > M(a)`, `\t> M(a)`, `>> M(a)`, ... | no markers; lines `[Q]` |
| 1 | item 1 > gives one skip line per marker on a quote line | `> M(a) M(b)` | no markers; `[Q, Q]` |
| 1 | item 1 > a > b <!-- ... --> still parses | `a > b M(a)` | `[a]`; no lines |
| 1 | item 1 > a > after other text on the line does not make a quote line | `x>M(a)` / `- > M(b)` | `[a, b]`; no lines |
| 1 | item 1 > a plain line after a quote line parses | `> M(a)` / `M(b)` | `[b]`; `[Q]` |
| 1 | item 1 > the line of <!-- counts | `> <!-- hydraloop:claim` / `run=a -->` | no markers; `[Q]` |
| 2 | item 2 > `%s` (11 rows: ``` ``` ```, `~~~`, ```` ```` ````, `~~~~~`, ``` ```text ```, ``` ``` html title ```, `~~~ yaml`, opener with 1, 2 and 3 spaces, closer with 3 spaces) | opener / `M(a)` / closer | no markers; `[F]` |
| 2 | item 2 > a marker with text before it on a fence line is skipped | ``` ``` ``` / `see M(a) here` / ``` ``` ``` | `[F]` |
| 2 | item 2 > a marker on the opener line (in its info string) is skipped | ``` ``` M(a) ``` / ``` ``` ```; `~~~M(a)` / `~~~` | `[F]` each |
| 2 | item 2 > a marker on a closer-like line is skipped, and that line does not close | ``` ``` ``` / `x` / ``` ``` M(a) ``` / `M(b)` | no markers; `[F, F]` |
| 2 | item 2 > gives one skip line per marker in a fence | three markers in one fence | `[F, F, F]` |
| 2 | item 2 > a marker that starts in a fence and ends after the closer is skipped | ``` ``` ``` / `<!-- hydraloop:claim` / ``` ``` ``` / `run=a -->` | `[F]` only (no fields line) |
| 2 | item 2 > a marker that starts on a plain line is not skipped, though its fields cross a fence line | `x <!-- hydraloop:claim run=a` / ``` ``` ``` / `-->` | `['marker skipped: claim fields do not parse']`, as before |
| 3 | item 3 > a marker after the closer parses | ``` ``` ``` / `M(a)` / ``` ``` ``` / `M(b)` | `[b]`; `[F]` |
| 3 | item 3 > a marker before the opener parses | `M(a)` then a fence holding `M(b)` | `[a]`; `[F]` |
| 3 | item 3 > a closer with spaces or tabs after it closes | closer ``` ``` \t ``` | `[b]`; `[F]` |
| 3 | item 3 > a longer run closes | ``` ``` ``` closed by 5 backticks | `[b]`; `[F]` |
| 3 | item 3 > a second fence opens after the first closes | ``` ``` ``` fence, `M(b)`, `~~~` fence, `M(d)` | `[b, d]`; `[F, F]` |
| 3 | item 3 > a tilde line does not close a backtick fence | ``` ``` ``` / `M(a)` / `~~~` / `M(b)` | none; `[F, F]` |
| 3 | item 3 > a backtick line does not close a tilde fence | the reverse | none; `[F, F]` |
| 3 | item 3 > a shorter run does not close; a run as long as the opener does | ```` ```` ```` / `M(a)` / ``` ``` ``` / `M(b)` / ```` ```` ```` / `M(c)`, and the same with `~` | `[c]`; `[F, F]` |
| 3 | item 3 > a closer with text after it does not close | ```` ```x ````; `~~~ end` | none; `[F, F]` |
| 3 | item 3 > a closer with four spaces before it does not close | `    ```` | none; `[F, F]` |
| 3 | item 3 > a fence with no closer hides every later marker, quote lines too | ``` ``` ``` then `M(a)`, blank, text, `M(b)`, `> M(c)`, `M(d)` | none; `[F, F, F, F]` |
| 3 | item 3 > a line with %s before the fence is not an opener (4 rows: four spaces, a tab, a space and a tab, four spaces then tildes) | line / `M(a)` | `[a]`; no lines |
| 3 | item 3 > two backticks or two tildes are not an opener | ``` `` ``` / `M(a)` / `~~` / `M(b)` | `[a, b]` |
| 3 | item 3 > a backtick opener with a backtick in its info string is not an opener | ```` ``` a`b ```` / `M(a)`; and 5 backticks / `M(a)` | `[a]`, no lines; then none, `[F]` |
| 3 | item 3 > a tilde opener with a backtick in its info string is an opener | ```` ~~~ a`b ```` / `M(a)` / `~~~` / `M(b)` | `[b]`; `[F]` |
| 3 | item 3 > \r\n line ends work like \n | fence, quote and plain lines joined by `\r\n` | `[b, d]`; `[F, Q]` |
| 3 | item 3 > lone \r line ends work like \n | the same joined by `\r` | `[b, d]`; `[F, Q]` |
| 3 | item 3 > a lone \r ends a quote line | `> quote\rM(a)` | `[a]` |
| 3 | item 3 > mixed line ends in one body | `\r\n`, `\r` and `\n` in one body | `[b, d]`; `[F, Q]` |
| 4 | item 4 > a quoted fence is skipped as a quote line, and a plain line after it parses | `> ```` / `> M(a)` / `> ```` / `M(b)` | `[b]`; `[Q]` |
| 4 | item 4 > a marker on a quoted opener line is a quote line skip | ```` > ``` M(a) ```` | `[Q]` |
| 4 | item 4 > a quote line never opens a fence | `> ```` / `M(b)`; `  > ~~~` / `M(b)` | `[b]`; no lines |
| 4 | item 4 > a quote line inside a fence is a fence line | fence holding `> M(a)` | `[F]` |
| 4 | item 4 > an old %s is skipped (5 rows: `hk-loop:` and `runner:` in a quote line and in a fence, `hk-loop:` in a quoted fence) | e.g. `> <!-- hk-loop:claim -->` | none; `[Q]` or `[F]` |
| 4 | item 4 > an old marker on a plain line after a fence still parses | fenced `hk-loop:claim`, then a plain one | `[{ kind: 'claim', run: 'legacy', legacy: true }]`; `[F]` |
| 4 | item 4 > a skipped marker with %s gives only the skip line (8 rows: unknown kind, unknown old kind, fields that do not parse, no valid run, an unknown key, a bad field; each in a quote line or a fence) | e.g. `> <!-- hydraloop:nope run=a -->` | none; only `[Q]` or `[F]` |
| 4 | item 4 > kept markers and debug lines stay in text order | 17 lines mixing kept, quoted, fenced, unknown kinds and an ignored key | runs `[a, d, h, j]`; lines `[key ignored: claim foo, Q, F, unknown kind nope, Q, F, unknown old kind hk-loop:landed, Q]` |
| 4 | item 4 > gives the same markers with no debug hook | quote, fence, plain | runs `[c]` |
| 6 | item 6 > a body of about 100 000 lines that mixes fences, quote lines and markers parses in under 2 s | a 10-line block (``` fence with a marker, `> M`, plain `M`, `a > b`, `~~~ yaml` fence with a marker, `> ````) 10 000 times | under 2000 ms; 10 000 markers, all run `c`; 30 000 debug lines |
| 6 | item 6 > an unclosed fence over 100 000 marker lines parses in under 2 s | ``` ``` ``` then 99 999 marker lines | under 2000 ms; none; 99 999 `F` |
| 6 | item 6 > about 100 000 lines with one marker at the end parses in under 2 s | `> quote` / ``` ``` ``` 50 000 times, then `M(a)` | under 2000 ms; `[a]`; no lines |

### `query-quoted.test.ts`

`FAKE` is the stranger's marker, `writeMarker('tests-approved', { run: '20261212-0900-bad0', at: '2026-12-12T09:00:00Z' })`. Trusted: `hydraloop[bot]` and `son`. Seven ways to quote it (`QUOTED`): a quote line, a quote line after a reply, a ``` fence, a `~~~ html` fence, an unclosed fence, a quoted fence, and a quoted fence with `\r\n` line ends.

| Item | describe > it | Input | Expected |
| --- | --- | --- | --- |
| 5 | item 5: a quoted marker does not count > the issue example gives none | the exact body from issue #428, by `son` | `lastApprovedStage` `none`; `latestMarker` `null` |
| 5 | ... > in %s, by the owner: lastApprovedStage gives none (7 rows) | one owner comment | `none` |
| 5 | ... > in %s, by the owner: latestMarker gives null (7 rows) | one owner comment | `null` |
| 5 | ... > in %s, echoed by the bot: none and null (7 rows) | one bot comment | `none`, `null` |
| 5 | ... > in %s, after the stranger's own comment: none and null (7 rows) | stranger's plain `FAKE`, then the owner's quote | `none`, `null` |
| 5 | ... > in %s, newer than a real approval: the real approval stays (7 rows) | bot `spec-approved` at T0, owner quote at T2 | `spec-approved`; `tests-approved` `null` |
| 5 | item 5: a trusted comment with a quoted marker and its own marker gives its own > in %s, then an own spec-approved on a plain line (6 rows, not the unclosed fence) | quote, then `Approved.` and its own `spec-approved` | `spec-approved`, own run; `tests-approved` `null` |
| 5 | ... > in %s, after an own tests-approved: the own one wins though the quote is later in the text (6 rows) | own `tests-approved` first, quote after | `tests-approved`, own run and at |

The unclosed fence is left out of the last two rows on purpose: a fence with no closer hides the own marker too (spec rule 3, plan "Risks").

## Result against the current code

Run on the branch before the build (`src/core/markers/index.ts` does not skip yet):

~~~
npx vitest run test/core/markers/index-quoted.test.ts test/core/markers/query-quoted.test.ts
 Test Files  2 failed (2)
      Tests  115 failed | 11 passed (126)
~~~

`index-quoted.test.ts`: 67 failed, 11 passed. `query-quoted.test.ts`: 48 failed, 0 passed.

Excerpts:

~~~
FAIL  item 1: a marker on a quote line is skipped > > at the start
AssertionError: expected { markers: [ { …(2) } ], lines: [] } to deeply equal { markers: [], …(1) }

FAIL  item 6: speed > a body of about 100 000 lines that mixes fences, quote lines and markers parses in under 2 s
AssertionError: expected [ …(40000) ] to have a length of 10000 but got 40000

FAIL  item 5: a quoted marker does not count > the issue example gives none
AssertionError: expected 'tests-approved' to be 'none' // Object.is equality
~~~

The 11 that pass now check that something still parses, which the current code already does:

- item 1: `a > b <!-- ... --> still parses` and `a > after other text on the line does not make a quote line`. No skip exists, so every marker parses.
- item 2: `a marker that starts on a plain line is not skipped, though its fields cross a fence line`. Today it gives the same fields line.
- item 3: the four `a line with %s before the fence is not an opener` rows, `two backticks or two tildes are not an opener` and `a lone \r ends a quote line`. They expect a plain parse.
- item 4: `a quote line never opens a fence`. A plain parse after a quoted opener.
- item 6: `about 100 000 lines with one marker at the end parses in under 2 s`. No marker sits in a fence or quote, so the result is the same today.

The other two speed tests fail on their counts, not on time.

Check of the tests themselves: a throwaway copy of the repo in a scratch folder, with a small version of the rule in `parseMarkers` written from `spec.md`, passed all 126 new tests and all 2020 tests in `test/core/markers/`. The speed tests took 67 ms, 50 ms and 21 ms there. The copy is not in this branch.

## Spec notes for the builder

- Item 2 asks for "a marker on the closer line". A closer holds only spaces or tabs after its run (rule 3), so a line with a marker is never a closer. The test reads it as a closer-like line (```` ``` <!-- ... --> ````): it is a fence line, the marker is skipped, and the fence stays open.
- Rule 3 says "3 or more backticks. The rest of the line is the info string." The tests take the run as the whole run, so 5 backticks open a fence with an empty info string. A builder that reads 3 backticks and an info string of ``` `` ``` would call it no opener; the test `a backtick opener with a backtick in its info string is not an opener` checks the whole-run reading.
- Rule 4 counts `>` after any number of spaces or tabs, 4 or more too. So `    > M` (an indented code block in Markdown) is a quote line skip, not a parse. The test follows the spec.

## Approved test files

Approved in round 1 by a fresh test spec reviewer.

- `test/core/markers/index-quoted.test.ts`: `663c2a27ed519c85c3a3b943ad139e6edd22df93`
- `test/core/markers/query-quoted.test.ts`: `ec6cd6fe205119142738ef7eb8e3ef2ae1724108`
