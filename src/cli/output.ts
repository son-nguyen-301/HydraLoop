// How the CLI prints a result or an error: plain text, or one JSON line with --json.
import type { HydraError } from "../core/errors.js";
import type { CommandResult } from "./registry.js";

/** Where the CLI writes. */
export interface CliIo {
  stdout(text: string): void;
  stderr(text: string): void;
}

export interface OutputOptions {
  json: boolean;
  /** Defaults to process.stdout and process.stderr. */
  io?: CliIo;
}

const processIo: CliIo = {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
};

/** The result as text and a new line, or as one JSON line. */
export function formatResult(result: CommandResult, options: { json: boolean }): string {
  if (!options.json) {
    return `${result.text}\n`;
  }
  const body: CommandResult = { ok: result.ok, text: result.text };
  if (result.data !== undefined) {
    body.data = result.data;
  }
  return `${JSON.stringify(body)}\n`;
}

/** Prints a result: to stdout when ok, else to stderr. */
export function printResult(result: CommandResult, options: OutputOptions): void {
  const io = options.io ?? processIo;
  const text = formatResult(result, options);
  if (result.ok) {
    io.stdout(text);
  } else {
    io.stderr(text);
  }
}

/** The error as one line: "hydraloop: CODE: message", or one JSON line. */
export function formatError(error: HydraError, options: { json: boolean }): string {
  if (options.json) {
    const body = {
      ok: false,
      text: error.message,
      data: { code: error.code, exitCode: error.exitCode },
    };
    return `${JSON.stringify(body)}\n`;
  }
  const message = error.message.replace(/\s*[\r\n]+\s*/g, " ").trim();
  return `hydraloop: ${error.code}: ${message}\n`;
}

/** Prints an error on stderr. */
export function printError(error: HydraError, options: OutputOptions): void {
  (options.io ?? processIo).stderr(formatError(error, options));
}
