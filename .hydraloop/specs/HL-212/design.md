# Design: HL-212 - Find the latest marker of a kind in a comment list

Run 20261130-0905-3af3. Depth small; a short design because this adds an API that E4 (HL-405, HL-406) and E5 (HL-510) build on.

## The parts

One new module, `src/core/markers/query.ts`, pure: no I/O, no clock, no GitHub call. It calls `parseMarkers` per comment. `src/core/index.ts` gets one `export * from './markers/query.js'` line. `src/core/markers/index.ts` exports its existing private time rule as `isMarkerTime`, so the comment time and the marker `at` use one rule.

## The data

~~~ts
/** One comment as the queries read it: who wrote it, when (server time), and its text. Other keys are kept and not read. */
export interface MarkerComment {
  readonly author: string
  readonly created_at: string
  readonly body: string
}

export interface MarkerQueryOptions {
  /** GitHub logins whose markers count, usually the bot and the owner. Compared without case. */
  readonly trustedAuthors: readonly string[]
}

/** A marker and the comment it came from. Frozen; comment is the object given, not a copy. */
export interface FoundMarker<K extends MarkerKind = MarkerKind, C extends MarkerComment = MarkerComment> {
  readonly marker: ParsedMarker<K>
  readonly comment: C
}

/** The kinds that mark a shape stage as done, in stage order. Frozen. */
export const APPROVED_STAGES = ['investigated', 'design-approved', 'spec-approved', 'plan-approved', 'tests-approved'] as const
export type ApprovedStage = (typeof APPROVED_STAGES)[number]
~~~

Field names follow the issue (`author`, `created_at`, `body`) and REST (`created_at`). HL-310 maps `user.login` to `author` when it lists comments.

## The interfaces

~~~ts
export function latestMarker<K extends MarkerKind, C extends MarkerComment>(
  comments: readonly C[], kind: K, options: MarkerQueryOptions,
): FoundMarker<K, C> | null

export function lastApprovedStage(
  comments: readonly MarkerComment[], options: MarkerQueryOptions,
): ApprovedStage | 'none'
~~~

## The rules

1. **Trust.** A comment counts only when its `author` is in `trustedAuthors`, compared without case (GitHub logins are not case sensitive). A login is any non-blank string: a GitHub App bot login such as `hydraloop[bot]` has brackets, so the login regex is not used. Entries that are not non-blank strings are ignored. An empty list, or no valid entry, trusts nobody: the result is `null` or `none` (fail closed). The trusted set is a `Set` of lower-case logins, never an object keyed by text, so `__proto__` or `toString` is not trusted by accident.
2. **Latest.** The newest comment by `created_at` wins. Two comments with the same time: the later one in the list wins. In one comment, the last marker of the kind in text order wins. The marker's own `at` does not order: the run writes it, and old markers have none; the comment time is the server's and is always there. `updated_at` is not read.
3. **`at` filled.** When the chosen marker has no `at`, the result is a new frozen marker with `at` set to the comment's `created_at`, keys in the same order as `parseMarkers` gives (`kind`, `run`, `at`, own fields, `legacy`). A marker with its own `at` is returned as `parseMarkers` gave it.
4. **Old markers count.** `parseMarkers` already maps `hk-loop:` and `runner:` claims, reviews and fixes (D-038). They come back with `legacy: true`. `latestMarker(comments, 'claim', ...)` can return an old claim; the caller reads `legacy` when it cares (HL-510 says old claims count for the lock).
5. **Last approved stage.** The newest marker, by rule 2, whose kind is one of `APPROVED_STAGES`. Not the furthest stage: LOOP.md section 9 "Resume" goes on from the newest approval marker. No such marker: `none`.
6. **Bad input never throws.** Like `parseMarkers` (D-019). `comments` that is not an array, a `kind` that is not a marker kind, or `options` without an array `trustedAuthors` gives `null` or `none`. A comment that is not an object, or whose `author` is not a non-blank string, whose `created_at` breaks the time rule (`isMarkerTime`: strict UTC ISO 8601, a real time), or whose `body` is not a string, is skipped. A getter that throws skips that comment.

## What changes for other modules

- `src/core/markers/index.ts`: `isTime` becomes the export `isMarkerTime`, same rule. Its top comment drops "the latest marker of a kind is HL-212's" and names `query.ts`.
- `src/core/markers/kinds.ts`: the `at` field text already says "on read, the comment time fills a gap (HL-212)". Unchanged.
- HL-405 and HL-406 call `latestMarker` and `lastApprovedStage`; HL-510 can build `newestClaim` on `latestMarker(comments, 'claim', ...)`.

## Options

1. **Order by the marker's `at`, else the comment time.** Rejected: a run's clock or an edited body can put an old marker ahead, and old markers have no `at`.
2. **Trust by login regex.** Rejected: App bot logins end in `[bot]`.
3. **`lastApprovedStage` with no options, trusting all.** Rejected: a stranger could move a task's stage, which the issue rules out.
4. **Throw on a bad call.** Rejected: the inputs come from GitHub, and the markers module never throws on read.

Pick: the rules above.

## Draft decision

One draft in `decisions.md`: the order, trust and `at` rules above, so later readers (E4, E5) do not pick another order.
