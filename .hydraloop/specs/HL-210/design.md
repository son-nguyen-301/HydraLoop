# Design: HL-210

The core keeps its state on GitHub in HTML markers. HL-209 (D-018) named the kinds and fields. This task turns a marker into text and text back into markers. HL-211 adds the old `runner:` prefix, HL-212 picks the latest marker from a comment list.

## The parts

| File | What it holds |
| --- | --- |
| `src/core/markers/index.ts` (new) | `writeMarker`, `parseMarkers`, `encodeMarkerValue`, `splitMarkerFields`, the types `MarkerInput` and `ParseMarkersOptions`. Pure, no I/O, no clock. |
| `src/core/index.ts` | Adds `export * from "./markers/index.js"` after the kinds line. |

`src/core/markers/kinds.ts` does not change. No new dependency, no zod.

## The interface

```ts
/** The fields writeMarker takes for a kind: all of Marker<K> but kind. */
export type MarkerInput<K extends MarkerKind = MarkerKind> = K extends MarkerKind ? Omit<Marker<K>, "kind"> : never;

/**
 * One marker as text: <!-- hydraloop:<kind> run=... at=... <own fields> -->.
 * Throws a TypeError with a fixed message on a wrong call. Never reads the clock: the caller gives at.
 */
export function writeMarker<K extends MarkerKind>(kind: K, fields: MarkerInput<K>): string;

export interface ParseMarkersOptions {
  /** Gets one line per marker skipped and per field dropped or ignored. Default: off. */
  debug?: (line: string) => void;
}

/** Every marker in a comment body, in text order. Never throws. */
export function parseMarkers(text: string, options?: ParseMarkersOptions): ParsedMarker[];

/** One value as marker text: bare when it is a plain token, else quoted and escaped. */
export function encodeMarkerValue(value: string): string;

/** The key=value parser: the fields part of a marker into raw text values. Null when it does not parse. */
export function splitMarkerFields(text: string): ReadonlyMap<string, string> | null;
```

`encodeMarkerValue` and `splitMarkerFields` are exported so tests can round-trip any text, and so HL-211 and later kinds with free text (LOOP.md's `reason=`, E08's `entry=<path>`) reuse them.

`debug` follows the `log` option of `loadConfig` (`src/core/config/index.ts`). It is off by default, since skipped markers are normal (LOOP.md's `stop` and `note`). HL-107 can wire it to the logger.

## The text

```
<!-- hydraloop:review run=20261130-0412-a3f9 at=2026-11-30T04:12:00Z round=2 stage=spec -->
```

- One line. `<!-- hydraloop:`, the kind, then `run`, then `at`, then the kind's own fields in `MARKER_TABLE` order, each as ` key=value`, then ` -->`. One space between parts.
- An optional field whose key is missing or holds `undefined` is left out. A required field is always there.
- The order is for writing only. The parser takes the fields in any order (E06 writes `stage= round= run=`).

## Values

One rule per field type, the same on write and read, so a written marker always parses back. A write that breaks a rule throws; a read that breaks it drops the field (or the marker, for `run`).

| Type | Value on write | Text | Rule |
| --- | --- | --- | --- |
| run | string | as is | `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`. Loose on purpose: LOOP.md's `20261129-0958-a566` and story 2.4's `20261130-ab12` both pass. |
| time | string | as is | `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$`, and a real time: `new Date(v).toISOString()` equals `v` (with `.000` added when `v` has no milliseconds). Rejects `2026-02-30T00:00:00Z`, hour 24 and second 60. The pattern is checked first, so no case leans on how a Node version parses other shapes. |
| count | number: a safe integer, 1 or more | decimal | Text `^[1-9][0-9]*$` and at most `Number.MAX_SAFE_INTEGER`. The string `"3"` on write is not valid. |
| choice | string | as is | Exactly one of the field's `values`, same case. |
| login | string | as is | `^[A-Za-z0-9][A-Za-z0-9-]{0,38}$`, the rule of `login` in `src/core/config/kinds.ts`, copied so the markers module needs no zod. |
| decisions | array of 1 or more strings | joined with `,` | Each item `^D-[0-9]{3,6}$`, no item twice. On read the text splits on `,`; an empty item fails. An empty array on write throws: a land that adds no decision leaves the field out. |

## Quoting and escaping

`encodeMarkerValue(value)`:

- A value of one or more characters from `A-Z a-z 0-9 . _ : @ + , / -` is written as is. Every core field value is such a token today, so `writeMarker` quotes nothing yet; it still sends every value through `encodeMarkerValue`.
- Any other value, the empty string included, is written in double quotes with these escapes: `\` as `\\`, `"` as `\"`, line feed as `\n`, carriage return as `\r`, tab as `\t`, and `<`, `>` and every character in U+0000 to U+001F, U+007F, U+2028 and U+2029 as `\u` plus 4 lower-case hex digits (`<` is `\u003c`, `>` is `\u003e`). All other characters stay as they are.
- An encoded value holds no `<` and no `>` at all, so it can never hold `<!--`, `-->` or `--!>`, and never ends or opens an HTML comment.
- A value that is not a string throws `TypeError("marker value must be text")`.

`splitMarkerFields(text)` reads the text left to right. It skips whitespace (any `\s`), then reads one item, and again until the end. An item is:

- a key: `[a-z][a-z0-9_-]{0,63}`, then `=`;
- then, when the next character is `"`, a quoted value up to the closing `"`, with the escapes above and nothing else (`\u` takes 4 hex digits, upper or lower case); spaces inside the quotes are kept as they are, and any other character inside the quotes is taken as is (a raw line feed, `<`, a control character);
- else a bare value: zero or more characters up to the next whitespace or the end, none of them `"`. `run=` gives the empty string.
- After a closing quote comes whitespace or the end.

It returns null for: an item with no `=`, a bad key, an unclosed quote, an unknown escape (`\x`), a `\u` without 4 hex digits, text right after a closing quote, a `"` inside a bare value (`v=a"b`), or a key that comes twice.
- The map has no prototype problem: keys sit in a `Map`, never on an object (memory `markers/null-prototype-table.md`).

For every string `s`: `splitMarkerFields("v=" + encodeMarkerValue(s)).get("v") === s`.

## The parser

One regex finds each marker frame (global, in text order):

```
<!--  then optional whitespace  then hydraloop:  then the kind  then the fields part  then -->
```

- The kind is 1 to 64 of `A-Z a-z 0-9 _ -`. Whitespace or the closing `-->` comes right after it.
- The fields part is at most 1024 characters, holds no `<!--`, no `-->` and no `--!>` (a browser ends a comment there too; added in review round 1), and ends at the first `-->`. So a marker with no `-->`, or a longer one, is not a marker, and the next good marker after it is still found.
- `hydraloop:` is lower case. `<!-- HydraLoop:claim ... -->` and `<!-- runner:claim ... -->` are not matched (HL-211 adds `runner:`).
- Text around a marker, other markers, and other HTML comments in the body change nothing.
- Other `hydraloop:` comments the epics name that are not marker kinds (E05 `section`, E11 `contract`, `priority`, `live-check`, E14 `advice`, `stats`, and LOOP.md's `stop` and `note`) are other modules' formats. They are skipped here as unknown kinds, with a debug line.

For each frame, in order:

1. The kind is not a kind (`isMarkerKind`): skip. Debug `marker skipped: unknown kind <kind>`.
2. `splitMarkerFields` gives null: skip. Debug `marker skipped: <kind> fields do not parse`.
3. `run` is missing or breaks its rule: skip (D-018, the read rule). Debug `marker skipped: <kind> has no valid run`.
4. Each other field of the kind (`markerFields(kind)`), when its key is there: kept when it meets its rule, else left out. Debug `marker field dropped: <kind> <field> is not valid`.
5. Each key that is not a field of the kind (`kind`, `legacy`, `constructor`, LOOP.md's `reason`, a later field): ignored. Debug `marker key ignored: <kind> <key>`. (`__proto__` never gets here: a key starts with a lower-case letter, so step 2 skips the marker.)

Steps 4 and 5 run over the keys in text order, so the debug lines of one marker follow the text.

The kinds and keys in the debug lines are safe to show: the frame and the key parser allow only letters, digits, `_` and `-`, at most 64 characters. A value is never shown.

Why a bad field drops only the field: the read rule of D-018 says every field but `run` may be missing, and a reader already handles a missing one. Dropping the whole marker would hide a claim from the lock check because of a bad `at`.

The result: one frozen plain object per marker, `kind` and `run` first, then each kept field in `MARKER_TABLE` order (`markerFields(kind)`), whatever the text order, with `decisions` as a frozen array. `legacy` is never set here; text cannot set it (step 5). `at` is never filled from anywhere else (HL-212 does that).

Never throws:

- `text` that is not a string gives `[]`.
- `options` is read once, inside a try: `options.debug` is used only when it is a function. A non-object `options`, a `debug` that is not a function, and a `debug` getter that throws all mean debug is off.
- A `debug` hook that throws is caught, and the parse goes on.
- An empty body, a body with no marker and a body of only broken markers give `[]`.

## The writer

`writeMarker(kind, fields)`:

1. `kind` is not a kind: `TypeError("not a marker kind")`, as `markerFields` throws.
2. `fields` is not a plain object: `TypeError("marker fields must be an object")`. A plain object is a non-null object, not an array, whose prototype is `Object.prototype` or null. Frozen objects count, so a marker from `parseMarkers` is taken.
3. Each value is read once; the checks and the text use that copy, so a getter cannot change it between them. The keys checked are the own enumerable string keys (`Object.keys`). Symbol keys and non-enumerable keys are not read. An own key that is not a field of the kind: `TypeError("unknown marker field for <kind>")`. One exception: a `kind` key equal to `kind`, so a `Marker` round-trips as `writeMarker(m.kind, m)`. A different `kind` value: `TypeError("marker kind does not match")`.
4. A required field missing or `undefined`: `TypeError("<kind> marker needs <field>")`.
5. A value that breaks its rule: `TypeError("<kind> marker field <field> is not valid")`.
6. The fields part it builds, counted as the frame counts it (every character between the kind and `-->`, the spaces at both ends included), is over 1024 characters: `TypeError("<kind> marker is too long")`. Characters here and in the frame are string length (UTF-16 code units); the frame regex has no `u` flag, so both sides count the same. So the writer never writes a marker the parser would not find. At exactly 1024 it is written and parses back.

Each message names only the kind and field from the table, never a value (memory `markers/null-prototype-table.md`).

## Empty values

(memory `config/source-map-empties.md`)

| Case | Write | Read |
| --- | --- | --- |
| Optional field key missing | left out | left out |
| Optional field holds `undefined` | left out | (cannot happen in text) |
| Required field holds `undefined` | throws (needs) | (cannot happen in text) |
| `decisions: []` | throws (not valid) | `decisions=` gives no item: dropped |
| Empty string value | throws for every type (no rule takes it) | `key=` or `key=""`: fails its rule; dropped, or the marker is skipped for `run` |
| Kind with no own fields | `run` and `at` only | `run` and `at` only |

## Round trip

For every kind and for every `Marker<K>` the writer takes (one it does not throw on), `parseMarkers(writeMarker(k, f))` gives exactly one marker, deep equal to `{ kind: k, ...f }` once the keys of `f` that hold `undefined` are removed, with the optional fields that were left out still left out. Text before and after the marker, on the same line or other lines, changes nothing.

## What changes for other modules

- HL-211 adds the `runner:` prefix to the frame and maps old kinds, using `splitMarkerFields`, and sets `legacy`.
- HL-212 calls `parseMarkers` per comment and fills `at` from `created_at`.
- E5 to E8 call `writeMarker` when they post. A new kind or field goes in `MARKER_TABLE`; a new field type adds one row to the rules table here.

## Options

1. **Rules per field type, in this module, the same for write and read (pick).** One place, no dependency, and a written marker always parses back.
2. **A zod schema per kind.** Gives checks and types, but ties the markers module to zod and to zod's issue shapes for a few regexes. Rejected.
3. **No value checks on read, only on write.** Simpler, but a hand-written `round=abc` would reach the round count as text. Rejected.
4. **Drop the whole marker on any bad field.** Stricter, but a bad `at` would hide a claim from the lock check. Rejected.
5. **Skip markers inside code spans and fences.** Needs a Markdown parser to be right. Out of scope: the core writes markers outside code, and HL-212 counts only trusted authors.
