# Draft decisions: HL-217

Each row gets a D-number when the task lands.

| Decision | Why |
| --- | --- |
| A task ID is `<prefix>-<number>` (`src/core/ids.ts`). The prefix is the config `id` (2 to 5 capitals). The number is 1 or more, a safe integer, padded with zeros to 3 digits and never cut: `formatTaskId('HR', 31)` is `HR-031`, 1000 is `HR-1000`. Only that spelling is an ID: `HR-31`, `HR-0031` and `HR-000` are not. `parseTaskId(title, prefix)` takes the ID at the start of a title, after any white space, in one of three forms: `HR-031 - Title`, `HR-031: Title` and `[HR-031] Title`, each followed by white space or the end. The prefix must match exactly, case included. It gives the ID or `null`. `taskTitle(id, title)` always writes the first form, `<id> - <title>`, with the title trimmed. A wrong argument is a `TypeError` with a fixed message that never echoes the value. | Story 2.5 and HL-217: one ID used the same way everywhere, padded to 3 digits and growing past 999. The three forms are the issue title, the PR title (LOOP.md section 0) and a bracket form people write by hand. One spelling per ID means the next free ID (HL-219) and the queue (HL-401) never read one task as two. From HL-217 (PR #<pr>). |
