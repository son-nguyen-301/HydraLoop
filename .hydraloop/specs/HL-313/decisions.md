# Draft decisions: HL-313

- `Issue.total_blocked_by` is GitHub's `issue_dependencies_summary.total_blocked_by`: every blocker, open or closed. It is `null` when the answer has no summary, as for a PR; a summary that does not fit is the issue misfit error. It lets a caller skip the list when it is 0 and never says an issue is ready. Why: GitHub counts closed blockers in it and it lags a new link (D-069, the story); a PR answer has no summary (read 2026-12-12).
- `freshBlockers(n)` reads the blocked-by list every time and gives only the open blockers, in GitHub's order. Pick calls it just before it takes an issue. Why: the count can lag and cannot tell open from closed; pick needs "is anything open still blocking".
