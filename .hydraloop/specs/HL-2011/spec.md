# HL-2011 spec: skip markers in quoted lines and code fences

## Goal

`parseMarkers` does not read a marker that sits in a blockquote line or in a fenced code block. So a trusted comment that quotes a stranger's marker no longer counts it in `latestMarker` or `lastApprovedStage`.

## The rule

All of this is in `src/core/markers/index.ts`. Nothing else in `src/` changes.

1. **Lines.** The body splits into lines at `\r\n`, `\n` or a lone `\r`. A line's text is without its line end.
2. **Which line a marker is on.** The line that holds the `<` of the marker's `<!--`. Where its fields part or `-->` sits does not count.
3. **Fences.** Lines are read top to bottom with one state: in a fence or not.
   - **Opener.** Not in a fence, and the line is not a quote line (item 4): 0 to 3 spaces, then a run of 3 or more backticks or 3 or more tildes. The run is every such character in a row; the rest of the line after it is the info string. A backtick opener whose info string holds a backtick is not an opener. A line with 4 or more spaces, or a tab, before the fence characters is not an opener.
   - **Closer.** In a fence: 0 to 3 spaces, then the opener's character repeated at least as many times as in the opener, then only spaces or tabs to the line end. A tilde line does not close a backtick fence, nor the reverse. A shorter run does not close.
   - The opener line, every line after it, and the closer line are **fence lines**. A fence with no closer runs to the end of the body.
4. **Quote lines.** A line that is not a fence line and starts with any number of spaces or tabs, then `>`. This is on the strict side: `    > text` is indented code in Markdown, and it is still a quote line here. A quote line never opens a fence. So in a quoted fence (`> ```...`) every line is a quote line.
5. **Skip.** A marker on a fence line is skipped with the debug line `marker skipped: in a code fence`. A marker on a quote line is skipped with `marker skipped: in a quote line`. This check comes first: a skipped marker gives no other debug line (not `unknown kind`, not a field line). Each skipped marker gives exactly one line.
6. **Not skipped.** A marker on any other line parses as before (D-019, D-038). A `>` that is not the first non-space, non-tab character (`a > b <!-- ... -->`) does not make a quote line. Old prefixes (`hk-loop:`, `runner:`) follow the same rule.
7. **Order.** Kept markers stay in text order. Debug lines stay in text order.
8. **Cost.** The time is linear in the body length: the lines are read once, and each marker's line is found by walking forward, never by a search from the start.
9. `parseMarkers` still never throws, and text that is not a string still gives `[]`.

Out of scope: indented code blocks, inline code spans, HTML blocks, a lazy blockquote line (a line with no `>` that Markdown still shows inside the quote), and quotes or fences inside a list item. A marker there still parses. Trust (D-039) stays the guard for those. Also out: the issue's second fix (never echo raw untrusted text in a bot comment). No core code writes comments yet.

## Acceptance items

| # | Proof | Check |
| --- | --- | --- |
| 1 | test | `test/core/markers/index-quoted.test.ts`: a marker on a quote line is skipped with `marker skipped: in a quote line`: `>` at the start, after spaces, after a tab, and `>>`. `a > b <!-- ... -->` still parses. |
| 2 | test | Same file: a marker in a fence is skipped with `marker skipped: in a code fence`: ``` and ~~~ fences, a fence of 4 or more characters, a fence with an info string, a marker on the opener line, a marker on a closer-like line (a run with a marker after it is not a closer, so it is skipped and the fence stays open), an opener with 1 to 3 spaces before it. |
| 3 | test | Same file, fence edges: a marker after the closer parses; a tilde line does not close a backtick fence and the reverse; a shorter run does not close; a closer with text after it does not close; a fence with no closer hides every later marker; a line with 4 spaces or a tab before ``` is not an opener; a backtick opener with a backtick in its info string is not an opener; `\r\n` and lone `\r` line ends work like `\n`. |
| 4 | test | Same file: a quoted fence (`> ```` / `> <!-- marker -->` / `> ````) is skipped with `marker skipped: in a quote line`, and a marker on a plain line after it parses. An old `hk-loop:` marker in a quote or fence is skipped too. A skipped marker of an unknown kind gives only the skip line. Kept markers and debug lines stay in text order. |
| 5 | test | `test/core/markers/query-quoted.test.ts`: `lastApprovedStage` on a trusted comment that quotes a stranger's `tests-approved` marker (in a quote line, in a fence, in a quoted fence) gives `none`, and `latestMarker` for that kind gives `null`. A trusted comment with a quoted marker and its own marker on a plain line gives its own. |
| 6 | test | `index-quoted.test.ts`: a body of 100 000 lines that mixes fence lines, quote lines and markers parses in under 2 seconds. |
| 7 | command | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `cd planning && npm run check` pass. |
| 8 | command | `git diff --name-only origin/main...HEAD` lists only `src/core/markers/index.ts`, files under `test/core/markers/`, files under `.hydraloop/specs/HL-2011/`, files under `.hydraloop/memory/` (none under `archive/`), and `.hydraloop/DECISIONS.md`. |
