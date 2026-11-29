// Acceptance tests for HL-210 items 1 and 2: the round trip of every kind (the
// issue's proof) and the exact text writeMarker gives. The cases come from
// issue #32, and from .hydraloop/specs/HL-210/spec.md and design.md ("The
// text", "Round trip").
//
// The kinds and their fields are written out here by hand. They are never read
// from the code.
import { describe, expect, it } from "vitest";
import { parseMarkers, writeMarker } from "../../../src/core/markers/index.js";
import type { MarkerInput } from "../../../src/core/markers/index.js";
import type { MarkerKind } from "../../../src/core/markers/kinds.js";

/** The 14 kinds of HL-209, in the order of LOOP.md section 0. */
const KINDS = [
  "claim",
  "investigated",
  "design-approved",
  "spec-approved",
  "plan-approved",
  "tests-approved",
  "built",
  "proved",
  "review",
  "fixed",
  "needs-ask",
  "parked",
  "landed",
  "verify-failed",
] as const;

/** The kinds with no own fields. */
const NO_OWN_FIELDS = [
  "claim",
  "investigated",
  "design-approved",
  "spec-approved",
  "plan-approved",
  "tests-approved",
  "built",
  "proved",
  "verify-failed",
] as const;

const RUN = "20261130-0412-a3f9";
const AT = "2026-11-30T04:12:00Z";

/** Every field of each kind, in table order: run, at, then the own fields. */
const FULL: { [K in MarkerKind]: MarkerInput<K> } = {
  claim: { run: RUN, at: AT },
  investigated: { run: RUN, at: AT },
  "design-approved": { run: RUN, at: AT },
  "spec-approved": { run: RUN, at: AT },
  "plan-approved": { run: RUN, at: AT },
  "tests-approved": { run: RUN, at: AT },
  built: { run: RUN, at: AT },
  proved: { run: RUN, at: AT },
  review: { run: RUN, at: AT, round: 2, stage: "spec" },
  fixed: { run: RUN, at: AT, round: 3 },
  "needs-ask": { run: RUN, at: AT, who: "owner", for: "merge" },
  parked: { run: RUN, at: AT, approver: "son-nguyen-301" },
  landed: { run: RUN, at: AT, pr: 412, decisions: ["D-017", "D-018"] },
  "verify-failed": { run: RUN, at: AT },
};

/** Only the required fields of each kind, in table order. Optional fields are left out, not set to undefined. */
const MIN: { [K in MarkerKind]: MarkerInput<K> } = {
  claim: { run: RUN, at: AT },
  investigated: { run: RUN, at: AT },
  "design-approved": { run: RUN, at: AT },
  "spec-approved": { run: RUN, at: AT },
  "plan-approved": { run: RUN, at: AT },
  "tests-approved": { run: RUN, at: AT },
  built: { run: RUN, at: AT },
  proved: { run: RUN, at: AT },
  review: { run: RUN, at: AT, round: 1 },
  fixed: { run: RUN, at: AT, round: 1 },
  "needs-ask": { run: RUN, at: AT, who: "approver" },
  parked: { run: RUN, at: AT, approver: "a" },
  landed: { run: RUN, at: AT, pr: 1 },
  "verify-failed": { run: RUN, at: AT },
};

/** The text of FULL[kind], written out by hand. */
const FULL_TEXT: Record<MarkerKind, string> = {
  claim: `<!-- hydraloop:claim run=${RUN} at=${AT} -->`,
  investigated: `<!-- hydraloop:investigated run=${RUN} at=${AT} -->`,
  "design-approved": `<!-- hydraloop:design-approved run=${RUN} at=${AT} -->`,
  "spec-approved": `<!-- hydraloop:spec-approved run=${RUN} at=${AT} -->`,
  "plan-approved": `<!-- hydraloop:plan-approved run=${RUN} at=${AT} -->`,
  "tests-approved": `<!-- hydraloop:tests-approved run=${RUN} at=${AT} -->`,
  built: `<!-- hydraloop:built run=${RUN} at=${AT} -->`,
  proved: `<!-- hydraloop:proved run=${RUN} at=${AT} -->`,
  review: `<!-- hydraloop:review run=${RUN} at=${AT} round=2 stage=spec -->`,
  fixed: `<!-- hydraloop:fixed run=${RUN} at=${AT} round=3 -->`,
  "needs-ask": `<!-- hydraloop:needs-ask run=${RUN} at=${AT} who=owner for=merge -->`,
  parked: `<!-- hydraloop:parked run=${RUN} at=${AT} approver=son-nguyen-301 -->`,
  landed: `<!-- hydraloop:landed run=${RUN} at=${AT} pr=412 decisions=D-017,D-018 -->`,
  "verify-failed": `<!-- hydraloop:verify-failed run=${RUN} at=${AT} -->`,
};

/** The text of MIN[kind] for the kinds with own fields. */
const MIN_TEXT: Partial<Record<MarkerKind, string>> = {
  review: `<!-- hydraloop:review run=${RUN} at=${AT} round=1 -->`,
  fixed: `<!-- hydraloop:fixed run=${RUN} at=${AT} round=1 -->`,
  "needs-ask": `<!-- hydraloop:needs-ask run=${RUN} at=${AT} who=approver -->`,
  parked: `<!-- hydraloop:parked run=${RUN} at=${AT} approver=a -->`,
  landed: `<!-- hydraloop:landed run=${RUN} at=${AT} pr=1 -->`,
};

/** writeMarker with loose types, for a generic loop over kinds. */
const write = writeMarker as unknown as (kind: string, fields: unknown) => string;

/** parseMarkers with a loose result type, so a test can read any key. */
function parse(text: string): Record<string, unknown>[] {
  return parseMarkers(text) as unknown as Record<string, unknown>[];
}

/** The marker kind plus fields, keys in the order the parser gives them (kind, run, at, own fields). */
function expected(kind: string, fields: object): Record<string, unknown> {
  return { kind, ...fields };
}

/** Checks one parsed marker: deep equal, and the same keys in the same order (so a left-out key is absent). */
function expectMarker(actual: Record<string, unknown> | undefined, want: Record<string, unknown>): void {
  expect(actual).toBeDefined();
  expect(Object.keys(actual ?? {})).toEqual(Object.keys(want));
  expect(actual).toEqual(want);
}

/** Text around a marker. Each one holds the marker once, as `M`. */
const AROUND: readonly (readonly [string, (m: string) => string])[] = [
  ["text before and after on the same line", (m) => `Claimed this task. ${m} Thanks.`],
  ["no space between the text and the marker", (m) => `before${m}after`],
  ["text on other lines", (m) => `Line one.\n\n${m}\n\nLine two.`],
  ["CRLF line ends", (m) => `Line one.\r\n${m}\r\nLine two.`],
  ["Markdown around it", (m) => `## Round 1\n\n- [x] spec\n\n\`code\` ${m}\n\n> quote --> here`],
  ["other HTML comments around it", (m) => `<!-- note -->\n${m}\n<!-- planning:id=HL-210 -->`],
  ["an HTML comment on the same line", (m) => `<!-- a -->${m}<!-- b -->`],
  [
    "an HTML comment that names hydraloop: but is not a marker",
    (m) => `<!-- see hydraloop:claim in the docs -->\n${m}\n<!-- hydraloop -->`,
  ],
  ["a lone --> before it", (m) => `a --> b\n${m}`],
];

describe("item 1: round trip of every kind", () => {
  it("covers the 14 kinds", () => {
    expect(Object.keys(FULL)).toEqual([...KINDS]);
    expect(Object.keys(MIN)).toEqual([...KINDS]);
  });

  it.each(KINDS)("%s: every field round-trips", (kind) => {
    const fields = FULL[kind];
    const result = parse(write(kind, fields));
    expect(result).toHaveLength(1);
    expectMarker(result[0], expected(kind, fields));
  });

  it.each(KINDS)("%s: only the required fields round-trip", (kind) => {
    const fields = MIN[kind];
    const result = parse(write(kind, fields));
    expect(result).toHaveLength(1);
    expectMarker(result[0], expected(kind, fields));
  });

  it.each([
    ["review", { run: RUN, at: AT, round: 2, stage: undefined }, "stage"],
    ["needs-ask", { run: RUN, at: AT, who: "owner", for: undefined }, "for"],
    ["landed", { run: RUN, at: AT, pr: 7, decisions: undefined }, "decisions"],
  ] as const)("%s: an optional field set to undefined is left out", (kind, fields, key) => {
    const text = write(kind, fields);
    expect(text).not.toContain(`${key}=`);
    const result = parse(text);
    expect(result).toHaveLength(1);
    const marker = result[0] ?? {};
    expect(Object.hasOwn(marker, key)).toBe(false);
    expect(key in marker).toBe(false);
    const want: Record<string, unknown> = { kind, ...fields };
    delete want[key];
    expectMarker(marker, want);
  });

  it("keeps at with milliseconds as it was written", () => {
    const at = "2026-11-30T04:12:00.123Z";
    expectMarker(parse(writeMarker("claim", { run: RUN, at }))[0], { kind: "claim", run: RUN, at });
  });

  it("gives the decisions back in the order they were written", () => {
    const fields = { run: RUN, at: AT, pr: 9, decisions: ["D-120", "D-003", "D-000045"] };
    expectMarker(parse(writeMarker("landed", fields))[0], { kind: "landed", ...fields });
  });

  it.each(KINDS)("%s: a parsed marker writes back to the same text", (kind) => {
    const text = write(kind, FULL[kind]);
    const [marker] = parse(text);
    expect(write(kind, marker)).toBe(text);
  });

  describe.each(AROUND)("with %s", (_name, wrap) => {
    it.each(KINDS)("%s: every field round-trips", (kind) => {
      const fields = FULL[kind];
      const result = parse(wrap(write(kind, fields)));
      expect(result).toHaveLength(1);
      expectMarker(result[0], expected(kind, fields));
    });

    it.each(KINDS)("%s: only the required fields round-trip", (kind) => {
      const fields = MIN[kind];
      const result = parse(wrap(write(kind, fields)));
      expect(result).toHaveLength(1);
      expectMarker(result[0], expected(kind, fields));
    });
  });

  it("finds all 14 kinds in one body, in text order, with text between them", () => {
    const body = KINDS.map((kind, i) => `Step ${i}: ${write(kind, FULL[kind])} done.`).join("\n");
    const result = parse(body);
    expect(result.map((marker) => marker["kind"])).toEqual([...KINDS]);
    KINDS.forEach((kind, i) => expectMarker(result[i], expected(kind, FULL[kind])));
  });
});

describe("item 2: the text", () => {
  it("gives the design's example exactly", () => {
    expect(writeMarker("review", { run: RUN, at: AT, round: 2, stage: "spec" })).toBe(
      "<!-- hydraloop:review run=20261130-0412-a3f9 at=2026-11-30T04:12:00Z round=2 stage=spec -->",
    );
  });

  it.each(KINDS)("%s: every field gives the exact text", (kind) => {
    expect(write(kind, FULL[kind])).toBe(FULL_TEXT[kind]);
  });

  it.each(Object.entries(MIN_TEXT))("%s: only the required fields give the exact text", (kind, text) => {
    expect(write(kind, MIN[kind as MarkerKind])).toBe(text);
  });

  it.each(NO_OWN_FIELDS)("%s: run and at only", (kind) => {
    expect(write(kind, { run: "x", at: AT })).toBe(`<!-- hydraloop:${kind} run=x at=${AT} -->`);
  });

  it("writes run, at, then the own fields in table order, whatever the input order", () => {
    expect(writeMarker("review", { stage: "plan", round: 4, at: AT, run: RUN })).toBe(
      `<!-- hydraloop:review run=${RUN} at=${AT} round=4 stage=plan -->`,
    );
    expect(writeMarker("needs-ask", { for: "question", who: "approver", at: AT, run: RUN })).toBe(
      `<!-- hydraloop:needs-ask run=${RUN} at=${AT} who=approver for=question -->`,
    );
    expect(writeMarker("landed", { decisions: ["D-001"], pr: 5, at: AT, run: RUN })).toBe(
      `<!-- hydraloop:landed run=${RUN} at=${AT} pr=5 decisions=D-001 -->`,
    );
  });

  it("leaves out an optional field that holds undefined", () => {
    expect(writeMarker("review", { run: RUN, at: AT, round: 2, stage: undefined })).toBe(
      `<!-- hydraloop:review run=${RUN} at=${AT} round=2 -->`,
    );
    expect(writeMarker("needs-ask", { run: RUN, at: AT, who: "owner", for: undefined })).toBe(
      `<!-- hydraloop:needs-ask run=${RUN} at=${AT} who=owner -->`,
    );
    expect(writeMarker("landed", { run: RUN, at: AT, pr: 3, decisions: undefined })).toBe(
      `<!-- hydraloop:landed run=${RUN} at=${AT} pr=3 -->`,
    );
  });

  it("writes one line with one space between parts", () => {
    for (const kind of KINDS) {
      const text = write(kind, FULL[kind]);
      expect(text).not.toMatch(/[\r\n\u2028\u2029]/);
      expect(text).not.toMatch(/ {2}/);
      expect(text.startsWith(`<!-- hydraloop:${kind} run=`)).toBe(true);
      expect(text.endsWith(" -->")).toBe(true);
    }
  });

  it("writes a count in decimal", () => {
    expect(writeMarker("fixed", { run: RUN, at: AT, round: 1000000 })).toBe(
      `<!-- hydraloop:fixed run=${RUN} at=${AT} round=1000000 -->`,
    );
    expect(writeMarker("landed", { run: RUN, at: AT, pr: Number.MAX_SAFE_INTEGER })).toBe(
      `<!-- hydraloop:landed run=${RUN} at=${AT} pr=9007199254740991 -->`,
    );
  });
});
