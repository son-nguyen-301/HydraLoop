// Acceptance tests for HL-106 item 2: the error codes, the exit code table,
// HydraError and toHydraError.
import { describe, expect, it } from "vitest";
import * as core from "../../src/core/index.js";
import {
  ERROR_CODES,
  EXIT_CODES,
  EXIT_OK,
  HydraError,
  exitCodeFor,
  isExpectedStop,
  toHydraError,
} from "../../src/core/errors.js";
import type { ErrorCode } from "../../src/core/errors.js";

type Kind = "expected stop" | "error";

// The table in spec.md, written out here and not read from the code under test.
const TABLE: ReadonlyArray<{ code: ErrorCode; exit: number; kind: Kind }> = [
  { code: "LOCK_HELD", exit: 10, kind: "expected stop" },
  { code: "NOTHING_READY", exit: 11, kind: "expected stop" },
  { code: "LIMIT_HIT", exit: 12, kind: "expected stop" },
  { code: "PAUSED", exit: 13, kind: "expected stop" },
  { code: "CONFIG_INVALID", exit: 20, kind: "error" },
  { code: "GITHUB_ERROR", exit: 21, kind: "error" },
  { code: "INTERNAL", exit: 22, kind: "error" },
  { code: "USAGE", exit: 23, kind: "error" },
];

describe("item 2: the exit code table", () => {
  it("has the 8 codes of the spec table, in table order", () => {
    expect([...ERROR_CODES]).toEqual(TABLE.map((row) => row.code));
  });

  it("EXIT_CODES has exactly the 8 codes", () => {
    expect(Object.keys(EXIT_CODES).sort()).toEqual(TABLE.map((row) => row.code).sort());
  });

  it("ok is 0", () => {
    expect(EXIT_OK).toBe(0);
  });

  for (const row of TABLE) {
    it(`${row.code} maps to ${row.exit} (${row.kind})`, () => {
      expect(EXIT_CODES[row.code]).toBe(row.exit);
      expect(exitCodeFor(row.code)).toBe(row.exit);
      expect(new HydraError(row.code, "x").exitCode).toBe(row.exit);
      expect(isExpectedStop(row.code)).toBe(row.kind === "expected stop");
    });
  }

  it("stops are 10 to 19 and errors are 20 or more", () => {
    for (const code of ERROR_CODES) {
      const exit = exitCodeFor(code);
      if (isExpectedStop(code)) {
        expect(exit).toBeGreaterThanOrEqual(10);
        expect(exit).toBeLessThanOrEqual(19);
      } else {
        expect(exit).toBeGreaterThanOrEqual(20);
      }
    }
  });

  it("no two codes share an exit code, and none is 0", () => {
    const exits = ERROR_CODES.map((code) => exitCodeFor(code));
    expect(new Set(exits).size).toBe(exits.length);
    expect(exits).not.toContain(0);
  });

  it("every exit code fits in a process exit status (1 to 255)", () => {
    for (const code of ERROR_CODES) {
      const exit = exitCodeFor(code);
      expect(Number.isInteger(exit)).toBe(true);
      expect(exit).toBeGreaterThan(0);
      expect(exit).toBeLessThanOrEqual(255);
    }
  });
});

describe("item 2: HydraError", () => {
  it("keeps its code and message and is an Error", () => {
    const err = new HydraError("LOCK_HELD", "another run holds the lock");

    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(HydraError);
    expect(err.code).toBe("LOCK_HELD");
    expect(err.message).toBe("another run holds the lock");
    expect(err.name).toBe("HydraError");
    expect(err.exitCode).toBe(10);
  });

  it("keeps a cause when one is given", () => {
    const cause = new Error("socket hang up");
    const err = new HydraError("GITHUB_ERROR", "GitHub did not answer", { cause });

    expect(err.cause).toBe(cause);
    expect(err.code).toBe("GITHUB_ERROR");
  });

  it("can be thrown and caught as an Error", () => {
    let caught: unknown;
    try {
      throw new HydraError("PAUSED", "the loop is paused");
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(Error);
    expect((caught as HydraError).code).toBe("PAUSED");
  });

  it("the core index exports the same HydraError and toHydraError", () => {
    expect(core.HydraError).toBe(HydraError);
    expect(core.toHydraError).toBe(toHydraError);
  });
});

describe("item 2: toHydraError", () => {
  it("gives back a HydraError as it is", () => {
    const err = new HydraError("NOTHING_READY", "no task is ready");
    expect(toHydraError(err)).toBe(err);
  });

  it("keeps the code of every HydraError", () => {
    for (const code of ERROR_CODES) {
      const err = new HydraError(code, `with ${code}`);
      const got = toHydraError(err);
      expect(got.code).toBe(code);
      expect(got.message).toBe(`with ${code}`);
    }
  });

  it("turns a plain Error into INTERNAL with its message and the error as cause", () => {
    const plain = new Error("boom went wrong");
    const got = toHydraError(plain);

    expect(got).toBeInstanceOf(HydraError);
    expect(got.code).toBe("INTERNAL");
    expect(got.exitCode).toBe(22);
    expect(got.message).toBe("boom went wrong");
    expect(got.cause).toBe(plain);
  });

  it("turns an Error subclass into INTERNAL with its message", () => {
    const got = toHydraError(new TypeError("x is not a function"));

    expect(got.code).toBe("INTERNAL");
    expect(got.message).toBe("x is not a function");
  });

  const values: ReadonlyArray<{ label: string; value: unknown; message: string }> = [
    { label: "a string", value: "just a string", message: "just a string" },
    { label: "a number", value: 42, message: "42" },
    { label: "undefined", value: undefined, message: "undefined" },
    { label: "null", value: null, message: "null" },
    { label: "a plain object", value: { a: 1 }, message: "[object Object]" },
  ];
  for (const { label, value, message } of values) {
    it(`turns ${label} into INTERNAL with String(value) as the message`, () => {
      const got = toHydraError(value);

      expect(got).toBeInstanceOf(HydraError);
      expect(got.code).toBe("INTERNAL");
      expect(got.message).toBe(message);
    });
  }
});
