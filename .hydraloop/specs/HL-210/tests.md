# Tests: HL-210

Written by the tester before the code. Every test checks behavior through the public exports of `src/core/markers/index.js` and `src/core/index.js`. No test reads a file, the env, the clock or the network, and no test calls GitHub, npm or a model. The kinds, fields, texts, messages and debug lines are written out in the tests from issue #32, `spec.md` and `design.md`. They are never read from the code.

## Files

| File | Tests | Items |
| --- | --- | --- |
| `test/core/markers/index.test.ts` | 334 | 1 (the issue's proof), 2 |
| `test/core/markers/index-values.test.ts` | 290 | 3 |
| `test/core/markers/index-writer.test.ts` | 80 | 4 |
| `test/core/markers/index-quoting.test.ts` | 130 | 5 |
| `test/core/markers/index-fields.test.ts` | 77 | 6 |
| `test/core/markers/index-frame.test.ts` | 37 | 7, and the large-body guard of `plan.md` "Risks" |
| `test/core/markers/index-parser.test.ts` | 93 | 8, 9 |
| `test/core/markers/index-types.test.ts` | 7 | 10. Its type checks run in `npm run typecheck` (D-006). vitest runs its runtime part. |
| `test/core/markers/index-exports.test.ts` | 4 | 11 |
| Total | 1052 | |
| `test/core/markers/index-review.test.ts` | 3 | Added in review round 1 (not an approved file): a frame that holds `--!>` is not a marker. |

No existing test file or fixture is changed. No fixture is added.

## Test-side data

- `RUN` is `20261130-0412-a3f9`, `AT` is `2026-11-30T04:12:00Z`.
- `KINDS`: the 14 kinds of HL-209, in LOOP.md order.
- `FULL[kind]`: every field, in table order. review `round=2 stage=spec`, fixed `round=3`, needs-ask `who=owner for=merge`, parked `approver=son-nguyen-301`, landed `pr=412 decisions=D-017,D-018`, the other nine only run and at. Typed `{ [K in MarkerKind]: MarkerInput<K> }`.
- `MIN[kind]`: only the required fields. review `round=1`, fixed `round=1`, needs-ask `who=approver`, parked `approver=a`, landed `pr=1`.
- `FULL_TEXT` and `MIN_TEXT`: the exact text of each, written by hand.
- `expectMarker` checks a parsed marker with `toEqual` and also checks `Object.keys` in order, so a key that holds `undefined` or a key in the wrong order fails.

## Which test proves which item

| # | File | Describe block and tests | Input | Expected |
| --- | --- | --- | --- | --- |
| 1 | index | "item 1: round trip of every kind": "covers the 14 kinds"; "%s: every field round-trips" (14); "%s: only the required fields round-trip" (14); "%s: an optional field set to undefined is left out" (3); "keeps at with milliseconds as it was written"; "gives the decisions back in the order they were written"; "%s: a parsed marker writes back to the same text" (14); "with %s" (9 wraps x 28); "finds all 14 kinds in one body, in text order, with text between them" | `parseMarkers(writeMarker(k, f))` for `FULL` and `MIN`. Wraps: text on the same line, no space around it, other lines, CRLF, Markdown, other HTML comments, a comment on the same line, a comment that names `hydraloop:` but is no marker, a lone `-->` before it. `stage`, `for`, `decisions` set to `undefined`. | Exactly `[{ kind: k, ...f }]`, keys in order. An `undefined` field is absent (`Object.hasOwn` false, `in` false) and not in the text. `writeMarker(m.kind, m)` of a parsed marker gives the same text. |
| 2 | index | "item 2: the text": "gives the design's example exactly"; "%s: every field gives the exact text" (14); "%s: only the required fields give the exact text" (5); "%s: run and at only" (9); "writes run, at, then the own fields in table order, whatever the input order"; "leaves out an optional field that holds undefined"; "writes one line with one space between parts"; "writes a count in decimal" | `FULL`, `MIN`, fields given in reverse order, `undefined` optional fields, `round=1000000`, `pr=MAX_SAFE_INTEGER` | `<!-- hydraloop:review run=20261130-0412-a3f9 at=2026-11-30T04:12:00Z round=2 stage=spec -->` and the hand-written text of each kind. No line break, no double space, starts `<!-- hydraloop:<kind> run=`, ends ` -->`. |
| 3 | values | "item 3: run", "time", "count" (per target: review round, fixed round, landed pr), "choice", "login", "decisions", "the empty string throws on write for every type" | Good and bad values, on write through `writeMarker` and on read through `parseMarkers` with a `debug` hook. See "Item 3 cases". | Good: written, parsed back equal, no debug line. Bad on write: `TypeError("<kind> marker field <field> is not valid")`. Bad on read: the field is left out, the marker stays with `kind` and `run` only, one line `marker field dropped: <kind> <field> is not valid`. Bad `run` on read: no marker, one line `marker skipped: claim has no valid run`. |
| 4 | writer | "item 4: not a kind" (14); "fields not a plain object" (15); "unknown field" (13); "the kind key" (5); "a required field missing or undefined" (20); "the checks come in the design's order" (3); "each value is read once" (1); "too long" (3); "no message holds the bad value" (6) | See "Item 4 cases". | Each a `TypeError` with exactly: `not a marker kind`, `marker fields must be an object`, `unknown marker field for <kind>`, `marker kind does not match`, `<kind> marker needs <field>`, `<kind> marker field <field> is not valid`, `landed marker is too long`. No message holds the value or the bad key. |
| 5 | quoting | "item 5: encodeMarkerValue gives a plain token as is" (15); "encodeMarkerValue quotes everything else" (41); "every hard string round-trips through splitMarkerFields" (38); "a marker that holds a hard value still parses" (36) | See "Item 5 cases". | Plain tokens bare. Others quoted with the design's escapes. A non-string throws `TypeError("marker value must be text")`. For every hard string and every single UTF-16 code unit (U+0000 to U+FFFF): `splitMarkerFields("v=" + encodeMarkerValue(s)).get("v") === s`, no `<` or `>` in the encoded value, bare exactly when the character is in `A-Z a-z 0-9 . _ : @ + , / -`. In `<!-- hydraloop:claim run=x probe=<encoded> at=... -->` with text around and a second marker: both markers found, one line `marker key ignored: claim probe`. |
| 6 | fields | "item 6: splitMarkerFields parses" (23); "quoted values" (19); "splitMarkerFields gives null" (35) | See "Item 6 cases". | A `Map` of the raw text values in text order, or `null`. |
| 7 | frame | "item 7: the frame" (28); "item 7: the large-body guard (plan.md risks)" (9) | See "Item 7 cases". | Markers in text order; fields in any order; a broken frame does not hide the next good one; 1024 is a marker, 1025 is not (no debug line); other prefixes are not matched (no debug line); large bodies parse in under 1 second and give `[]`. |
| 8 | parser | "item 8: step 1, an unknown kind is skipped" (15); "step 2, fields that do not parse are skipped" (11); "step 3, a missing or bad run is skipped" (9); "step 4, a bad other field is dropped and the marker kept" (12); "step 5, an unknown key is ignored, never set" (10); "the debug lines" (4) | See "Item 8 cases". | The exact debug line for each, the good marker after it still found. No `debug` option: nothing written to `console.*`, `process.stdout` or `process.stderr`, nothing thrown. |
| 9 | parser | "item 9: parseMarkers never throws" (27); "item 9: the results" (5) | See "Item 9 cases". | Never throws. `[]` for a non-string, an empty body, a body of broken markers. Own fields in `MARKER_TABLE` order. Each marker and its `decisions` frozen. |
| 10 | types | "item 10: the types" (7) | `@ts-expect-error` and `expectTypeOf` | See "Item 10 cases". |
| 11 | exports | "item 11: core exports" (4) | `import * as core from src/core/index.js` | `core.writeMarker`, `core.parseMarkers`, `core.encodeMarkerValue`, `core.splitMarkerFields` are the same functions (`toBe`) as in `markers/index.js`, and work. The kinds exports are still there. |
| 12 | command | (no test) | `npm run typecheck`, `npm test`, `npm run build`, `cd planning && npm run check` | All pass. `npm run lint` is not added yet (HL-103). |

### Item 3 cases

| Type | Target | Good (write and read) | Bad on write | Bad on read (text) |
| --- | --- | --- | --- | --- |
| run | claim run | `20261129-0958-a566` (LOOP), `20261130-ab12` (story), `x`, `7`, `ABC`, `a.b_c-d`, 64 characters; a quoted good run on read | `""`, 65 characters, `-abc`, `.abc`, `_abc`, `a b`, `a/b`, `a:b`, `a@b`, `é1`, a number, `null`, an array | `run=`, `run=""`, 65 characters, `-abc`, `.abc`, `_abc`, `"a b"`, `a/b`, `a:b`: marker skipped |
| time | claim at | `...04:12:00Z`, `.123Z`, `.000Z`, `2028-02-29`, `2026-12-31T23:59:59.999Z`, `1970-01-01T00:00:00Z` | no `Z`, `+00:00`, `+01:00`, `2026-02-30`, `2026-02-29`, month 13, day 0, hour 24, minute 60, second 60, 1 or 6 fraction digits, lower-case `t` and `z`, a space for `T`, no seconds, a date only, epoch milliseconds, `""`, a `Date`, a number, `null` | the same texts (quoted where they hold a space), and `""` |
| count | review round, fixed round, landed pr | `1`, `2`, `1000`, `MAX_SAFE_INTEGER`; read gives a number, also from `"3"` | `0`, `-0`, `-1`, `1.5`, `"3"`, `NaN`, `Infinity`, `-Infinity`, `MAX_SAFE_INTEGER + 1`, `1e21`, `3n`, `true`, `null` | `0`, `-1`, `1.5`, `01`, `+1`, `1e3`, `0x10`, `9007199254740992`, `99999999999999999999`, `abc`, empty, `""`, `" 1"`, `"1 "` |
| choice | review stage, needs-ask who, needs-ask for | every listed value: `design spec plan tests`, `owner approver`, `question merge` | `Spec`, `SPEC`, `code`, ` spec`, `spec `, `""`, `constructor`, `toString`, `__proto__`, `Owner`, `owners`, `maintainer`, `Merge`, `ask`, and `1`, `null`, `["spec"]`, `true` | `Spec`, `SPEC`, `code`, `"spec "`, empty, `""`, `constructor`, `Owner`, `maintainer`, `Merge` |
| login | parked approver | `son-nguyen-301`, `a`, `A1`, `0abc`, 39 characters | 40 characters, `-abc`, `a_b`, `a.b`, `@son`, `a b`, `""`, a number | 40 characters, `-abc`, `a_b`, `a.b`, `@son`, `"a b"`, empty |
| decisions | landed decisions | `["D-001"]`, `["D-017","D-018"]`, `["D-000"]`, `["D-123456"]`, `["D-200","D-100"]`, a frozen array; read `D-001`, `D-017,D-018`, `"D-017,D-018"`, `D-123456` | `[]`, `D-1`, `D-12`, 7 digits, a repeat, `[""]`, `d-001`, `"D-001 "`, `"D-001,D-002"` as one item, `[1]`, the string `"D-001"`, `null` | empty, `""`, `D-1`, 7 digits, `D-001,D-001`, `D-001,,D-002`, `,D-001`, `D-001,`, `"D-001, D-002"`, `d-001` |

### Item 4 cases

- Not a kind: `stop`, `note`, `Claim`, `claim `, `""`, `__proto__`, `toString`, `1`, `undefined`, `null`, `1n`, a symbol, an object. The kind is checked before the fields (`write("stop", null)`).
- Not a plain object: `null`, `undefined`, an array, an empty array, a string, a number, a boolean, a function, a class instance, a `Map`, a `Date`, an object with another prototype. Taken: a frozen object, a null-prototype object, a marker from `parseMarkers` (frozen, with its `kind`).
- Unknown field: `legacy` (claim and review), `round` on claim, `stage` on fixed, `reason`, `Run`, `extra: undefined`, own `constructor`, own `toString`, an own `__proto__` key from `JSON.parse`, `ghp_secret_value` (the message does not hold it). Symbol keys and non-enumerable keys are not read.
- The kind key: `kind: "review"` on review works; `claim`, `Review`, `stop`, `1` throw `marker kind does not match`.
- Needs: run, at, round (review, also with stage), round (fixed), who (also with for), approver, pr (also with decisions); each missing and each set to `undefined`. `null` on a required or optional field is `is not valid`, not `needs` and not left out.
- Order: an unknown field before a missing field; a kind that does not match before a missing field; a missing field before a bad value; a bad value before the length check.
- Read once: a getter on `run` that gives a good value first and a bad one after is read once, and the good value is written.
- Too long: a landed marker with 108 decisions and a run length chosen so the fields part (between the kind and `-->`, both end spaces included) is 1024: written exactly and parsed back. At 1025: `TypeError("landed marker is too long")`.
- No value in messages: values that hold `SECRET` for run, at, approver, stage, decisions; a BigInt, a symbol and a cyclic object for a count and for run. Each gives the fixed message.

### Item 5 cases

- Plain tokens, given as is: `a`, `abc`, `ABC`, `0`, `-`, `--`, a run ID, a time with and without milliseconds, `D-017,D-018`, a login, `docs/a_b.md`, `user@host`, `a+b`, `a.b_c:d@e+f,g/h-i`.
- Quoted, exact output: `""`, `" "`, `"a b"`, `"a\"b"`, `"a\\b"`, `"a\nb"`, `"a\rb"`, `"a\tb"`, `"\u003c"`, `"\u003e"`, `"\u003c!--"`, `"--\u003e"`, `"--!\u003e"`, `\u0000`, `\u0001`, `\u000b`, `\u000c`, `\u001b`, `\u001f`, `\u007f`, `\u2028`, `\u2029` as `\u` escapes in lower-case hex; U+0080, `é`, `日本`, an emoji, `=`, `a=b`, `'`, `!`, `#`, `a&b` quoted but as they are.
- Not text: a number, `null`, `undefined`, an object, an array, a `String` object, a symbol, a BigInt.
- Hard strings: empty, spaces, `"`, `\`, `\n` and `<` as text, a trailing `\`, `<!--`, `-->`, `--!>`, a whole marker, LF, CR, CRLF, tab, U+0000, U+0001, U+001B, U+001F, U+007F, U+0080, U+00A0, U+2028, U+2029, U+FEFF, an emoji, a lone surrogate, Vietnamese, Japanese and Arabic text, `a=b`, key=value text, `'`, a reason line, a path with spaces. Also all of them in one fields text.

### Item 6 cases

- Parses: `""` and only whitespace (an empty map), `run=x`, a time, `run=` and `run=""` (empty string), `run="x"`, several items, `a= b=1`, `a="" b=1`, spaces at both ends, tab, LF and CRLF between items, many spaces, `a="x y"\tb=2`, bare values holding `=`, `<` and `>`, non-Latin text and `\`, keys `a1`, `b_c`, `d-e`, a 64-character key, `constructor`. Items come in text order.
- Quoted: spaces inside kept, only spaces, `\"`, `\\`, `\n`, `\r`, `\t`, `\u` in lower, upper and mixed case hex, `\u0000`, `\u2028`, raw LF, raw tab, raw `<!-- -->`, a raw control character, `=` inside, non-Latin text and emoji, `\\` alone.
- Null: no `=` (alone, after a good item, a space before `=`), an empty key, `Run`, `1a`, `_a`, `-a`, `__proto__`, `a.b`, `a:b`, a 65-character key, an unclosed quote (three forms), unknown escapes `\x`, `\b`, `\f`, `\/`, `\'`, `\0`, `\ `, `\u` with 0, 2 or 3 hex digits or a non-hex digit, `\u{1F680}`, text, a quote or an item right after a closing quote, a `"` inside or at the end of a bare value, a key twice (different values, the same value, once quoted).

### Item 7 cases

- Several markers on several lines and two on one line, in text order. The same marker twice gives two.
- Fields in any order: `stage=spec round=2 at=... run=x` gives `{ kind, run, at, round, stage }`.
- A LOOP.md marker with only `run=` parses.
- `<!--hydraloop:claim run=x-->` parses. Also two spaces, a tab or a LF after `<!--`, many spaces, a tab after the kind.
- No `-->`: the next good marker is found (with a LF and with a second `<!--` in between). A start with no end at the end of the body gives `[]`. The fields part ends at the first `-->`.
- Fields part of 1024: a marker (and `marker key ignored: claim probe`). 1025, then a good marker: only the good marker, no debug line. 5000: `[]`.
- Not matched, no debug line: `HydraLoop:`, `HYDRALOOP:`, `runner:`, no colon, a space after the colon, a word before `hydraloop:`, `<--`, `claim/x`, `claim"x"`, no kind.
- A 64-character kind is a frame (`marker skipped: unknown kind <64 k>`); a 65-character kind is not (no line).
- A mixed body with `<!-- planning:id=HL-210 -->`, a lone `-->`, a plain comment, `runner:claim` and `hydraloop:stop` gives only the two good markers.
- Large-body guard: 65,536-character bodies of `<!-- hydraloop:` starts, `<!-- hydraloop:claim ` starts, `<!-- hydraloop:claim run=x ` starts, `<!--` starts, one start then dashes, one start then spaces, `<!--` then spaces, starts with 64-character kinds. Each gives `[]` in under 1 second. A body of starts with one good marker at the end gives that marker in under 1 second.

### Item 8 cases

| Step | Input | Debug line |
| --- | --- | --- |
| 1 | `stop` (with `reason=`), `note`, `learned`, `section`, `contract`, `priority`, `live-check`, `Claim`, `CLAIM`, `needs_ask`, `__proto__`, `toString`, `constructor`, `hasOwnProperty`; `stop` with an unclosed quote (kind first) | `marker skipped: unknown kind <kind>` |
| 2 | review with an unclosed quote, an item with no `=`, `Round=2`, `__proto__=x`, `\x`, a short `\u`, text after a closing quote, a `"` in a bare value, `round` twice, `run` twice; claim with no run and an unclosed quote (fields before run) | `marker skipped: review fields do not parse` (`claim` for the last) |
| 3 | `<!-- hydraloop:claim -->`, `<!-- hydraloop:claim-->`, no run, `run=`, `run=""`, `run=-x`, 65 characters, `run="a b"`; a review with every other field good | `marker skipped: claim has no valid run` (`review` for the last) |
| 4 | claim `at=yesterday`; review bad `at`, `round=0`, `stage=code`; fixed `round=abc`; needs-ask `who=Owner`, `for=later`; parked `approver=-son`; landed `pr=01`, `decisions=D-1`; a landed marker with three bad fields; a missing field (no line) | `marker field dropped: <kind> <field> is not valid`, one per field (three lines compared as a sorted list) |
| 5 | claim with `legacy=true`, `kind=review`, `reason="tests fail"`, `constructor=x`, `round=2`, `entry=docs/x.md`, `extra=` | `marker key ignored: claim <key>`. The key is never an own key of the result (`kind` stays `claim`, no `legacy`). The prototype is untouched. A field of the kind gives no line. |

The debug lines test runs one marker per step in one body and checks the five lines come in text order. Each `debug` call gets exactly one string. A body with `SECRET` in every value gives lines with no value in them.

### Item 9 cases

- Text that is not a string gives `[]` and does not throw: `undefined`, `null`, a number, a BigInt, a boolean, a symbol, an object, an array, a `String` object, an object whose `toString` throws.
- `[]` for an empty body, a body with no marker, a body of only broken markers (seven kinds of break), with and without `debug`.
- A `debug` hook that always throws: no throw, the good markers come back, the hook was called. A hook that throws `undefined`, `null`, a BigInt, a symbol or a null-prototype object: the same.
- Options that are `null`, a string, a number, a function, an array, or have `debug` as a string, number, object or `null`: debug off, the parse works. A `debug` getter that throws and a Proxy whose traps throw: the same. A `debug` getter is read once for a body with two skipped markers, and both lines arrive.
- Results: own fields in `MARKER_TABLE` order for review, needs-ask, landed, parked, fixed and claim written in reverse order. Each marker and its `decisions` frozen; a write to either throws `TypeError` and changes nothing. A new object on each call, with `Object.prototype` or a null prototype. `at` is never filled. A count is a number, decisions an array of text.

### Item 10 cases

| Test | Checks |
| --- | --- |
| "writeMarker('review', ...) without round does not compile, and throws" | `@ts-expect-error` on review without `round`, and with only `stage`. At run time `TypeError("review marker needs round")`. With `round` it compiles and writes. |
| "writeMarker checks each kind's fields at compile time" | `@ts-expect-error` on: claim without `at`, claim with `round`, `round: "1"`, `stage: "code"`, `who: "Owner"`, parked without `approver`, kind `stop`, `legacy: true`. Each also throws a `TypeError` at run time. |
| "MarkerInput<K> is Marker<K> without kind" | `MarkerInput<"claim">` equals `{ readonly run: string; readonly at: string }` and has no `round`; review, landed, needs-ask, parked and fixed equal their written-out shapes; no `kind` key; `MarkerInput` is `MarkerInput<MarkerKind>`; it distributes over a union. |
| "a Marker<K> is taken by writeMarker(m.kind, m)" | A `Marker<"review">` value compiles as the fields and writes the right text. |
| "parseMarkers returns ParsedMarker[]" | Return type `ParsedMarker[]`; parameters `string` and `ParseMarkersOptions \| undefined`; narrowing on `kind === "review"` gives `round: number \| undefined`, `at: string \| undefined`, `run: string`. |
| "ParseMarkersOptions has an optional debug hook" | Equals `{ debug?: (line: string) => void }`. |
| "encodeMarkerValue, splitMarkerFields and writeMarker have the design's types" | `(value: string) => string`, `(text: string) => ReadonlyMap<string, string> \| null`, `writeMarker<"claim">` takes `MarkerInput<"claim">` and returns `string`; `@ts-expect-error` on `encodeMarkerValue(1)`. |

## Where the design left a choice

- `__proto__` as a key. Design step 5 and spec item 8 first listed it with the ignored keys (both fixed in review round 1 to match), but the key grammar of design "Quoting and escaping" is `[a-z][a-z0-9_-]{0,63}`, which rejects a leading `_`. The tests follow the grammar: `splitMarkerFields("__proto__=x")` is `null`, and a marker with `__proto__=x` is skipped with `marker skipped: <kind> fields do not parse`. Either way it is never set. `constructor` is the prototype key the tests use for "ignored, never set".
- The result object: "a plain object". The tests take `Object.prototype` or a null prototype.
- Debug lines: one marker gives its lines in text order (design step 5 note; changed after review round 1, no test depends on it), and markers give theirs in text order. When one marker drops several fields, the tests compare the lines as a sorted list. A text that is not a frame (a 65-character kind, a fields part over 1024, another prefix) gives no line.
- A `debug` hook that throws: the tests check the parse goes on and the hook was called, not how many times.
- `null` on a field (required or optional) is a bad value (`is not valid`), since only a missing key or `undefined` counts as missing.
- An own key that is not a field throws even when it holds `undefined`.
- `splitMarkerFields("")` and only whitespace give an empty map, not `null`.
- A bare value may hold any character but whitespace and `"`, so `=`, `<`, `>` and `\` are kept as they are.
- `options` that is a function is not an object, so debug is off.
- The writer checks come in the design's order: kind, plain object, own keys (unknown field, kind mismatch), required, values, length.

## Fails first

On the branch before the code (no `src/core/markers/index.ts`, no barrel line).

`npx vitest run test/core/markers/index*.test.ts`:

~~~
 FAIL  test/core/markers/index-exports.test.ts [ test/core/markers/index-exports.test.ts ]
 FAIL  test/core/markers/index-fields.test.ts [ test/core/markers/index-fields.test.ts ]
 FAIL  test/core/markers/index-frame.test.ts [ test/core/markers/index-frame.test.ts ]
 FAIL  test/core/markers/index-parser.test.ts [ test/core/markers/index-parser.test.ts ]
 FAIL  test/core/markers/index-quoting.test.ts [ test/core/markers/index-quoting.test.ts ]
 FAIL  test/core/markers/index-types.test.ts [ test/core/markers/index-types.test.ts ]
 FAIL  test/core/markers/index-values.test.ts [ test/core/markers/index-values.test.ts ]
 FAIL  test/core/markers/index-writer.test.ts [ test/core/markers/index-writer.test.ts ]
 FAIL  test/core/markers/index.test.ts [ test/core/markers/index.test.ts ]
Error: Cannot find module '../../../src/core/markers/index.js' imported from .../test/core/markers/index.test.ts

 Test Files  9 failed (9)
      Tests  no tests
~~~

`npm run typecheck`: exit 2, 42 errors, all in the 9 new files (12 TS2307 cannot find `../../../src/core/markers/index.js`; 12 TS2339 and TS2551 for `writeMarker`, `parseMarkers`, `encodeMarkerValue`, `splitMarkerFields` missing on `src/core/index`; 11 TS2578 unused `@ts-expect-error`; 3 TS2344; 4 TS7006). For example:

~~~
test/core/markers/index-exports.test.ts(5,26): error TS2307: Cannot find module '../../../src/core/markers/index.js' or its corresponding type declarations.
test/core/markers/index-exports.test.ts(9,17): error TS2339: Property 'writeMarker' does not exist on type 'typeof import(".../src/core/index", ...)'.
test/core/markers/index-exports.test.ts(12,17): error TS2551: Property 'splitMarkerFields' does not exist on type 'typeof import(".../src/core/index", ...)'. Did you mean 'markerFields'?
~~~

`npx vitest run` (all files): `Test Files  9 failed | 25 passed (34)`, `Tests  1264 passed (1264)`. The earlier tests still pass.

The tester also ran the tests against a throwaway build of the design, kept outside the repo and not committed: all 1052 passed and `npm run typecheck` was clean. Each of 16 one-line breaks of that build (no 1024 cap, no `<!--` stop in the frame, no `>` escape, no length check, the hook not caught, the marker or `decisions` not frozen, no real-time check, leading zeros taken, a repeated key taken, no drop line, the `kind` key refused, a null-prototype object refused, a kind of any length, lower-case `\u` hex only, a value read twice) failed at least one test.

## Approved test files

Approved by run 20261129-0958-a566. Small depth: the code reviewer checks the test spec (LOOP.md section 8). The hashes are `git hash-object` at approval.

| File | Hash |
| --- | --- |
| `test/core/markers/index-exports.test.ts` | `575530e72c06beddb083031c1260c30272b773ff` |
| `test/core/markers/index-fields.test.ts` | `fb00cf7b36fff94d0e83c90ab6cb1388adbe0138` |
| `test/core/markers/index-frame.test.ts` | `4d80a1a6c20c17f59c00840f85c43ad882cf6cbf` |
| `test/core/markers/index-parser.test.ts` | `4f485f46f388518f235cfbf4292095e5d533dddf` |
| `test/core/markers/index-quoting.test.ts` | `72ee928103d60ad63e7041388b0f8ab668285e04` |
| `test/core/markers/index-types.test.ts` | `b7b7f7ca0c08fd0a3dcc869fd98b87dc47ba2377` |
| `test/core/markers/index-values.test.ts` | `876001fa46eb5eca1f930f063d9b79c5527bb227` |
| `test/core/markers/index-writer.test.ts` | `d5fac9969ed7632ca9944d070c389c0420660e96` |
| `test/core/markers/index.test.ts` | `1b4d1189c9a1ae7d9f44819691eb2c4e4c38e7d2` |
