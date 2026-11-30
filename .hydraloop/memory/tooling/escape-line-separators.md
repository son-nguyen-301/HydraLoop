---
type: pattern
scope: [src/, test/]
anchor: []
captured: 2026-11-30
source: run 20261130-1011-4943, PR #429
---
# Check that U+2028 and U+2029 escapes stay escapes after a file write
In HL-107 the text `\u2028` and `\u2029` in a regex and in test strings reached the file as the real characters. JavaScript reads them as line ends inside a regex literal, so prettier, eslint and vitest all failed with "Unterminated regular expression literal". After you write code that names these characters, check the file for real U+2028, U+2029 and other control characters (a short python scan of `ord(c)`) and put the `\u` escape text back.
