---
type: pattern
scope: [src/core/markers/, src/core/]
anchor: [src/core/markers/kinds.ts]
captured: 2026-11-29
source: run 20261129-0941-0357, PR #403
---
# A table keyed by text from GitHub needs a null prototype and a fixed error message
HL-209 review round 1 found that `MARKER_TABLE`, a plain object keyed by kind, gave inherited values for `__proto__` and `toString`, and that the `markerFields` error used `JSON.stringify` on the value, which throws its own error for a BigInt or a cyclic object and echoes any length of input. Marker kinds come from comment text anyone can write. Build such a table on `Object.create(null)` (or look keys up in a Map), check a key with `Object.hasOwn` or the kind guard before you use it, and throw a fixed message that never echoes the value. Test the prototype keys, a BigInt, a symbol and a cyclic object.
