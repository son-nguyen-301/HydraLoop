#!/usr/bin/env node
// The hydraloop bin.
import { defaultRegistry } from "./commands.js";
import { runCli } from "./run.js";
import { readVersion } from "./version.js";

// readVersion is passed as a function, so a broken package.json fails inside
// runCli with one stderr line and a mapped exit code, not a stack trace.
process.exitCode = await runCli(process.argv.slice(2), {
  registry: defaultRegistry(),
  version: readVersion,
  io: {
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
  },
});
