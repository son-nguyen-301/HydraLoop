// Acceptance tests for HL-210 item 5: encodeMarkerValue, its round trip through
// splitMarkerFields, and a marker that holds such a value. The cases come from
// .hydraloop/specs/HL-210/spec.md and design.md ("Quoting and escaping").
import { describe, expect, it } from "vitest";
import { encodeMarkerValue, parseMarkers, splitMarkerFields } from "../../../src/core/markers/index.js";

/** encodeMarkerValue with a loose type, so a test can pass a value that is not text. */
const encode = encodeMarkerValue as unknown as (value: unknown) => string;

/** Hard strings: each must round-trip and never hold < or > once encoded. */
const HARD: readonly (readonly [string, string])[] = [
  ["the empty string", ""],
  ["one space", " "],
  ["spaces inside", "a b  c"],
  ["spaces at both ends", "  a  "],
  ["a double quote", 'a"b'],
  ["only a double quote", '"'],
  ["a backslash", "a\\b"],
  ["a backslash then n", "\\n"],
  ["a backslash then u", "\\u003c"],
  ["a backslash at the end", "a\\"],
  ["an HTML comment start", "<!--"],
  ["an HTML comment end", "-->"],
  ["the other HTML comment end", "--!>"],
  ["a whole marker", "<!-- hydraloop:claim run=x -->"],
  ["a line feed", "a\nb"],
  ["a carriage return", "a\rb"],
  ["CRLF", "a\r\nb"],
  ["a tab", "a\tb"],
  ["U+0000", "a\u0000b"],
  ["U+0001", "\u0001"],
  ["U+001B", "\u001b"],
  ["U+001F", "\u001f"],
  ["U+007F", "\u007f"],
  ["U+0080", "\u0080"],
  ["U+00A0", "a\u00a0b"],
  ["U+2028", "a\u2028b"],
  ["U+2029", "a\u2029b"],
  ["U+FEFF", "\ufeff"],
  ["an emoji", "ship it \u{1F680}"],
  ["a lone surrogate", "\ud800"],
  ["non-Latin text", "Tiếng Việt 日本語 العربية"],
  ["an equals sign", "a=b"],
  ["key=value text", 'run=x at="y"'],
  ["a single quote", "it's"],
  ["a reason line", "Tests fail: 2 of 10 (see log)."],
  ["a path with spaces", "docs/my file.md"],
];

describe("item 5: encodeMarkerValue gives a plain token as is", () => {
  it.each([
    "a",
    "abc",
    "ABC",
    "0",
    "-",
    "20261130-0412-a3f9",
    "2026-11-30T04:12:00Z",
    "2026-11-30T04:12:00.123Z",
    "D-017,D-018",
    "son-nguyen-301",
    "docs/a_b.md",
    "user@host",
    "a+b",
    "a.b_c:d@e+f,g/h-i",
    "--",
  ])("%s", (value) => {
    expect(encodeMarkerValue(value)).toBe(value);
  });
});

describe("item 5: encodeMarkerValue quotes everything else", () => {
  it.each([
    ["", '""'],
    [" ", '" "'],
    ["a b", '"a b"'],
    ['a"b', '"a\\"b"'],
    ["a\\b", '"a\\\\b"'],
    ["a\nb", '"a\\nb"'],
    ["a\rb", '"a\\rb"'],
    ["a\tb", '"a\\tb"'],
    ["<", '"\\u003c"'],
    [">", '"\\u003e"'],
    ["<!--", '"\\u003c!--"'],
    ["-->", '"--\\u003e"'],
    ["--!>", '"--!\\u003e"'],
    ["\u0000", '"\\u0000"'],
    ["\u0001", '"\\u0001"'],
    ["\u000b", '"\\u000b"'],
    ["\u000c", '"\\u000c"'],
    ["\u001b", '"\\u001b"'],
    ["\u001f", '"\\u001f"'],
    ["\u007f", '"\\u007f"'],
    ["\u2028", '"\\u2028"'],
    ["\u2029", '"\\u2029"'],
    ["\u0080", '"\u0080"'],
    ["é", '"é"'],
    ["日本", '"日本"'],
    ["\u{1F680}", '"\u{1F680}"'],
    ["=", '"="'],
    ["a=b", '"a=b"'],
    ["'", "\"'\""],
    ["!", '"!"'],
    ["#", '"#"'],
    ["a&b", '"a&b"'],
  ])("%j gives %s", (value, encoded) => {
    expect(encodeMarkerValue(value)).toBe(encoded);
  });

  it("uses lower-case hex in \\u escapes", () => {
    expect(encodeMarkerValue("\u001a\u001b\u001c\u001d\u001e\u001f")).toBe('"\\u001a\\u001b\\u001c\\u001d\\u001e\\u001f"');
  });

  it.each([
    ["a number", 1],
    ["null", null],
    ["undefined", undefined],
    ["an object", {}],
    ["an array", ["a"]],
    ["a String object", new String("a")],
    ["a symbol", Symbol("a")],
    ["a BigInt", 1n],
  ] as const)("%s throws TypeError(marker value must be text)", (_name, value) => {
    let error: unknown;
    try {
      encode(value);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(TypeError);
    expect((error as Error).message).toBe("marker value must be text");
  });
});

describe("item 5: every hard string round-trips through splitMarkerFields", () => {
  it.each(HARD)("%s", (_name, value) => {
    const encoded = encodeMarkerValue(value);
    expect(encoded).not.toMatch(/[<>]/);
    expect(encoded).not.toContain("<!--");
    expect(encoded).not.toContain("-->");
    expect(encoded).not.toContain("--!>");
    const map = splitMarkerFields("v=" + encoded);
    expect(map).not.toBeNull();
    expect(map?.get("v")).toBe(value);
    expect(map?.size).toBe(1);
  });

  it("every single UTF-16 code unit round-trips and never encodes to < or >", () => {
    const plain = /^[A-Za-z0-9._:@+,/-]$/;
    for (let code = 0; code <= 0xffff; code += 1) {
      const value = String.fromCharCode(code);
      const encoded = encodeMarkerValue(value);
      if (/[<>]/.test(encoded)) {
        throw new Error(`U+${code.toString(16)} encodes with < or >`);
      }
      if (plain.test(value) !== (encoded === value)) {
        throw new Error(`U+${code.toString(16)} is bare when it should be quoted, or the other way`);
      }
      if (splitMarkerFields("v=" + encoded)?.get("v") !== value) {
        throw new Error(`U+${code.toString(16)} does not round-trip`);
      }
    }
  });

  it("all hard strings round-trip together in one fields text", () => {
    const text = HARD.map(([, value], i) => `k${i}=${encodeMarkerValue(value)}`).join(" ");
    const map = splitMarkerFields(text);
    expect(map).not.toBeNull();
    HARD.forEach(([, value], i) => expect(map?.get(`k${i}`)).toBe(value));
  });
});

describe("item 5: a marker that holds a hard value still parses", () => {
  it.each(HARD)("%s, under a test-only key after a valid run", (_name, value) => {
    const marker = `<!-- hydraloop:claim run=x probe=${encodeMarkerValue(value)} at=2026-11-30T04:12:00Z -->`;
    const lines: string[] = [];
    const result = parseMarkers(`before ${marker} after\n<!-- hydraloop:built run=y -->`, {
      debug: (line) => lines.push(line),
    });
    expect(result).toEqual([
      { kind: "claim", run: "x", at: "2026-11-30T04:12:00Z" },
      { kind: "built", run: "y" },
    ]);
    expect(lines).toEqual(["marker key ignored: claim probe"]);
  });
});
