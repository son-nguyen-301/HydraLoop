# Design: HL-202

## Parts

Two new files in `src/core/config/`, both re-exported from `src/core/index.ts`:

- `issue-lines.ts`: turns zod issues into plain lines. No file access. HL-205 (the global loader) reuses it.
- `load-repo.ts`: reads the file, parses the YAML, runs `repoConfigSchema`, collects warnings.

## Interfaces

```ts
// load-repo.ts
export const REPO_CONFIG_FILE = "hydraloop.yaml";

export interface LoadedRepoConfig {
  config: RepoConfig;          // parsed, defaults filled, unknown keys kept (D-012)
  warnings: string[];          // one plain line each, in file order
  path: string;                // the absolute path that was read
}

/** Reads <dir>/hydraloop.yaml. Throws ConfigError (CONFIG_INVALID) on any problem. */
export async function loadRepoConfig(dir: string): Promise<LoadedRepoConfig>;

/** The same checks on text already read. `file` is the name used in each line. Throws ConfigError too. */
export function parseRepoConfig(text: string, file?: string): { config: RepoConfig; warnings: string[] };

// issue-lines.ts
/** A bad config. `lines` holds one line per problem; `message` joins them with "; ". */
export class ConfigError extends HydraError {   // code is always CONFIG_INVALID; name stays "HydraError" (its type is that literal)
  readonly lines: readonly string[];
  constructor(lines: readonly string[], options?: { cause?: unknown });
}

/** One line per issue: "<file>: <path> <phrase>". `input` is the parsed data, used to name what was found. */
export function issueLines(issues: readonly z.core.$ZodIssue[], input: unknown, file: string): string[];
```

`loadRepoConfig` takes the repo root. It does not look in parent folders. `parseRepoConfig` exists so the CLI (HL-203) and tests can check text with no file.

## The lines

Every line starts with the file name (`hydraloop.yaml`, or the `file` argument) and a colon.

**Read errors.** No file: `hydraloop.yaml: not found in <dir>`. Any other read failure (a folder in its place, no permission): `hydraloop.yaml: cannot read it (<error code>)`.

**YAML errors.** Parse with `parseDocument(text, { logLevel: "error" })` and call `toJS({ logLevel: "error" })` too: yaml's defaults stay (unique keys, pretty errors), but yaml never writes a warning on stderr itself (a list used as a key calls `process.emitWarning` otherwise; such a key becomes a text key and gets the unknown-key warning). Each entry in `doc.errors` gives `hydraloop.yaml: line L, column C: <message>`, where the message is the first line of yaml's message with the trailing " at line L, column C:" removed. A `MULTIPLE_DOCS` error reads `the file holds more than one document; keep one`, not yaml's developer hint. All syntax errors are listed, not only the first. When there are syntax errors the schema does not run. A throw from `doc.toJS()` (an alias to a missing anchor) gives `hydraloop.yaml: <its message>`. `doc.warnings` (an unknown tag) become warnings in the same line form.

**The whole file.** Empty or only comments (null): `hydraloop.yaml: the file is empty`. Not a map (a list, a number, text): `hydraloop.yaml: must be a map of keys, not <kind>`.

**Schema issues.** The path is written with dots, and a list index in brackets: `limits.daily`, `checks[1]`, `notify.channel`. A key that is not a plain word (`^[A-Za-z0-9_-]+$`) is written as a JSON string in brackets: `models.effort["a.b c"]`, `models.effort["  "]`, `x["a\nb"]`. So a key with a dot, a space or a line break never looks like a deeper path and never splits a line. The same path form is used in the warnings. Kinds in plain words: string is "text", number "a number", int "a whole number", boolean "true or false", array "a list", object and record "a map of keys", null "empty".

Before the issue code, look at the input at the issue path. Undefined: `<path> is required`. Null: the empty line (below). This holds whatever the code is, because zod reports a missing or null enum key (`after_merge.wait_for`, `notify.channel`) as `invalid_value`, not `invalid_type`.

The empty line is `<path> is empty; give it <kind>`, and adds ` or remove the line` only when the key may be left out. That is read from the schema: the field's `_zod.optin` is `"optional"` for optional, default and prefault keys. To find the field, walk the schema along the issue path (an object's shape, a list's element, a record's value, the union branch picked below). So `limits:` gives `limits is empty; give it keys or remove the line`, and `owner:` gives `owner is empty; give it text`. "give it keys" stands for "give it a map of keys".

Then per issue code:

| zod issue | line |
| --- | --- |
| `invalid_type`, a whole number expected, a number found (1.5) | `<path> must be a whole number` |
| `invalid_type`, other | `<path> must be <kind>, not <found kind>` |
| `invalid_value` | `<path> must be one of: a, b, c` |
| `invalid_key` (a bad key in a record) | `<path> is a key that <inner phrase>`, the inner phrase from its first inner issue by the same table (`models.effort["  "] is a key that must be one line of text`) |
| `invalid_format` (our regex messages) | `<path> <message>` (our messages already read "must be ...") |
| `too_small` / `too_big` on a number | `<path> must be <n> or more` / `<n> or less` (exclusive bounds: "more than", "less than") |
| `invalid_union` | see below |
| anything else | `<path>: <zod message>` |

The found kind comes from the input value at the issue path, so the line says what was there. A number that is not finite is named by its YAML form: `.inf`, `-.inf` or `.nan` (`limits.daily: .inf` gives `limits.daily must be a number, not .inf`).

**Unions.** zod gives one issue at the union path, with each branch's issues. First, the undefined and null checks above run at the union path too. The kind in the empty line is "keys" when a branch is an object or a record, else `<kind 1> or <kind 2>`: `run.timeout:` gives `run.timeout is empty; give it a whole number or text or remove the line`. So `notify:` with no value is an empty block, as note 3 on #22 asks. Otherwise pick one branch:
1. a branch with no issue at its own root (the value had the right shape, a field inside it is wrong), else
2. a branch whose root issue is not `invalid_type` (the value had the right kind, the wrong content), or is an `invalid_type` that expects `int` where a finite number was found (`run.timeout: 1.5` gives `run.timeout must be a whole number`), else
3. none: write `<path> must be <kind of branch 1> or <kind of branch 2>, not <found kind>` (`runbook: true` gives `runbook must be text or a number, not true or false`).
Then write that branch's issues with the union path in front, using the same table (a nested union recurses). So `notify: { channel: email }` gives `notify.channel must be one of: agent-push, ntfy, telegram, none`; `run.timeout: 1h30m` gives `run.timeout must be a duration such as 60s, 30m or 2h`; `run.timeout: 0` gives `run.timeout must be 1 or more`.

The issues keep zod's order. The same line twice is written once.

**The thrown error.** `ConfigError` with all lines. Its message is the lines joined with "; ", so D-009's one-line output reads well. HL-203 prints `lines` one per line.

## Warnings

After the schema passes, walk the parsed data (not the config, which holds defaults):
- each top-level key not in `REPO_CONFIG_KEYS`: `hydraloop.yaml: unknown key <key>; it is kept but not used`;
- for each block in `BLOCK_KEYS` whose value is a map (notify only in its block form), each key not in its list: `hydraloop.yaml: unknown key <block>.<key>; it is kept but not used`.
Keys deeper than one block level (inside `models.advisor`, `models.escalate`) are not checked; the records `models.effort` and `models.roles` hold free keys by design. Order: the order of `Object.keys` on the parsed data (the file order, except that JavaScript puts number-like keys first).

Warnings come back only from a file that passes. A file that fails throws; its unknown keys are not reported then.

## What changes for other modules

- `src/core/index.ts` re-exports the two new files.
- `errors.ts` does not change. `ConfigError` is a subclass, so `toHydraError` passes it through and the CLI prints code 20.
- No new dependency.

## Options

1. **Lines in the message only, joined with "\n".** D-009 would print them as one run-on line with spaces. Rejected.
2. **Return a result object (`ok` / `errors`) and never throw.** The issue asks for a throw, and every CLI command already maps a `HydraError` to its exit code. Rejected.
3. **`ConfigError` subclass with `lines`, message joined with "; ".** One-line output stays readable, and HL-203 gets the list. **Picked.**

For the union branch: always taking the last branch (the block form) would give "notify must be a map of keys" for `notify: email`, which hides the allowed names. The three-step pick above handles every union in the schema (notify, the durations, `models.advisor`, `after_merge.done_when`, `runbook`).

## Risks

- zod's issue fields (`errors` on unions, `values`, `minimum`, `inclusive`) are zod 4 internals in the public type `z.core.$ZodIssue`. The pin `~4.6.7` (D-011) holds them; the tests catch a change.
- An alias loop (`a: &x [*x]`) gives a circular value under an unknown key. The loader keeps it (D-012). Printing it as JSON is HL-203's problem.

## Changes in the build

Son approved the design above as is. The build differs from it in three small ways:

- `issueLines` takes an optional 4th argument, `schema` (the repo schema by default). It tells a key that may be left out from a required one, so HL-205 can pass its own schema.
- In zod 4.6.7, `_zod.optin` is `"optional"` for optional keys and `"defaulted"` for default and prefault keys. The code checks that it is set at all.
- `warnings` holds the YAML warnings (an unknown tag) first, then the unknown keys in file order.
