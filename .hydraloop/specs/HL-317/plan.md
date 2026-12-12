# Plan: HL-317 Scene builder for tests

## Files

- `test/support/scene.ts` (new): the builder.
- `test/support/scene.test.ts` (new, by the tester): the acceptance tests.
- `.hydraloop/specs/HL-317/decisions.md` (new): one draft decision.
- `.hydraloop/specs/HL-317/tests.md`, `evidence/` (new).

## Steps

1. The tester writes `tests.md` and `test/support/scene.test.ts` from `spec.md`. They fail first: `scene.ts` does not exist.
2. Write `test/support/scene.ts`:
   - `scene(options?)` makes `new FakeGitHub(options)` and a `Scene`.
   - `Scene` keeps the fake, a `Map<string, number>` of names, and a `built` flag. Each call checks the flag, works out its name and checks it is free before it seeds, seeds, stores the name, and gives `this`.
   - The default issue name: match `^\[?([A-Z]{2,5})-` on the trimmed title for the prefix, then `parseTaskId(title, prefix)`; else the title.
   - `claim` and `parked` call `writeMarker` from `src/core/markers/index.ts`. The default `at` is `new Date(gh.now()).toISOString()` without milliseconds.
   - `build()` sets the flag and gives `{ gh, numbers }`, with `numbers` built by `Object.assign(Object.create(null), ...)` and frozen.
3. Write the draft decision.
4. Run `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check`.

## Tests to add

`test/support/scene.test.ts`, one `describe` per acceptance item 1 to 5.

## Risks

- A seed call that throws after the name check leaves no name in the map, but may leave a seeded item (for example a `blockedBy` number the fake does not know). Names are resolved before any seed, so an unknown name seeds nothing. A number is passed to the fake as it is: an unknown blocker number, or the issue's own number, makes `seedBlockedBy` throw after the issue is seeded, and that issue gets no name. The spec lets fake errors pass through, so this is allowed. (Review round 1.)
- Comment order: every comment at the same clock time sorts by the order made, as `listComments` does.
