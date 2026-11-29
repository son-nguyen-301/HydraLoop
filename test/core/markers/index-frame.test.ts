// Acceptance tests for HL-210 item 7: the marker frame parseMarkers finds, and
// the large-body guard from plan.md "Risks". The cases come from
// .hydraloop/specs/HL-210/spec.md and design.md ("The parser").
import { describe, expect, it } from "vitest";
import { parseMarkers } from "../../../src/core/markers/index.js";

const AT = "2026-11-30T04:12:00Z";

/** parseMarkers with a loose result type, and the debug lines it gave. */
function parseWithLines(text: string): { markers: Record<string, unknown>[]; lines: string[] } {
  const lines: string[] = [];
  const markers = parseMarkers(text, { debug: (line) => lines.push(line) }) as unknown as Record<string, unknown>[];
  return { markers, lines };
}

/** parseMarkers with a loose result type. */
function parse(text: string): Record<string, unknown>[] {
  return parseMarkers(text) as unknown as Record<string, unknown>[];
}

/** A claim marker whose fields part (between the kind and "-->", end spaces included) is `length` characters. */
function claimOfLength(length: number): string {
  // " run=x probe=" + filler + " "
  const filler = "a".repeat(length - " run=x probe=".length - 1);
  const text = `<!-- hydraloop:claim run=x probe=${filler} -->`;
  expect(text.slice("<!-- hydraloop:claim".length, -"-->".length)).toHaveLength(length);
  return text;
}

describe("item 7: the frame", () => {
  it("finds several markers in text order", () => {
    const body = [
      "Start.",
      `<!-- hydraloop:claim run=a at=${AT} -->`,
      "middle",
      "<!-- hydraloop:review run=b round=1 --> and <!-- hydraloop:fixed run=c round=1 -->",
      "<!-- hydraloop:built run=d -->",
    ].join("\n");
    expect(parse(body)).toEqual([
      { kind: "claim", run: "a", at: AT },
      { kind: "review", run: "b", round: 1 },
      { kind: "fixed", run: "c", round: 1 },
      { kind: "built", run: "d" },
    ]);
  });

  it("finds the same marker twice when it is there twice", () => {
    const marker = "<!-- hydraloop:claim run=a -->";
    expect(parse(`${marker}\n${marker}`)).toEqual([
      { kind: "claim", run: "a" },
      { kind: "claim", run: "a" },
    ]);
  });

  it("takes the fields in any order (E06 writes stage= round= run=)", () => {
    expect(parse(`<!-- hydraloop:review stage=spec round=2 at=${AT} run=x -->`)).toEqual([
      { kind: "review", run: "x", at: AT, round: 2, stage: "spec" },
    ]);
    expect(parse("<!-- hydraloop:needs-ask for=merge who=owner run=x -->")).toEqual([
      { kind: "needs-ask", run: "x", who: "owner", for: "merge" },
    ]);
  });

  it("takes a marker with only run, as LOOP.md writes it today", () => {
    expect(parse("<!-- hydraloop:claim run=20261129-0958-a566 -->")).toEqual([
      { kind: "claim", run: "20261129-0958-a566" },
    ]);
  });

  it("parses <!--hydraloop:claim run=x--> with no spaces", () => {
    expect(parse("<!--hydraloop:claim run=x-->")).toEqual([{ kind: "claim", run: "x" }]);
  });

  it.each([
    ["two spaces after <!--", "<!--  hydraloop:claim run=x -->"],
    ["a tab after <!--", "<!--\thydraloop:claim run=x -->"],
    ["a line feed after <!--", "<!--\nhydraloop:claim run=x -->"],
    ["many spaces between fields", "<!-- hydraloop:claim    run=x    -->"],
    ["a tab between the kind and the fields", "<!-- hydraloop:claim\trun=x -->"],
  ])("takes %s", (_name, text) => {
    expect(parse(text)).toEqual([{ kind: "claim", run: "x" }]);
  });

  it("a marker with no --> does not hide the next good one", () => {
    expect(parse("<!-- hydraloop:claim run=a\nmore text <!-- hydraloop:claim run=b -->")).toEqual([
      { kind: "claim", run: "b" },
    ]);
    expect(parse("<!-- hydraloop:claim run=a <!-- hydraloop:built run=b -->")).toEqual([
      { kind: "built", run: "b" },
    ]);
  });

  it("a marker with no --> at the end of the body gives nothing", () => {
    expect(parse("<!-- hydraloop:claim run=a at=2026-11-30T04:12:00Z")).toEqual([]);
  });

  it("ends the fields part at the first -->", () => {
    expect(parse("<!-- hydraloop:claim run=a --> at=2026-11-30T04:12:00Z -->")).toEqual([{ kind: "claim", run: "a" }]);
  });

  it("a fields part of 1024 characters is a marker", () => {
    const { markers, lines } = parseWithLines(claimOfLength(1024));
    expect(markers).toEqual([{ kind: "claim", run: "x" }]);
    expect(lines).toEqual(["marker key ignored: claim probe"]);
  });

  it("a fields part of 1025 characters is not a marker, and the next good one is still found", () => {
    const { markers, lines } = parseWithLines(`${claimOfLength(1025)}\n<!-- hydraloop:built run=y -->`);
    expect(markers).toEqual([{ kind: "built", run: "y" }]);
    expect(lines).toEqual([]);
  });

  it("a fields part far over 1024 characters is not a marker", () => {
    expect(parse(claimOfLength(5000))).toEqual([]);
  });

  it.each([
    ["HydraLoop:", "<!-- HydraLoop:claim run=x -->"],
    ["HYDRALOOP:", "<!-- HYDRALOOP:claim run=x -->"],
    ["runner:", "<!-- runner:claim run=x -->"],
    ["no colon", "<!-- hydraloop claim run=x -->"],
    ["a space after the colon", "<!-- hydraloop: claim run=x -->"],
    ["another word before hydraloop:", "<!-- see hydraloop:claim run=x -->"],
    ["a missing ! in <!--", "<-- hydraloop:claim run=x -->"],
    ["a kind followed by a character it cannot hold", "<!-- hydraloop:claim/x run=x -->"],
    ["a kind followed by a quote", '<!-- hydraloop:claim"x" run=x -->'],
    ["no kind", "<!-- hydraloop: run=x -->"],
  ])("%s is not matched", (_name, text) => {
    const { markers, lines } = parseWithLines(text);
    expect(markers).toEqual([]);
    expect(lines).toEqual([]);
  });

  it("a kind of 64 characters is a frame (skipped as unknown); one of 65 is not a frame", () => {
    const k64 = "k".repeat(64);
    expect(parseWithLines(`<!-- hydraloop:${k64} run=x -->`)).toEqual({
      markers: [],
      lines: [`marker skipped: unknown kind ${k64}`],
    });
    expect(parseWithLines(`<!-- hydraloop:${"k".repeat(65)} run=x -->`)).toEqual({ markers: [], lines: [] });
  });

  it("text around markers, other markers and other HTML comments change nothing", () => {
    const body = [
      "<!-- planning:id=HL-210 -->",
      "Some **text** with `code` and a --> and a <!-- comment -->.",
      "<!-- hydraloop:claim run=a -->",
      "<!-- runner:claim run=old -->",
      "<!-- hydraloop:stop run=z reason=\"done\" -->",
      "<!-- hydraloop:built run=b -->",
    ].join("\n");
    expect(parse(body)).toEqual([
      { kind: "claim", run: "a" },
      { kind: "built", run: "b" },
    ]);
  });
});

describe("item 7: the large-body guard (plan.md risks)", () => {
  const SIZE = 65_536;

  /** Repeats unit until the body is exactly SIZE characters. */
  function body(unit: string): string {
    return unit.repeat(Math.ceil(SIZE / unit.length)).slice(0, SIZE);
  }

  it.each([
    ['"<!-- hydraloop:" starts', body("<!-- hydraloop:")],
    ['"<!-- hydraloop:claim " starts with no end', body("<!-- hydraloop:claim ")],
    ['"<!-- hydraloop:claim run=x " starts with no end', body("<!-- hydraloop:claim run=x ")],
    ['"<!--" starts', body("<!--")],
    ["one start, then dashes", `<!-- hydraloop:claim ${body("-")}`.slice(0, SIZE)],
    ["one start, then spaces", `<!-- hydraloop:claim ${body(" ")}`.slice(0, SIZE)],
    ["<!-- then spaces, with no hydraloop:", `<!--${body(" ")}`.slice(0, SIZE)],
    ["starts with 64-character kinds", body(`<!-- hydraloop:${"k".repeat(64)}`)],
  ])("a 65,536-character body of %s parses in under 1 second and gives []", (_name, text) => {
    expect(text).toHaveLength(SIZE);
    const start = performance.now();
    const result = parseMarkers(text);
    const took = performance.now() - start;
    expect(result).toEqual([]);
    expect(took).toBeLessThan(1000);
  });

  it("a 65,536-character body of starts still finds a good marker at the end", () => {
    const marker = "<!-- hydraloop:built run=end -->";
    const text = body("<!-- hydraloop:").slice(0, SIZE - marker.length) + marker;
    const start = performance.now();
    const result = parseMarkers(text);
    expect(performance.now() - start).toBeLessThan(1000);
    expect(result).toEqual([{ kind: "built", run: "end" }]);
  });
});
