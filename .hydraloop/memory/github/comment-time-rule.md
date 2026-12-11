---
type: pattern
scope: [src/core/github/, test/fakes/, src/core/markers/]
anchor: [src/core/github/rest-client.ts, src/core/markers/index.ts]
captured: 2026-12-11
source: run 20261211-1723-114f, PR #456
---
# toComment takes any time Date.parse reads; the marker queries are stricter
HL-310 maps a comment's `created_at` and `updated_at` with `isTime`: any string `Date.parse` reads to a finite number. V8 reads loose text such as `'1'` as a date. The marker queries check times with the stricter `isMarkerTime`, so a comment with a loose time passes `listComments` and is then skipped by `latestMarker`. Real GitHub always sends ISO UTC times, so this is safe today. The fake GitHub (HL-316) and any scene builder must send ISO UTC times like `2026-12-11T10:00:00Z`, or marker tests pass the list and then miss the marker.
