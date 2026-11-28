// Acceptance tests for HL-105 items 3, 4, 5 and 6: help, the version flag,
// the version command and failures, run through runCli with a fake CliIo.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { defaultRegistry } from "../../src/cli/commands.js";
import { Registry } from "../../src/cli/registry.js";
import type { Command } from "../../src/cli/registry.js";
import { runCli } from "../../src/cli/run.js";
import type { CliIo } from "../../src/cli/run.js";
import { readVersion } from "../../src/cli/version.js";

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

// The version field of package.json, read here and not through the code under test.
const pkg: unknown = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
const PKG_VERSION = (pkg as { version: string }).version;

interface Ran {
  code: number;
  out: string;
  err: string;
}

async function run(argv: string[], registry: Registry, version: string): Promise<Ran> {
  const io = fakeIo();
  const code = await runCli(argv, { registry, version, io });
  return { code, out: io.out, err: io.err };
}

// The real CLI: the default registry and the real version.
function runReal(argv: string[]): Promise<Ran> {
  return run(argv, defaultRegistry(), readVersion());
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// True when one line of text holds the name, then later the summary.
function hasLine(text: string, name: string, summary: string): boolean {
  return new RegExp(`^\\s*${escape(name)}\\b.*${escape(summary)}`, "m").test(text);
}

describe("item 3: help", () => {
  let alphaCalls = 0;
  let betaCalls = 0;
  const alpha: Command = {
    name: "alpha",
    summary: "Show the alpha list",
    options: [{ flags: "--limit <n>", description: "How many alpha rows to show" }],
    handler() {
      alphaCalls += 1;
      return { ok: true, text: "alpha ran" };
    },
  };
  const beta: Command = {
    name: "beta",
    summary: "Run the beta step",
    handler() {
      betaCalls += 1;
      return { ok: true, text: "beta ran" };
    },
  };
  const fakeRegistry = (): Registry => new Registry().register(alpha).register(beta);

  for (const flag of ["--help", "-h"]) {
    it(`${flag} exits 0 and lists every command with its summary and the global options`, async () => {
      const { code, out } = await run([flag], fakeRegistry(), "1.2.3");

      expect(code).toBe(0);
      expect(hasLine(out, "alpha", "Show the alpha list")).toBe(true);
      expect(hasLine(out, "beta", "Run the beta step")).toBe(true);
      expect(out).toContain("--json");
      expect(out).toContain("--repo");
      expect(out).toContain("--verbose");
    });
  }

  it("<cmd> --help exits 0 and prints that command's own options", async () => {
    const { code, out } = await run(["alpha", "--help"], fakeRegistry(), "1.2.3");

    expect(code).toBe(0);
    expect(out).toContain("--limit");
    expect(out).toContain("How many alpha rows to show");
  });

  it("help exits 0 and lists every command", async () => {
    const { code, out } = await run(["help"], fakeRegistry(), "1.2.3");

    expect(code).toBe(0);
    expect(hasLine(out, "alpha", "Show the alpha list")).toBe(true);
    expect(hasLine(out, "beta", "Run the beta step")).toBe(true);
  });

  it("never runs a handler when help is asked for", async () => {
    alphaCalls = 0;
    betaCalls = 0;
    await run(["--help"], fakeRegistry(), "1.2.3");
    await run(["-h"], fakeRegistry(), "1.2.3");
    await run(["alpha", "--help"], fakeRegistry(), "1.2.3");
    await run(["help"], fakeRegistry(), "1.2.3");

    expect(alphaCalls).toBe(0);
    expect(betaCalls).toBe(0);
  });

  it("the default registry's help lists the version command", async () => {
    const { code, out } = await runReal(["--help"]);

    expect(code).toBe(0);
    expect(out).toMatch(/^\s*version\b/m);
  });
});

describe("item 4: the version flag", () => {
  it("readVersion gives the package.json version", () => {
    expect(readVersion()).toBe(PKG_VERSION);
  });

  for (const flag of ["--version", "-V"]) {
    it(`${flag} exits 0 and prints the package.json version and a new line`, async () => {
      const { code, out } = await runReal([flag]);

      expect(code).toBe(0);
      expect(out).toBe(`${PKG_VERSION}\n`);
    });
  }

  it("--version prints the version runCli is given", async () => {
    const { code, out } = await run(["--version"], new Registry(), "1.2.3-test");

    expect(code).toBe(0);
    expect(out).toBe("1.2.3-test\n");
  });
});

describe("item 5: the version command", () => {
  it("version exits 0 and prints the package.json version and a new line", async () => {
    const { code, out } = await runReal(["version"]);

    expect(code).toBe(0);
    expect(out).toBe(`${PKG_VERSION}\n`);
  });

  for (const argv of [["version", "--json"], ["--json", "version"]]) {
    it(`${argv.join(" ")} prints one JSON line with ok true and data.version`, async () => {
      const { code, out } = await runReal(argv);

      expect(code).toBe(0);
      expect(out.endsWith("\n")).toBe(true);
      const body = out.slice(0, -1);
      expect(body).not.toContain("\n");
      const parsed = JSON.parse(body) as { ok?: unknown; data?: { version?: unknown } };
      expect(parsed.ok).toBe(true);
      expect(parsed.data?.version).toBe(PKG_VERSION);
    });
  }
});

describe("item 6: failures", () => {
  const throws: Command = {
    name: "boom",
    summary: "Throw an error",
    handler() {
      throw new Error("boom went wrong");
    },
  };
  const rejects: Command = {
    name: "later",
    summary: "Reject a promise",
    async handler() {
      await Promise.resolve();
      throw new Error("later went wrong");
    },
  };
  const fails: Command = {
    name: "nope",
    summary: "Return ok false",
    handler() {
      return { ok: false, text: "nope did not work" };
    },
  };
  const fakeRegistry = (): Registry => new Registry().register(throws).register(rejects).register(fails);

  function expectFailure(ran: Ran): void {
    expect(ran.code).not.toBe(0);
    expect(ran.out).toBe("");
    expect(ran.err).not.toBe("");
  }

  it("an unknown command fails", async () => {
    expectFailure(await runReal(["no-such-command"]));
  });

  it("an unknown option fails", async () => {
    expectFailure(await runReal(["version", "--no-such-option"]));
  });

  it("a handler that throws fails and prints its message on stderr", async () => {
    const ran = await run(["boom"], fakeRegistry(), "1.2.3");
    expectFailure(ran);
    expect(ran.err).toContain("boom went wrong");
  });

  it("a handler that rejects fails and prints its message on stderr", async () => {
    const ran = await run(["later"], fakeRegistry(), "1.2.3");
    expectFailure(ran);
    expect(ran.err).toContain("later went wrong");
  });

  for (const argv of [["nope"], ["nope", "--json"]]) {
    it(`a handler that returns ok false fails (${argv.join(" ")})`, async () => {
      const ran = await run(argv, fakeRegistry(), "1.2.3");
      expectFailure(ran);
      expect(ran.err).toContain("nope did not work");
    });
  }
});
