// Acceptance tests for HL-105 items 1, 2 and 7: the registry, and how runCli
// passes parsed options to a command's handler.
import { describe, expect, it } from "vitest";
import { Registry } from "../../src/cli/registry.js";
import type { Command, CommandContext } from "../../src/cli/registry.js";
import { runCli } from "../../src/cli/run.js";
import type { CliIo } from "../../src/cli/run.js";

interface FakeIo extends CliIo {
  out: string;
  err: string;
}

function fakeIo(): FakeIo {
  const io: FakeIo = {
    out: "",
    err: "",
    stdout(text: string) {
      io.out += text;
    },
    stderr(text: string) {
      io.err += text;
    },
  };
  return io;
}

// A command that records each context it is called with.
function recorder(name: string, extra: Partial<Command> = {}): { command: Command; calls: CommandContext[] } {
  const calls: CommandContext[] = [];
  const command: Command = {
    name,
    summary: `Record the ${name} call`,
    handler(ctx) {
      calls.push(ctx);
      return { ok: true, text: `${name} ran` };
    },
    ...extra,
  };
  return { command, calls };
}

async function runOne(command: Command, argv: string[]): Promise<{ code: number; io: FakeIo }> {
  const io = fakeIo();
  const registry = new Registry().register(command);
  const code = await runCli(argv, { registry, version: "9.9.9", io });
  return { code, io };
}

describe("item 1: a registered command gets its parsed options", () => {
  it("calls the handler once with its own option and the global options", async () => {
    const { command, calls } = recorder("greet", {
      options: [{ flags: "--name <name>", description: "Who to greet" }],
    });
    const { code, io } = await runOne(command, [
      "greet",
      "--name",
      "Ann",
      "--json",
      "--repo",
      "a/b",
      "--verbose",
    ]);

    expect(code).toBe(0);
    expect(io.err).toBe("");
    expect(calls).toHaveLength(1);
    const ctx = calls[0]!;
    expect(ctx.options.name).toBe("Ann");
    expect(ctx.global.json).toBe(true);
    expect(ctx.global.repo).toBe("a/b");
    expect(ctx.global.verbose).toBe(true);
  });

  it("uses an option's default when the flag is not given", async () => {
    const { command, calls } = recorder("list", {
      options: [{ flags: "--limit <n>", description: "How many", default: "10" }],
    });
    const { code } = await runOne(command, ["list"]);

    expect(code).toBe(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.options.limit).toBe("10");
  });

  it("does not call the handler of a command that was not named", async () => {
    const first = recorder("first");
    const second = recorder("second");
    const io = fakeIo();
    const registry = new Registry().register(first.command).register(second.command);
    const code = await runCli(["second"], { registry, version: "9.9.9", io });

    expect(code).toBe(0);
    expect(first.calls).toHaveLength(0);
    expect(second.calls).toHaveLength(1);
  });
});

describe("item 2: global options before and after the command name", () => {
  const cases: Array<{ argv: string[]; want: Partial<CommandContext["global"]> }> = [
    { argv: ["--json", "version"], want: { json: true } },
    { argv: ["version", "--json"], want: { json: true } },
    { argv: ["--repo", "a/b", "version"], want: { repo: "a/b" } },
    { argv: ["version", "--repo", "a/b"], want: { repo: "a/b" } },
    { argv: ["--verbose", "version"], want: { verbose: true } },
    { argv: ["version", "--verbose"], want: { verbose: true } },
  ];

  for (const { argv, want } of cases) {
    it(`${argv.join(" ")} gives ${JSON.stringify(want)}`, async () => {
      const { command, calls } = recorder("version");
      const { code } = await runOne(command, argv);

      expect(code).toBe(0);
      expect(calls).toHaveLength(1);
      expect(calls[0]!.global).toMatchObject(want);
    });
  }

  it("with no flags, json and verbose are false and repo is not set", async () => {
    const { command, calls } = recorder("version");
    const { code } = await runOne(command, ["version"]);

    expect(code).toBe(0);
    expect(calls).toHaveLength(1);
    const global = calls[0]!.global;
    expect(global.json).toBe(false);
    expect(global.verbose).toBe(false);
    expect(global.repo).toBeUndefined();
  });

  it("does not carry options from one run to the next", async () => {
    const { command, calls } = recorder("version");
    const io = fakeIo();
    const registry = new Registry().register(command);
    await runCli(["--json", "--verbose", "--repo", "a/b", "version"], { registry, version: "9.9.9", io });
    await runCli(["version"], { registry, version: "9.9.9", io });

    expect(calls).toHaveLength(2);
    expect(calls[1]!.global.json).toBe(false);
    expect(calls[1]!.global.verbose).toBe(false);
    expect(calls[1]!.global.repo).toBeUndefined();
  });
});

describe("item 7: the registry", () => {
  it("throws when a second command has the same name", () => {
    const registry = new Registry().register(recorder("dup").command);

    expect(() => registry.register(recorder("dup").command)).toThrow();
  });

  it("keeps the first command when a duplicate is refused", () => {
    const first = recorder("dup").command;
    const registry = new Registry().register(first);
    expect(() => registry.register(recorder("dup").command)).toThrow();

    expect(registry.get("dup")).toBe(first);
    expect(registry.list()).toHaveLength(1);
  });

  it("lists commands in the order they were registered", () => {
    const registry = new Registry()
      .register(recorder("charlie").command)
      .register(recorder("alpha").command)
      .register(recorder("bravo").command);

    expect(registry.list().map((c) => c.name)).toEqual(["charlie", "alpha", "bravo"]);
  });

  it("finds a command by name, and gives undefined for an unknown name", () => {
    const bravo = recorder("bravo").command;
    const registry = new Registry().register(recorder("alpha").command).register(bravo);

    expect(registry.get("bravo")).toBe(bravo);
    expect(registry.get("nope")).toBeUndefined();
  });
});
