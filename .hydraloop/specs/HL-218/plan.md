# Plan: HL-218

## Files

- `src/core/ids.ts`: add `BranchConfig`, `branchFor`, `specDir`, `prTitle`. Split the head reading of `parseTaskId` into a private `readHead(title, prefix)` that gives `{ id, end }` (the index in `title` after the head) or `null`; `parseTaskId` keeps its behaviour and its checks. Add private `slugWords`, `branchPrefix`, a fold `Map` for the table letters, and the new fixed messages.
- `test/core/ids.test.ts`: the tester adds describe blocks for items 1 to 9 at the end. No HL-217 line changes.
- `docs/architecture.md`: the `ids.ts` line and the "Planned" line.
- `.hydraloop/specs/HL-218/`: investigation, rules pack, spec, plan, tests, decisions, evidence.

## Steps

1. The tester writes `tests.md` and the new tests from the spec. They fail (no new exports).
2. `readHead`: the body of `parseTaskId` after its argument checks, working on `title` with an offset for the white space it skips; it returns the end index. `parseTaskId` calls it.
3. `branchFor`:
   - In one `try`: `typeof config === 'object' && config !== null`, then read `config.id` and `config.branch`. Any throw gives the config message.
   - Check `id` with `isPrefix`, `branch` with `/^[a-z]+$/`, `id` with `isTaskId`, then `id.slice(0, dash) === config.id`, then `typeof title === 'string'`.
   - `base = <prefix>/<digits>`; over 50 throws.
   - Drop the head: `readHead(title, config.id)`; when its `id` equals `id`, the text is `title.slice(end)`.
   - Words: `text.normalize('NFKD').replace(/\p{M}/gu, '')`, then a char loop: a table letter adds its ASCII text, an ASCII letter or digit adds itself folded with `| 0x20` for `A`-`Z`, any other ends a word. Stop reading once the words already pass the room, so a long title does no more work than it needs.
   - Join as many whole words as fit; else cut the first word; else no slug.
4. `specDir`: `isTaskId(id)` or throw; return `.hydraloop/specs/${id}`.
5. `prTitle`: in one `try`, the object check and the `title` read; then `typeof title === 'string'`. Find the prefix: skip white space, an optional `[`, then read capitals up to 6; 2 to 5 followed by `-` is the prefix. `readHead` with it; `null` throws. Return `taskTitle(head.id, title.slice(head.end))`.
6. Docs line and "Planned" line.
7. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, planning check. Commit and push after each step.
8. Run the proofs and save the evidence.

## Tests to add

`test/core/ids.test.ts`: items 1 to 9, appended after the HL-217 blocks.

## Risks

- NFKD on 1,000,000 characters is linear; item 8 checks the time.
- `\p{M}` needs the `u` flag. A regex with one class and `g` does not backtrack.
- The table letters must be read after NFKD, since NFKD can turn some characters into them; none does today, but the order keeps it safe.
- `readHead` must keep `parseTaskId` exactly as it is: the HL-217 tests guard it.
