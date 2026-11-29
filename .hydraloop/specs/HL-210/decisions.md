# Draft decisions: HL-210

Each draft gets the next D-number at Land.

| Decision | Why |
| --- | --- |
| Marker text is one line: `<!-- hydraloop:<kind> run=... at=... <own fields> -->`, own fields in `MARKER_TABLE` order. Each field type has one value rule, the same on write and read, in `src/core/markers/index.ts`. A value of only `A-Z a-z 0-9 . _ : @ + , / -` is written bare; any other is quoted, with `\\ \" \< \> \n \r \t` and `\uXXXX` escapes, so a value never opens or ends an HTML comment. `writeMarker` throws a `TypeError` with a fixed message on a wrong call. `parseMarkers` never throws: it skips an unknown kind, a marker whose fields do not parse and a marker with no valid `run`; it drops any other field that breaks its rule and ignores unknown keys, each with a debug line. | A written marker always parses back, a hand-run or later marker still parses, and text from GitHub can neither break the comment nor set a field the table does not know. From HL-210. |
