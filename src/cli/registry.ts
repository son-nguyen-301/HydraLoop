// The command registry. Each command is a name, a summary, its options and a
// handler that returns one result object. The CLI builds its parser from it.

/** Options every command takes. */
export interface GlobalOptions {
  json: boolean;
  verbose: boolean;
  repo?: string;
}

/** One command option, in commander flag syntax: "--limit <n>" or "--dry-run". */
export interface OptionSpec {
  flags: string;
  description: string;
  default?: string | boolean;
}

/** What a handler returns. HL-106 prints it; until then run.ts does. */
export interface CommandResult {
  ok: boolean;
  text: string;
  data?: unknown;
}

/** What a handler gets. */
export interface CommandContext {
  /** The command's own options, as commander parsed them. */
  options: Record<string, unknown>;
  global: GlobalOptions;
}

export interface Command {
  name: string;
  summary: string;
  options?: OptionSpec[];
  handler(ctx: CommandContext): CommandResult | Promise<CommandResult>;
}

/** Holds commands by name, in the order they were registered. */
export class Registry {
  private readonly commands = new Map<string, Command>();

  register(command: Command): this {
    if (this.commands.has(command.name)) {
      throw new Error(`command already registered: ${command.name}`);
    }
    this.commands.set(command.name, command);
    return this;
  }

  get(name: string): Command | undefined {
    return this.commands.get(name);
  }

  list(): Command[] {
    return [...this.commands.values()];
  }
}
