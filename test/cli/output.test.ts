// Acceptance tests for HL-106 item 1: printResult prints the same result as text
// or as one JSON line, ok results on stdout and failed ones on stderr. Also checks
// the error line that formatError and printError build (the format item 3 relies on).
import { afterEach, describe, expect, it, vi } from "vitest";
import * as cli from "../../src/cli/index.js";
import { formatError, formatResult, printError, printResult } from "../../src/cli/output.js";
import type { CliIo } from "../../src/cli/output.js";
import type { CommandResult } from "../../src/cli/registry.js";
import { HydraError } from "../../src/core/errors.js";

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

function print(result: CommandResult, json: boolean): FakeIo {
  const io = fakeIo();
  printResult(result, { json, io });
  return io;
}

// True when text is exactly one line: it ends with a new line and has no other.
function isOneLine(text: string): boolean {
  return text.endsWith("\n") && !text.slice(0, -1).includes("\n");
}

describe("item 1: an ok result", () => {
  const result: CommandResult = { ok: true, text: "3 tasks ready", data: { ready: 3, ids: ["HL-1", "HL-2"] } };

  it("prints its text and a new line on stdout", () => {
    const io = print(result, false);

    expect(io.out).toBe("3 tasks ready\n");
    expect(io.err).toBe("");
  });

  it("with json prints one JSON line on stdout, with data kept", () => {
    const io = print(result, true);

    expect(io.out).toBe('{"ok":true,"text":"3 tasks ready","data":{"ready":3,"ids":["HL-1","HL-2"]}}\n');
    expect(io.err).toBe("");
    expect(JSON.parse(io.out)).toEqual(result);
  });

  it("text and JSON print the same result", () => {
    const text = print(result, false).out;
    const json = JSON.parse(print(result, true).out) as CommandResult;

    expect(text).toBe(`${json.text}\n`);
    expect(json.ok).toBe(true);
    expect(json.data).toEqual(result.data);
  });

  it("with json and no data leaves data out", () => {
    const io = print({ ok: true, text: "done" }, true);

    expect(io.out).toBe('{"ok":true,"text":"done"}\n');
    expect(Object.keys(JSON.parse(io.out) as object)).toEqual(["ok", "text"]);
  });

  it("with json and data set to undefined leaves data out", () => {
    const io = print({ ok: true, text: "done", data: undefined }, true);

    expect(io.out).toBe('{"ok":true,"text":"done"}\n');
  });

  it("with json keeps ok, text and data in that order, whatever order the result has", () => {
    const io = print({ data: { n: 1 }, text: "t", ok: true }, true);

    expect(io.out).toBe('{"ok":true,"text":"t","data":{"n":1}}\n');
  });

  it("text with new lines stays as it is in text, and is still one line in JSON", () => {
    const multi: CommandResult = { ok: true, text: "line one\nline two", data: { lines: 2 } };

    expect(print(multi, false).out).toBe("line one\nline two\n");
    const json = print(multi, true).out;
    expect(isOneLine(json)).toBe(true);
    expect(JSON.parse(json)).toEqual(multi);
  });
});

describe("item 1: a failed result", () => {
  const failed: CommandResult = { ok: false, text: "nope did not work", data: { tried: 2 } };

  it("prints its text and a new line on stderr, nothing on stdout", () => {
    const io = print(failed, false);

    expect(io.err).toBe("nope did not work\n");
    expect(io.out).toBe("");
  });

  it("with json prints one JSON line on stderr, with data kept, nothing on stdout", () => {
    const io = print(failed, true);

    expect(io.err).toBe('{"ok":false,"text":"nope did not work","data":{"tried":2}}\n');
    expect(io.out).toBe("");
  });

  it("with json and no data leaves data out", () => {
    const io = print({ ok: false, text: "nope" }, true);

    expect(io.err).toBe('{"ok":false,"text":"nope"}\n');
    expect(io.out).toBe("");
  });
});

describe("item 1: formatResult", () => {
  const cases: ReadonlyArray<{ result: CommandResult; json: boolean }> = [
    { result: { ok: true, text: "a", data: { x: 1 } }, json: false },
    { result: { ok: true, text: "a", data: { x: 1 } }, json: true },
    { result: { ok: false, text: "b" }, json: false },
    { result: { ok: false, text: "b" }, json: true },
  ];
  for (const { result, json } of cases) {
    it(`gives the same text printResult writes (ok ${result.ok}, json ${json})`, () => {
      const io = print(result, json);
      const written = result.ok ? io.out : io.err;

      expect(formatResult(result, { json })).toBe(written);
    });
  }
});

describe("item 1: printResult with no io", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes an ok result to process.stdout and a failed one to process.stderr", () => {
    const out: string[] = [];
    const err: string[] = [];
    vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
      out.push(String(chunk));
      return true;
    });
    vi.spyOn(process.stderr, "write").mockImplementation((chunk: string | Uint8Array) => {
      err.push(String(chunk));
      return true;
    });

    printResult({ ok: true, text: "to stdout" }, { json: false });
    printResult({ ok: false, text: "to stderr" }, { json: false });
    vi.restoreAllMocks();

    expect(out.join("")).toBe("to stdout\n");
    expect(err.join("")).toBe("to stderr\n");
  });
});

describe("the error line", () => {
  it("text is hydraloop: <CODE>: <message> and a new line", () => {
    const err = new HydraError("LOCK_HELD", "another run holds the lock");

    expect(formatError(err, { json: false })).toBe("hydraloop: LOCK_HELD: another run holds the lock\n");
  });

  it("json is one line with ok false, the message, the code and the exit code", () => {
    const err = new HydraError("GITHUB_ERROR", "GitHub said 502");

    expect(formatError(err, { json: true })).toBe(
      '{"ok":false,"text":"GitHub said 502","data":{"code":"GITHUB_ERROR","exitCode":21}}\n',
    );
  });

  it("text turns new lines in the message into spaces", () => {
    const err = new HydraError("CONFIG_INVALID", "bad config\nline 3: no repo");

    expect(formatError(err, { json: false })).toBe("hydraloop: CONFIG_INVALID: bad config line 3: no repo\n");
  });

  it("json stays one line when the message has new lines", () => {
    const line = formatError(new HydraError("INTERNAL", "a\nb\nc"), { json: true });

    expect(isOneLine(line)).toBe(true);
    const parsed = JSON.parse(line) as { ok: unknown; data: { code: unknown; exitCode: unknown } };
    expect(parsed.ok).toBe(false);
    expect(parsed.data).toEqual({ code: "INTERNAL", exitCode: 22 });
  });

  for (const json of [false, true]) {
    it(`printError always writes to stderr (json ${json})`, () => {
      const io = fakeIo();
      const err = new HydraError("NOTHING_READY", "no task is ready");
      printError(err, { json, io });

      expect(io.out).toBe("");
      expect(io.err).toBe(formatError(err, { json }));
      expect(isOneLine(io.err)).toBe(true);
    });
  }

  it("the cli index exports printResult and printError", () => {
    expect(cli.printResult).toBe(printResult);
    expect(cli.printError).toBe(printError);
  });
});
