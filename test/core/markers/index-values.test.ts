// Acceptance tests for HL-210 item 3: the value rules, one per field type, the
// same on write and on read. The cases come from .hydraloop/specs/HL-210/spec.md
// and design.md ("Values", "Empty values").
//
// On write a bad value throws TypeError("<kind> marker field <field> is not
// valid"). On read a bad value drops the field with the debug line
// "marker field dropped: <kind> <field> is not valid", or skips the marker for
// run with "marker skipped: <kind> has no valid run".
import { describe, expect, it } from "vitest";
import { parseMarkers, writeMarker } from "../../../src/core/markers/index.js";

const RUN = "20261130-0412-a3f9";
const AT = "2026-11-30T04:12:00Z";

/** writeMarker with loose types, so a test can pass any value. */
const write = writeMarker as unknown as (kind: string, fields: unknown) => string;

/** parseMarkers with a loose result type, and the debug lines it gave. */
function parseWithLines(text: string): { markers: Record<string, unknown>[]; lines: string[] } {
  const lines: string[] = [];
  const markers = parseMarkers(text, { debug: (line) => lines.push(line) }) as unknown as Record<string, unknown>[];
  return { markers, lines };
}

/** A target field: the kind, the field, and the other fields that make a valid marker. */
interface Target {
  kind: string;
  field: string;
  base: Record<string, unknown>;
}

const RUN_FIELD: Target = { kind: "claim", field: "run", base: { at: AT } };
const AT_FIELD: Target = { kind: "claim", field: "at", base: { run: RUN } };
const ROUND: Target = { kind: "review", field: "round", base: { run: RUN, at: AT } };
const FIXED_ROUND: Target = { kind: "fixed", field: "round", base: { run: RUN, at: AT } };
const PR: Target = { kind: "landed", field: "pr", base: { run: RUN, at: AT } };
const STAGE: Target = { kind: "review", field: "stage", base: { run: RUN, at: AT, round: 1 } };
const WHO: Target = { kind: "needs-ask", field: "who", base: { run: RUN, at: AT } };
const FOR: Target = { kind: "needs-ask", field: "for", base: { run: RUN, at: AT, who: "owner" } };
const APPROVER: Target = { kind: "parked", field: "approver", base: { run: RUN, at: AT } };
const DECISIONS: Target = { kind: "landed", field: "decisions", base: { run: RUN, at: AT, pr: 1 } };

/** Rows for it.each: each with a name, so the test title shows the kind and field. */
function rows<T>(list: readonly (readonly [Target, T])[]): { name: string; target: Target; value: T }[] {
  return list.map(([target, value]) => ({ name: `${target.kind} ${target.field}`, target, value }));
}

/** Writes the target with value, and checks the value comes back from parseMarkers. */
function expectWriteOk(target: Target, value: unknown): void {
  const fields = { ...target.base, [target.field]: value };
  const text = write(target.kind, fields);
  const { markers, lines } = parseWithLines(text);
  expect(lines).toEqual([]);
  expect(markers).toHaveLength(1);
  expect(markers[0]?.[target.field]).toEqual(value);
}

/** Writing the target with value throws the fixed "is not valid" TypeError. */
function expectWriteBad(target: Target, value: unknown): void {
  const fields = { ...target.base, [target.field]: value };
  expect(() => write(target.kind, fields)).toThrow(
    new TypeError(`${target.kind} marker field ${target.field} is not valid`),
  );
}

/** The text of a marker of the target kind with run=RUN and the field as `text`. */
function markerText(target: Target, text: string): string {
  if (target.field === "run") {
    return `<!-- hydraloop:${target.kind} run=${text} -->`;
  }
  return `<!-- hydraloop:${target.kind} run=${RUN} ${target.field}=${text} -->`;
}

/** Reading the field text gives the value, with no debug line. */
function expectReadOk(target: Target, text: string, value: unknown): void {
  const { markers, lines } = parseWithLines(markerText(target, text));
  expect(lines).toEqual([]);
  expect(markers).toHaveLength(1);
  expect(markers[0]?.[target.field]).toEqual(value);
}

/** Reading bad field text drops the field (the marker stays), or skips the marker for run. */
function expectReadBad(target: Target, text: string): void {
  const { markers, lines } = parseWithLines(markerText(target, text));
  if (target.field === "run") {
    expect(markers).toEqual([]);
    expect(lines).toEqual([`marker skipped: ${target.kind} has no valid run`]);
    return;
  }
  expect(markers).toEqual([{ kind: target.kind, run: RUN }]);
  expect(Object.keys(markers[0] ?? {})).toEqual(["kind", "run"]);
  expect(lines).toEqual([`marker field dropped: ${target.kind} ${target.field} is not valid`]);
}

describe("item 3: run", () => {
  const good = [
    ["the LOOP format", "20261129-0958-a566"],
    ["the story format", "20261130-ab12"],
    ["one letter", "x"],
    ["one digit", "7"],
    ["upper case", "ABC"],
    ["dots, underscores and dashes after the first character", "a.b_c-d"],
    ["64 characters", "a".repeat(64)],
  ] as const;
  const bad = [
    ["empty", ""],
    ["65 characters", "a".repeat(65)],
    ["a leading -", "-abc"],
    ["a leading .", ".abc"],
    ["a leading _", "_abc"],
    ["a space", "a b"],
    ["a /", "a/b"],
    ["a :", "a:b"],
    ["an @", "a@b"],
    ["a non-Latin letter", "é1"],
  ] as const;

  it.each(good)("%s passes on write", (_name, value) => expectWriteOk(RUN_FIELD, value));
  it.each(bad)("%s throws on write", (_name, value) => expectWriteBad(RUN_FIELD, value));
  it.each([
    ["a number", 20261130],
    ["null", null],
    ["an array", ["x"]],
  ] as const)("%s throws on write", (_name, value) => expectWriteBad(RUN_FIELD, value));

  it.each(good)("%s passes on read", (_name, value) => expectReadOk(RUN_FIELD, value, value));
  it.each([
    ["empty", "run="],
    ["empty in quotes", 'run=""'],
    ["65 characters", `run=${"a".repeat(65)}`],
    ["a leading -", "run=-abc"],
    ["a leading .", "run=.abc"],
    ["a leading _", "run=_abc"],
    ["a space", 'run="a b"'],
    ["a /", "run=a/b"],
    ["a :", "run=a:b"],
  ] as const)("%s skips the marker on read", (_name, text) => {
    const { markers, lines } = parseWithLines(`<!-- hydraloop:claim ${text} at=${AT} -->`);
    expect(markers).toEqual([]);
    expect(lines).toEqual(["marker skipped: claim has no valid run"]);
  });

  it("takes a quoted run that meets the rule", () => {
    expectReadOk(RUN_FIELD, `"${RUN}"`, RUN);
  });
});

describe("item 3: time", () => {
  const good = [
    ["seconds", "2026-11-30T04:12:00Z"],
    ["milliseconds", "2026-11-30T04:12:00.123Z"],
    ["zero milliseconds", "2026-11-30T04:12:00.000Z"],
    ["a leap day", "2028-02-29T00:00:00Z"],
    ["the last moment of a year", "2026-12-31T23:59:59.999Z"],
    ["the epoch", "1970-01-01T00:00:00Z"],
  ] as const;
  const bad = [
    ["no Z", "2026-11-30T04:12:00"],
    ["an offset", "2026-11-30T04:12:00+00:00"],
    ["a +01:00 offset", "2026-11-30T05:12:00+01:00"],
    ["February 30", "2026-02-30T00:00:00Z"],
    ["February 29 in a common year", "2026-02-29T00:00:00Z"],
    ["month 13", "2026-13-01T00:00:00Z"],
    ["day 0", "2026-11-00T00:00:00Z"],
    ["hour 24", "2026-11-30T24:00:00Z"],
    ["minute 60", "2026-11-30T04:60:00Z"],
    ["second 60", "2026-11-30T23:59:60Z"],
    ["one millisecond digit", "2026-11-30T04:12:00.1Z"],
    ["six fraction digits", "2026-11-30T04:12:00.123456Z"],
    ["lower case t and z", "2026-11-30t04:12:00z"],
    ["a space for T", "2026-11-30 04:12:00Z"],
    ["no seconds", "2026-11-30T04:12Z"],
    ["a date only", "2026-11-30"],
    ["epoch milliseconds", "1764475920000"],
    ["empty", ""],
  ] as const;

  it.each(good)("%s passes on write", (_name, value) => expectWriteOk(AT_FIELD, value));
  it.each(bad)("%s throws on write", (_name, value) => expectWriteBad(AT_FIELD, value));
  it.each([
    ["a Date", new Date(AT)],
    ["a number", Date.parse(AT)],
    ["null", null],
  ] as const)("%s throws on write", (_name, value) => expectWriteBad(AT_FIELD, value));

  it.each(good)("%s passes on read", (_name, value) => expectReadOk(AT_FIELD, value, value));
  it.each(bad.filter(([, value]) => !value.includes(" ")))("%s is dropped on read", (_name, value) =>
    expectReadBad(AT_FIELD, value),
  );
  it("a space for T is dropped on read (quoted)", () => expectReadBad(AT_FIELD, '"2026-11-30 04:12:00Z"'));
  it("empty in quotes is dropped on read", () => expectReadBad(AT_FIELD, '""'));
});

describe("item 3: count", () => {
  const targets = [
    ["review round", ROUND],
    ["fixed round", FIXED_ROUND],
    ["landed pr", PR],
  ] as const;

  describe.each(targets)("%s", (_name, target) => {
    it.each([
      ["1", 1],
      ["2", 2],
      ["1000", 1000],
      ["MAX_SAFE_INTEGER", Number.MAX_SAFE_INTEGER],
    ] as const)("%s passes on write", (_label, value) => expectWriteOk(target, value));

    it.each([
      ["0", 0],
      ["-0", -0],
      ["-1", -1],
      ["1.5", 1.5],
      ['the string "3"', "3"],
      ["NaN", Number.NaN],
      ["Infinity", Number.POSITIVE_INFINITY],
      ["-Infinity", Number.NEGATIVE_INFINITY],
      ["above MAX_SAFE_INTEGER", Number.MAX_SAFE_INTEGER + 1],
      ["1e21", 1e21],
      ["a BigInt", 3n],
      ["true", true],
      ["null", null],
    ] as const)("%s throws on write", (_label, value) => expectWriteBad(target, value));

    it.each([
      ["1", 1],
      ["42", 42],
      ["9007199254740991", Number.MAX_SAFE_INTEGER],
    ] as const)("%s passes on read as a number", (text, value) => expectReadOk(target, text, value));

    it.each([
      "0",
      "-1",
      "1.5",
      "01",
      "+1",
      "1e3",
      "0x10",
      "9007199254740992",
      "99999999999999999999",
      "abc",
      "",
      '""',
      '" 1"',
      '"1 "',
    ])("%s is dropped on read", (text) => expectReadBad(target, text));
  });

  it("reads a quoted count", () => {
    expectReadOk(ROUND, '"3"', 3);
  });
});

describe("item 3: choice", () => {
  it.each(
    rows([
      [STAGE, "design"],
      [STAGE, "spec"],
      [STAGE, "plan"],
      [STAGE, "tests"],
      [WHO, "owner"],
      [WHO, "approver"],
      [FOR, "question"],
      [FOR, "merge"],
    ] as const),
  )("$name: $value passes on write and read", ({ target, value }) => {
    expectWriteOk(target, value);
    expectReadOk(target, value, value);
  });

  it.each(
    rows([
      [STAGE, "Spec"],
      [STAGE, "SPEC"],
      [STAGE, "code"],
      [STAGE, " spec"],
      [STAGE, "spec "],
      [STAGE, ""],
      [STAGE, "constructor"],
      [STAGE, "toString"],
      [STAGE, "__proto__"],
      [WHO, "Owner"],
      [WHO, "owners"],
      [WHO, "maintainer"],
      [FOR, "Merge"],
      [FOR, "ask"],
    ] as const),
  )("$name: $value throws on write", ({ target, value }) => expectWriteBad(target, value));

  it.each(
    rows<unknown>([
      [STAGE, 1],
      [STAGE, null],
      [STAGE, ["spec"]],
      [WHO, true],
    ]),
  )("$name: the value $value throws on write", ({ target, value }) => expectWriteBad(target, value));

  it.each(
    rows([
      [STAGE, "Spec"],
      [STAGE, "SPEC"],
      [STAGE, "code"],
      [STAGE, '"spec "'],
      [STAGE, ""],
      [STAGE, '""'],
      [STAGE, "constructor"],
      [WHO, "Owner"],
      [WHO, "maintainer"],
      [FOR, "Merge"],
    ] as const),
  )("$name: $value is dropped on read", ({ target, value }) => expectReadBad(target, value));
});

describe("item 3: login", () => {
  const good = [
    ["a login with dashes", "son-nguyen-301"],
    ["one letter", "a"],
    ["upper case and a digit", "A1"],
    ["a leading digit", "0abc"],
    ["39 characters", "a".repeat(39)],
  ] as const;
  const bad = [
    ["40 characters", "a".repeat(40)],
    ["a leading -", "-abc"],
    ["an _", "a_b"],
    ["a .", "a.b"],
    ["an @", "@son"],
    ["a space", "a b"],
    ["empty", ""],
  ] as const;

  it.each(good)("%s passes on write", (_name, value) => expectWriteOk(APPROVER, value));
  it.each(bad)("%s throws on write", (_name, value) => expectWriteBad(APPROVER, value));
  it("a number throws on write", () => expectWriteBad(APPROVER, 301));

  it.each(good)("%s passes on read", (_name, value) => expectReadOk(APPROVER, value, value));
  it.each([
    ["40 characters", "a".repeat(40)],
    ["a leading -", "-abc"],
    ["an _", "a_b"],
    ["a .", "a.b"],
    ["an @", "@son"],
    ["a space", '"a b"'],
    ["empty", ""],
  ] as const)("%s is dropped on read", (_name, text) => expectReadBad(APPROVER, text));
});

describe("item 3: decisions", () => {
  it.each([
    ["one item", ["D-001"]],
    ["two items", ["D-017", "D-018"]],
    ["three digits", ["D-000"]],
    ["six digits", ["D-123456"]],
    ["items in any order", ["D-200", "D-100"]],
  ] as const)("%s passes on write", (_name, value) => expectWriteOk(DECISIONS, [...value]));

  it("a frozen array passes on write", () => {
    expectWriteOk(DECISIONS, Object.freeze(["D-001", "D-002"]));
  });

  it.each([
    ["an empty array", []],
    ["D-1", ["D-1"]],
    ["D-12", ["D-12"]],
    ["seven digits", ["D-1234567"]],
    ["a repeat", ["D-001", "D-001"]],
    ["an empty item", [""]],
    ["lower case", ["d-001"]],
    ["a trailing space", ["D-001 "]],
    ["an item with a comma", ["D-001,D-002"]],
    ["an item that is not text", [1]],
    ["a string, not an array", "D-001"],
    ["null", null],
  ] as const)("%s throws on write", (_name, value) => expectWriteBad(DECISIONS, value));

  it.each([
    ["one item", "D-001", ["D-001"]],
    ["two items", "D-017,D-018", ["D-017", "D-018"]],
    ["two items in quotes", '"D-017,D-018"', ["D-017", "D-018"]],
    ["six digits", "D-123456", ["D-123456"]],
  ] as const)("%s passes on read", (_name, text, value) => expectReadOk(DECISIONS, text, [...value]));

  it.each([
    ["empty", ""],
    ["empty in quotes", '""'],
    ["D-1", "D-1"],
    ["seven digits", "D-1234567"],
    ["a repeat", "D-001,D-001"],
    ["an empty item in the middle", "D-001,,D-002"],
    ["an empty first item", ",D-001"],
    ["an empty last item", "D-001,"],
    ["a space after the comma", '"D-001, D-002"'],
    ["lower case", "d-001"],
  ] as const)("%s is dropped on read", (_name, text) => expectReadBad(DECISIONS, text));
});

describe("item 3: the empty string throws on write for every type", () => {
  it.each([RUN_FIELD, AT_FIELD, STAGE, WHO, APPROVER])("$kind $field", (target) => expectWriteBad(target, ""));
});
