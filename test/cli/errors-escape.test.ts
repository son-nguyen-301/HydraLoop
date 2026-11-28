// HL-106 review round 1: failures that got past the catch in runCli. Each must
// still print one line on stderr and exit with a code from the table.
import { describe, expect, it } from "vitest";
import { toHydraError } from "../../src/core/errors.js";
import { Registry } from "../../src/cli/registry.js";
import type { Command } from "../../src/cli/registry.js";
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

async function run(command: Command, argv: string[]): Promise<{ code: number; io: FakeIo }> {
  const io = fakeIo();
  const code = await runCli(argv, { registry: new Registry().register(command), version: "1.2.3", io });
  return { code, io };
}

function expectOneLine(text: string): void {
  expect(text.endsWith("\n")).toBe(true);
  expect(text.slice(0, -1)).not.toContain("\n");
}

const circular: Record<string, unknown> = {};
circular.self = circular;

describe("a result that JSON cannot hold", () => {
  for (const [label, data] of [
    ["a BigInt", { n: 1n }],
    ["a circular object", circular],
  ] as const) {
    it(`${label} in data with --json exits 22 with one JSON line on stderr`, async () => {
      const command: Command = {
        name: "odd",
        summary: "return odd data",
        handler: () => ({ ok: true, text: "fine as text", data }),
      };
      const { code, io } = await run(command, ["odd", "--json"]);

      expect(code).toBe(22);
      expect(io.out).toBe("");
      expectOneLine(io.err);
      const parsed = JSON.parse(io.err) as { ok?: unknown; data?: { code?: unknown; exitCode?: unknown } };
      expect(parsed.ok).toBe(false);
      expect(parsed.data?.code).toBe("INTERNAL");
      expect(parsed.data?.exitCode).toBe(22);
    });

    it(`${label} in data without --json prints the text and exits 0`, async () => {
      const command: Command = {
        name: "odd",
        summary: "return odd data",
        handler: () => ({ ok: true, text: "fine as text", data }),
      };
      const { code, io } = await run(command, ["odd"]);

      expect(code).toBe(0);
      expect(io.out).toBe("fine as text\n");
      expect(io.err).toBe("");
    });
  }
});

describe("a thrown value with no string form", () => {
  it("toHydraError gives INTERNAL with a fixed message", () => {
    const error = toHydraError(Object.create(null));

    expect(error.code).toBe("INTERNAL");
    expect(error.message).toBe("unknown error");
  });

  it("toHydraError gives INTERNAL with a fixed message when an Error's message getter throws", () => {
    class Bad extends Error {
      override get message(): string {
        throw new Error("getter");
      }
    }
    const error = toHydraError(new Bad());

    expect(error.code).toBe("INTERNAL");
    expect(error.message).toBe("unknown error");
  });

  it("runCli exits 22 with one stderr line when a thrown Error's message getter throws", async () => {
    class Bad extends Error {
      override get message(): string {
        throw new Error("getter");
      }
    }
    const command: Command = {
      name: "bad",
      summary: "throw an error with a broken message",
      handler() {
        throw new Bad();
      },
    };
    const { code, io } = await run(command, ["bad"]);

    expect(code).toBe(22);
    expect(io.out).toBe("");
    expect(io.err).toBe("hydraloop: INTERNAL: unknown error\n");
  });

  it("runCli exits 22 with one stderr line", async () => {
    const command: Command = {
      name: "bare",
      summary: "throw a bare object",
      handler() {
        throw Object.create(null);
      },
    };
    const { code, io } = await run(command, ["bare"]);

    expect(code).toBe(22);
    expect(io.out).toBe("");
    expectOneLine(io.err);
    expect(io.err).toBe("hydraloop: INTERNAL: unknown error\n");
  });
});
