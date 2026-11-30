# Draft decisions: HL-212

No number until Land.

| Decision | Why |
| --- | --- |
| `latestMarker(comments, kind, { trustedAuthors })` and `lastApprovedStage(comments, { trustedAuthors })` in `src/core/markers/query.ts` read a comment list of `{ author, created_at, body }`. Only a comment whose `author` is in `trustedAuthors` (non-blank strings, compared without ASCII case, only A-Z, not trimmed) counts; no trusted author, or a list that throws when read, trusts nobody. The newest comment by `created_at` wins, compared in milliseconds (`Date.parse`), never as text; a tie goes to the later one in the list, and in one comment the last marker in text order wins. The marker's own `at` never orders. A chosen marker with no `at` gets the comment's `created_at`, and the result says so with `atFromComment: true`. `lastApprovedStage` gives the newest of `investigated` and the four `*-approved` kinds, or `none`. Old markers (D-038) count. Neither throws: bad input gives `null` or `none`, a bad comment is skipped. Adds to D-018 and D-019. | A stranger's comment cannot fake a claim or a stage. The comment time is the server's and is always there; a run's `at` can be missing (old markers) or wrong. LOOP.md section 9 resumes from the newest approval marker, not the furthest. A GitHub App bot login ends in `[bot]`, so no login regex. |
