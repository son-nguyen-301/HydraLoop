// Builds the commander program from a registry and runs it on an argument list.
// Kept apart from main.ts so tests can call it with a fake stdout and stderr.
import { Command as Program, CommanderError } from "commander";
import type { CommandResult, GlobalOptions, Registry } from "./registry.js";

/** Where the CLI writes. */
export interface CliIo {
  stdout(text: string): void;
  stderr(text: string): void;
}

export interface RunOptions {
  registry: Registry;
  version: string;
  io: CliIo;
}

function toGlobal(values: Record<string, unknown>): GlobalOptions {
  const global: GlobalOptions = {
    json: values.json === true,
    verbose: values.verbose === true,
  };
  if (typeof values.repo === "string") {
    global.repo = values.repo;
  }
  return global;
}

/**
 * Runs the CLI on argv (the user arguments only, without node and the script)
 * and returns the exit code: 0 on success, 1 on any failure.
 * The output and the codes are a stop-gap until HL-106.
 */
export async function runCli(argv: string[], options: RunOptions): Promise<number> {
  const { registry, version, io } = options;
  let result: CommandResult | undefined;
  let json = false;

  const program = new Program("hydraloop");
  program
    .exitOverride()
    .configureOutput({ writeOut: io.stdout, writeErr: io.stderr })
    .configureHelp({ showGlobalOptions: true })
    .version(version)
    .option("--json", "print the result as one JSON line")
    .option("--repo <owner/name>", "the GitHub repo to act on")
    .option("--verbose", "print more detail");

  for (const command of registry.list()) {
    const sub = program.command(command.name).description(command.summary);
    for (const option of command.options ?? []) {
      sub.option(option.flags, option.description, option.default);
    }
    sub.action(async (opts: Record<string, unknown>, cmd: Program) => {
      const global = toGlobal(cmd.optsWithGlobals());
      json = global.json;
      result = await command.handler({ options: opts, global });
    });
  }

  try {
    await program.parseAsync(argv, { from: "user" });
  } catch (err) {
    if (err instanceof CommanderError) {
      // Commander has already written its help, version or error text.
      return err.exitCode;
    }
    const message = err instanceof Error ? err.message : String(err);
    io.stderr(`hydraloop: ${message}\n`);
    return 1;
  }

  if (result === undefined) {
    io.stderr("hydraloop: no command ran\n");
    return 1;
  }
  if (!result.ok) {
    io.stderr(`${result.text}\n`);
    return 1;
  }
  io.stdout(json ? `${JSON.stringify(result)}\n` : `${result.text}\n`);
  return 0;
}
