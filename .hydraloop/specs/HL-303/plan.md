# Plan: HL-303 Add pagination

Depth: small. Self-checked (LOOP.md section 8).

## Files

- Change `src/core/github/request.ts`: add everything in `spec.md` "In scope". No change to `request` or to anything it exports today.
- New `test/core/github/paginate.test.ts` and `.hydraloop/specs/HL-303/tests.md` (the tester writes them).
- Change `docs/architecture.md` "Core": the `request.ts` line also names `paginate`.
- `.hydraloop/specs/HL-303/decisions.md`: one draft row.
- `src/core/index.ts` does not change: it already has `export * from './github/request.js'`.

## Steps

1. The tester writes `tests.md` and `test/core/github/paginate.test.ts`, and records that they fail.
2. In `request.ts`, pull the path rule of `checkInput` into one helper, `apiPath(path: unknown): string | null`, that gives the path after the prefix or null. `checkInput` keeps its own message and behaviour; `paginate` and the next-link check use the same helper. Run `request.test.ts` after this step: it must still pass unchanged.
3. Add `PAGE_SIZE`, `QueryValue`, `QueryParams` and `PaginateOptions`.
4. Add `parseLinkHeader`: one index that only moves forward. Skip spaces and commas; expect `<`; `indexOf('>')` from there (no `>`: stop); read params until a comma outside quotes or the end. A quoted string ends at the next `"` not kept by `\`. A helper folds A-Z only. The result is a `new Map()`; `set` only when the name is not there yet.
5. Add `paginate`: the input checks in spec order; the first URL with `new URL`, `hash = ''`, `searchParams.set`; a `Set` of URLs asked for; a loop: `request('GET', ...)`, the array check, push items one by one (no spread of a big array), the limit check, the next link, its check, the repeat check.
6. Update `docs/architecture.md` and `decisions.md`.
7. `npm run format`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and the scan for real control characters in the changed files.

## Tests to add

`test/core/github/paginate.test.ts`, one `describe` per acceptance item 1 to 9, with the fake `fetch` pattern of `request.test.ts` (a fresh `Response` per answer, a recording `sleep`, a fixed `now`, a made-up token) and a shared `afterEach` that checks no output.

## Risks

- `URLSearchParams` writes a space as `+` and re-encodes a query already in the path. GitHub reads `+` as a space in a query. The tests pin the exact URLs.
- A long list holds every item in memory. Callers that need only a few pass `limit`.
- A link loop longer than the pages read would still be caught: every URL asked for is in the `Set`.
