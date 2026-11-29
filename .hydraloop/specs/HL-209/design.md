# Design: HL-209

The core finds its state on GitHub through HTML markers in comments. This task writes down every kind and the fields each one carries, as data and as types. HL-210 writes and parses the text, HL-211 maps the old `runner:` kinds, HL-212 picks the latest one. Nothing here reads or writes text.

## The parts

| File | What it holds |
| --- | --- |
| `src/core/markers/kinds.ts` (new) | `MARKER_KINDS`, `MarkerKind`, `isMarkerKind`, the field types, `COMMON_MARKER_FIELDS`, `MARKER_TABLE`, `markerFields`, `MarkerFieldValues`, `Marker`, `ParsedMarker`. Pure, no I/O. |
| `src/core/index.ts` | Adds `export * from "./markers/kinds.js"`. |

No other file changes. No new dependency.

## The kinds

```ts
/** Every marker kind, in a fixed order: the stage kinds in flow order, then the rest. Frozen. */
export const MARKER_KINDS = Object.freeze([
  "claim",
  "investigated",
  "design-approved",
  "spec-approved",
  "plan-approved",
  "tests-approved",
  "built",
  "proved",
  "review",
  "fixed",
  "needs-ask",
  "parked",
  "landed",
  "verify-failed",
] as const);

export type MarkerKind = (typeof MARKER_KINDS)[number];

/** True when value is one of MARKER_KINDS. Any other value, of any type, gives false. */
export function isMarkerKind(value: unknown): value is MarkerKind;
```

These are the 14 kinds the issue copies from the design. The order is fixed so lists and tests are stable; it does not say when a kind is written (`parked` and `needs-ask` can come at many stages, `verify-failed` after `landed`).

`stop` and `note`, which LOOP.md also writes, are not in the design list and stay out (investigation.md). Until a later task adds them, HL-210 skips them as unknown kinds. The sweep reads `stop` markers, but the sweep is a workflow with no core code, so nothing in the core misses it yet.

Story 2.4 names `stage` as an example field. No kind carries it: the stage is in the kind name (`investigated`, `design-approved`, `spec-approved`, `plan-approved`, `tests-approved`). `isMarkerKind` uses an own-key or `includes` check, so `"toString"`, `"__proto__"`, `"Claim"`, `" claim"` and non-strings all give false.

## The fields

```ts
/**
 * The type of a field value, in words. How each is written and checked is HL-210's.
 * - run: a run ID, such as 20261130-0412-a3f9
 * - time: a UTC time in ISO 8601, such as 2026-11-30T04:12:00Z
 * - count: a whole number, 1 or more
 * - choice: one of the field's values
 * - login: a GitHub login
 * - decisions: a list of one or more decision numbers, such as D-017
 */
export type MarkerFieldType = "run" | "time" | "count" | "choice" | "login" | "decisions";

export interface MarkerField {
  /** The key in the marker text: run=..., round=... */
  readonly name: string;
  readonly type: MarkerFieldType;
  /** The write rule: true when the core writes it on every marker of the kind. */
  readonly required: boolean;
  /**
   * The read rule: true when a marker read from GitHub must carry it, or it is not a marker.
   * True only for run. Every other field may be missing on read (see "Write rule and read rule").
   */
  readonly requiredOnRead: boolean;
  /** For a choice field only, and there with one or more values: the values it may take. */
  readonly values?: readonly string[];
  /** What it holds, in plain words. */
  readonly what: string;
}

/** The fields every kind carries, first, in this order: run, then at. Both required on write. Deep frozen. */
export const COMMON_MARKER_FIELDS: readonly MarkerField[];
```

| Kind | Own fields (after run and at) |
| --- | --- |
| claim, investigated, design-approved, spec-approved, plan-approved, tests-approved, built, proved, verify-failed | none |
| review | `round` (count, required): the review round, 1 or more |
| fixed | `round` (count, required): the round whose findings were fixed |
| needs-ask | `who` (choice, required, values `owner`, `approver`): who must answer |
| parked | `approver` (login, required): the approver who must answer |
| landed | `pr` (count, required): the merged PR number; `decisions` (decisions, optional): the D-numbers this land added |

`run` is a run type field, `at` a time type field: the run that wrote the marker and when it wrote it.

Field rules the test checks:

- Every field is `required: true` except `decisions`.
- `requiredOnRead` is true only for `run`.
- `values` is there, with one or more values, on a choice field only. No other field has the key.
- No field name repeats inside a kind, and no own field is named `run`, `at`, `kind` or `legacy`.

`who` and `approver` name who was asked. They do not limit who may answer: an answer from any approver counts (HL-405). A `needs-ask` from `hydraloop ask` and one from land (owner paths) look the same in the marker; the comment text tells them apart (`Ask Son: please merge.`), as it does today. If HL-405 needs a field for it, that task adds it to the table.

## Write rule and read rule

The core writes every field with `required: true`, and `Marker<K>` types what it writes. A marker read from GitHub can be older than the core: the hand-run loop writes only `run=` (LOOP.md section 0), and the old `runner:` markers (HL-211) are the same. Such a marker must still parse, or resume, the lock check and pick break on the open PRs. So the read rule differs:

| Field | When it is missing on read |
| --- | --- |
| `run` | Not a marker. HL-210 drops it. |
| `at` | Left out. HL-212, which has the comment, uses the comment's `created_at` (E5's stale-lock task says the same). |
| `round` (review, fixed) | Left out. HL-525 counts rounds from the order of the markers. |
| `who` (needs-ask) | Left out. Readers treat it as `owner`, since only the owner is asked today. |
| `approver` (parked) | Left out. Readers treat it as the owner, the one approver today. |
| `pr` (landed) | Left out. Readers use the PR the comment is on. |
| `decisions` (landed) | Left out, as on write when a land numbers none. |

`ParsedMarker<K>` types what the parser gives: `kind` and `run` are there, every other field is optional, and `legacy?: true` marks a marker read from the old `runner:` prefix (HL-211 sets it). The table holds the rule as data (`requiredOnRead`), and this section holds the fill-in rule in words, for HL-210 to HL-212 to follow. No fill-in happens in this task.

Empty values (memory `config/source-map-empties.md`): a kind with no own fields has an empty own-field list, never a missing one. `decisions` is optional: a land that numbers no decisions leaves it out. The table has no rule for an empty list, since a field is either there with one or more items or not there; HL-210 says how the text shows that. No field has a default.

## The table

```ts
export interface MarkerKindInfo {
  readonly kind: MarkerKind;
  /** The step that writes it: the LOOP.md phase and the core command that will do it. */
  readonly writer: string;
  /** The steps that read it, each the same way. At least one. */
  readonly readers: readonly string[];
  /** Its own fields, after COMMON_MARKER_FIELDS. Empty for a kind with none. */
  readonly fields: readonly MarkerField[];
}

/** One row per kind, keyed by kind, in MARKER_KINDS order. Deep frozen. */
export const MARKER_TABLE: Readonly<Record<MarkerKind, MarkerKindInfo>>;

/** All fields of a kind: COMMON_MARKER_FIELDS, then its own fields. */
export function markerFields(kind: MarkerKind): readonly MarkerField[];
```

Each row of `MARKER_TABLE` has a doc comment that says which step writes the kind and which steps read it, and the same text sits in `writer` and `readers`, so a test can check it. Writers and readers, from LOOP.md and epics E4 and E5:

| Kind | Writer | Readers |
| --- | --- | --- |
| claim | lock: `hydraloop run`, when it takes a task and to keep it fresh | lock check (`hydraloop run`); ready check (`hydraloop queue`) |
| investigated | investigate: `hydraloop pr open` | resume, last approved stage (`hydraloop queue`) |
| design-approved, spec-approved, plan-approved, tests-approved | shape: `hydraloop shape` | resume, last approved stage (`hydraloop queue`) |
| built | build: the agent, when the build is done | resume, goes on from Prove (`hydraloop queue`) |
| proved | prove: `hydraloop prove` | resume, goes on to Review (`hydraloop queue`) |
| review | review: `hydraloop review`, once per round | round count (`hydraloop review`); resume, with the verdict from the comment text (`hydraloop queue`) |
| fixed | review: `hydraloop review`, after a fix | round count (`hydraloop review`); resume, goes on from Prove (`hydraloop queue`) |
| needs-ask | ask: `hydraloop ask`; land, for owner paths (`hydraloop land`) | pick, waits for an answer (`hydraloop queue`); `hydraloop status`; the sweep |
| parked | design: `hydraloop park` | pick, an answered park goes first (`hydraloop queue`); `hydraloop status` |
| landed | land: `hydraloop land` | daily limit (`hydraloop chain`); `hydraloop status`; the sweep |
| verify-failed | verify: `hydraloop verify` | chain stop (`hydraloop chain`); the sweep |

## The types

```ts
/** The own field values of each kind, as the parser will give them. One doc comment per kind. */
export interface MarkerFieldValues {
  claim: Record<never, never>;
  investigated: Record<never, never>;
  // ... the other kinds with no own fields, the same way
  review: { round: number };
  fixed: { round: number };
  "needs-ask": { who: "owner" | "approver" };
  parked: { approver: string };
  landed: { pr: number; decisions?: readonly string[] };
}

/** One marker as the core writes it: its kind, run and at, and its own fields. With no argument, the union of all kinds. */
export type Marker<K extends MarkerKind = MarkerKind> = K extends MarkerKind
  ? { readonly kind: K; readonly run: string; readonly at: string } & Readonly<MarkerFieldValues[K]>
  : never;

/** One marker as read from GitHub: only kind and run are sure; legacy marks an old runner: marker. */
export type ParsedMarker<K extends MarkerKind = MarkerKind> = K extends MarkerKind
  ? { readonly kind: K; readonly run: string; readonly at?: string; readonly legacy?: true } & Partial<
      Readonly<MarkerFieldValues[K]>
    >
  : never;
```

The review verdict is not a field. It sits in the comment text (`Review round N (<reviewer>): approve`), as LOOP.md section 13 and HL-525 say.

`Marker` and `ParsedMarker` are unions keyed by `kind`, so `if (m.kind === "review") m.round` type-checks and `m.round` on a `Marker<"claim">` does not.

How the test ties the table to the types: `MARKER_TABLE` is typed `Record<MarkerKind, MarkerKindInfo>`, so its field names are plain strings at type level. The test keeps its own expected table, typed so the compiler makes it complete and right:

```ts
type RequiredKeys<T> = { [P in keyof T]-?: {} extends Pick<T, P> ? never : P }[keyof T];
type OptionalKeys<T> = Exclude<keyof T, RequiredKeys<T>>;
const EXPECTED: { [K in MarkerKind]: { required: RequiredKeys<MarkerFieldValues[K]>[]; optional: OptionalKeys<MarkerFieldValues[K]>[] } } = { ... };
```

A missing kind, an extra kind or a wrong field name fails `npm run typecheck`. Then the test compares `EXPECTED` with `MARKER_TABLE` at runtime: the same own field names, the same `required` split. The expected list of kinds itself is written out from the issue text, not read from the code. `expectTypeOf` checks `keyof MarkerFieldValues` is `MarkerKind`, and `@ts-expect-error` lines check a missing required field on `Marker<K>` does not compile while the same object as `ParsedMarker<K>` does.

## What changes for other modules

Nothing yet. HL-210 will build `writeMarker(kind, fields)` on `Marker` and `parseMarkers(text)` on `ParsedMarker`, both on `MARKER_TABLE`. HL-211 sets `legacy`. HL-212 fills `at` from the comment time. HL-212's `lastApprovedStage` will use the four `*-approved` kinds and `investigated`.

## Options

1. **A const array plus a table keyed by kind (pick).** One list gives the union, the order and a runtime check. The table carries the fields, the writer and the readers as data, so tests and later status output can read them.
2. **A zod schema per kind.** It would also check values, but values are HL-210's, and the table would then depend on zod details. Rejected for this task.
3. **A TypeScript enum.** Not plain strings at runtime, and it does not fit the `as const` style of `schema.ts`. Rejected.
