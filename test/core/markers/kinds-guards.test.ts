// Guards in src/core/markers/kinds.ts that the approved tests do not cover:
// the table has no prototype, and markerFields rejects a value that is not a kind
// with a fixed message. Added in review round 1 of HL-209.
import { describe, expect, it } from "vitest";
import { MARKER_TABLE, markerFields, type MarkerKind } from "../../../src/core/markers/kinds.js";

const NOT_KINDS: readonly (readonly [string, unknown])[] = [
  ["the string stop", "stop"],
  ["the string __proto__", "__proto__"],
  ["the string toString", "toString"],
  ["the string constructor", "constructor"],
  ["an empty string", ""],
  ["a 10,000-character string", "x".repeat(10_000)],
  ["a number", 1],
  ["a BigInt", 10n],
  ["null", null],
  ["undefined", undefined],
  ["an empty object", {}],
  ["a symbol", Symbol("claim")],
];

describe("MARKER_TABLE has no prototype", () => {
  it("gives undefined for prototype keys", () => {
    const table = MARKER_TABLE as unknown as Record<string, unknown>;
    for (const key of ["__proto__", "toString", "constructor", "hasOwnProperty", "valueOf"]) {
      expect(table[key]).toBeUndefined();
      expect(key in MARKER_TABLE).toBe(false);
    }
    expect(Object.getPrototypeOf(MARKER_TABLE)).toBeNull();
  });
});

describe("markerFields with a value that is not a kind", () => {
  it.each(NOT_KINDS)("throws for %s", (_label, value) => {
    expect(() => markerFields(value as MarkerKind)).toThrow(new TypeError("not a marker kind"));
  });

  it("throws for a cyclic object with the same message", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(() => markerFields(cyclic as unknown as MarkerKind)).toThrow(new TypeError("not a marker kind"));
  });

  it("never echoes the value in the message", () => {
    const long = "y".repeat(5_000);
    expect(() => markerFields(long as MarkerKind)).toThrow(/^not a marker kind$/);
  });
});
