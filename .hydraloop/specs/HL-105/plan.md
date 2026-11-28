# Plan: HL-105

Builds `spec.md`. Commander 14.0.3 behaviour below was checked in this run with a scratch script against the installed package.

## Files

| File | Change |
| --- | --- |
| `package.json` | Add `"bin": { "hydraloop": "dist/cli/main.js" }` and `"dependencies": { "commander": "~14.0.3" }`. |
| `package-lock.json` | Updated by `npx -y npm@11 install commander@~14.0.3 --save --save-prefix='~'`. npm 10.9 also works, but it drops the `libc` fields npm 11 wrote for the optional native packages. Then check a plain `npm ci`. |
| `src/cli/registry.ts` | New. Types and the `Registry` class. |
| `src/cli/run.ts` | New. `runCli`. |
| `src/cli/version.ts` | New. `readVersion()` and the `version` command. |
| `src/cli/commands.ts` | New. `defaultRegistry()`: a registry with every built-in command (only `version` now). |
| `src/cli/main.ts` | New. Bin entry with the shebang. |
| `src/cli/index.ts` | Re-export the public CLI parts (`registry.ts`, `run.ts`, `commands.ts`) in place of `export {}`. |
| `test/cli/registry.test.ts` and other `test/cli/*.test.ts` | New. Written by the tester. |

`version.ts`, `commands.ts` and the `index.ts` re-exports are support files for the parts the spec names (the `version` stub, the default registry `main.ts` uses). They add no behaviour beyond the spec.

## Interfaces

```ts
// src/cli/registry.ts
export interface GlobalOptions { json: boolean; verbose: boolean; repo?: string }
export interface OptionSpec {
  flags: string;              // commander flag syntax, e.g. "--limit <n>" or "--dry-run"
  description: string;
  default?: string | boolean;
}
export interface CommandResult { ok: boolean; text: string; data?: unknown }
export interface CommandContext {
  options: Record<string, unknown>; // the command's own options, as commander parsed them
  global: GlobalOptions;
}
export interface Command {
  name: string;
  summary: string;
  options?: OptionSpec[];
  handler(ctx: CommandContext): CommandResult | Promise<CommandResult>;
}
export class Registry {
  register(command: Command): this;   // throws Error on a duplicate name
  get(name: string): Command | undefined;
  list(): Command[];                  // in registration order
}

// src/cli/run.ts
export interface CliIo { stdout(text: string): void; stderr(text: string): void }
export interface RunOptions { registry: Registry; version: string; io: CliIo }
export function runCli(argv: string[], options: RunOptions): Promise<number>; // the exit code
```

`argv` is the user arguments only (`process.argv.slice(2)`); `runCli` parses with `{ from: "user" }`.

## Steps

1. Commander is already installed (commits b6fa790 and 43bcd78). Add `bin` to `package.json`. Relative imports use `.js` extensions (`./registry.js`), as NodeNext needs.
2. `registry.ts`: the types above. `Registry` keeps a `Map<string, Command>`; `register` throws `Error("command already registered: <name>")` on a duplicate.
3. `run.ts`, `runCli`:
   - Import commander as `import { Command as Program, CommanderError } from "commander"`, so its class does not clash with the registry's `Command` type.
   - Make a fresh `new Program("hydraloop")` on each call (no shared state between test cases).
   - `exitOverride()` so commander throws a `CommanderError` in place of calling `process.exit`.
   - `configureOutput({ writeOut: io.stdout, writeErr: io.stderr })`, and `configureHelp({ showGlobalOptions: true })` so `<cmd> --help` also lists the global options.
   - `.version(version)` (gives `-V, --version`), `.option("--json", ...)`, `.option("--repo <owner/name>", ...)`, `.option("--verbose", ...)`. Commander reads program options before and after the command name by default.
   - For each command in `registry.list()`: `program.command(name).description(summary)`, each `OptionSpec` as `.option(flags, description, default)`, and an action `async (opts, cmd) => { result = await handler({ options: opts, global: toGlobal(cmd.optsWithGlobals()) }) }`. `toGlobal` gives `json: v.json === true`, `verbose: v.verbose === true`, and `repo` only when it is a string.
   - `await program.parseAsync(argv, { from: "user" })` inside `try`.
   - Catch `CommanderError`: return `err.exitCode`. Commander has already written its output. This one rule covers `--help`, `-h`, `help` and `help <cmd>` (stdout, 0), `--version` and `-V` (stdout, 0), bare `hydraloop` (help on stderr, 1) and parse errors (stderr, 1).
   - Any other thrown value: write `hydraloop: <message>\n` to stderr, where the message is `err.message` for an `Error` and `String(err)` otherwise. Return 1.
   - If `parseAsync` resolves and no handler ran (`result` is still undefined), write `hydraloop: no command ran\n` to stderr and return 1.
   - After a handler: `ok: true` writes `JSON.stringify(result) + "\n"` with `--json`, else `text + "\n"`, to stdout, return 0. `ok: false` writes its `text + "\n"` to stderr, with or without `--json` (spec.md), and returns 1.
4. `version.ts`: `readVersion()` reads `new URL("../../package.json", import.meta.url)` with `readFileSync` and `JSON.parse`, checks that `version` is a string (it throws `Error("package.json has no version")` if not), and returns it. The path works from both `src/cli/` (tests) and `dist/cli/` (the bin). The `version` command (summary "Print the HydraLoop version") returns `{ ok: true, text: v, data: { version: v } }`.
5. `commands.ts`: `defaultRegistry()` returns a new `Registry` with `version` registered.
6. `main.ts`: first line `#!/usr/bin/env node` (tsc keeps it). Body: `process.exitCode = await runCli(process.argv.slice(2), { registry: defaultRegistry(), version: readVersion(), io: { stdout: (t) => process.stdout.write(t), stderr: (t) => process.stderr.write(t) } })`. Top-level await is fine with `module: NodeNext` and ES2022. `readVersion()` runs before `runCli`, so a broken `package.json` gives a stack trace, not the `hydraloop: <message>` line. Accepted: HL-106 owns the error output.
7. `index.ts`: re-exports.
8. Run the approved tests until they pass, then every check, then the proofs.

## Tests to add (the tester writes them)

- `test/cli/registry.test.ts`: items 1, 2, 7 (a fake command with an option; global options before and after; defaults; duplicate name; order).
- `test/cli/run.test.ts`: items 3, 4, 5, 6 (help, version flags, the `version` command with and without `--json`, unknown command, throwing handler, `ok: false`). Uses a fake `CliIo` that collects text. Item 3 uses a fake registry with at least two commands. Items 4 and 5 use the real `defaultRegistry()` and `readVersion()`, and compare with the `version` field read from `package.json` in the test. Also: `help` exits 0.
- A proof script `.hydraloop/specs/HL-105/proofs.sh` for items 8 to 11 (build, `node dist/cli/main.js`, the `node -p` and `head -1` checks, the `npm install -g --prefix` run, the checks). It writes each item's output to `.hydraloop/specs/HL-105/evidence/<n>-<proof>.txt` (LOOP.md section 12).

No test spawns a real external service. Item 10 installs from the local folder into a temp prefix; npm links the folder and needs no registry.

## Risks

- `--version` and a command named `version` share a word. Commander keeps them apart: the flag is a program option, the command is a subcommand. Checked in the scratch script.
- A command option with the same name as a global option would clash. No command does that now. Not handled here.
- Commander 14 errors on extra arguments by default (`commander.excessArguments`), so `version extra` exits 1. That is the wanted behaviour.
- The exec bit: `tsc` writes `dist/cli/main.js` as 0644. npm sets the bit when it links a bin, so `npm install` users get a working `hydraloop`. `node dist/cli/main.js` does not need it.
