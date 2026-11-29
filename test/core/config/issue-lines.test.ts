// Builder tests for issueLines with small schemas of their own: the paths the
// repo schema cannot reach today (upper and exclusive bounds, the fallback
// line, a passed-in schema, a nested union). The acceptance tests are in
// load-repo.test.ts.
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { issueLines } from "../../../src/core/index.js";

function lines(schema: z.ZodType, data: unknown): string[] {
  const result = schema.safeParse(data);
  if (result.success) {
    throw new Error("expected the data to fail");
  }
  return issueLines(result.error.issues, data, "a.yaml", schema);
}

describe("issueLines: number bounds", () => {
  const schema = z.object({
    most: z.number().max(5).optional(),
    under: z.number().lt(5).optional(),
    over: z.number().gt(0).optional(),
  });

  it("names an upper bound", () => {
    expect(lines(schema, { most: 6 })).toEqual(["a.yaml: most must be 5 or less"]);
  });

  it("names exclusive bounds", () => {
    expect(lines(schema, { under: 5, over: 0 })).toEqual([
      "a.yaml: under must be less than 5",
      "a.yaml: over must be more than 0",
    ]);
  });
});

describe("issueLines: codes with no plain phrase", () => {
  it("writes the path and zod's message for a text length", () => {
    const schema = z.object({ name: z.string().min(3, "is too short") });
    expect(lines(schema, { name: "ab" })).toEqual(["a.yaml: name: is too short"]);
  });

  it("writes zod's message alone at the root", () => {
    const schema = z.string().min(3, "is too short");
    expect(lines(schema, "ab")).toEqual(["a.yaml: is too short"]);
  });

  it("writes a custom issue with its path", () => {
    const schema = z.object({ a: z.string().refine((s) => s === "x", "must be x") });
    expect(lines(schema, { a: "y" })).toEqual(["a.yaml: a: must be x"]);
  });
});

describe("issueLines: empty values use the given schema", () => {
  const schema = z.object({
    need: z.string(),
    maybe: z.number().int().optional(),
    kind: z.enum(["a", "b"]).optional(),
    either: z.union([z.boolean(), z.array(z.string())]).optional(),
  });

  it("says a required key cannot be removed and an optional one can", () => {
    expect(lines(schema, { need: null, maybe: null })).toEqual([
      "a.yaml: need is empty; give it text",
      "a.yaml: maybe is empty; give it a whole number or remove the line",
    ]);
  });

  it("names an enum as text and a union by its branches", () => {
    expect(lines(schema, { need: "x", kind: null, either: null })).toEqual([
      "a.yaml: kind is empty; give it text or remove the line",
      "a.yaml: either is empty; give it true or false or a list or remove the line",
    ]);
  });

  it("names the found kind when no union branch fits", () => {
    expect(lines(schema, { need: "x", either: 3 })).toEqual([
      "a.yaml: either must be true or false or a list, not a number",
    ]);
  });
});

describe("issueLines: a union inside a union", () => {
  const schema = z.object({
    deep: z.union([
      z.number(),
      z.object({ inner: z.union([z.literal(1), z.object({ n: z.number().min(2) })]) }),
    ]),
  });

  it("follows the picked branch down", () => {
    expect(lines(schema, { deep: { inner: { n: 1 } } })).toEqual([
      "a.yaml: deep.inner.n must be 2 or more",
    ]);
  });

  it("names an empty key inside a branch", () => {
    expect(lines(schema, { deep: { inner: null } })).toEqual([
      "a.yaml: deep.inner is empty; give it keys",
    ]);
  });
});

describe("issueLines: list paths", () => {
  it("writes indexes in brackets, also after a list", () => {
    const schema = z.object({ rows: z.array(z.array(z.string())) });
    expect(lines(schema, { rows: [["a"], ["b", 2]] })).toEqual([
      "a.yaml: rows[1][1] must be text, not a number",
    ]);
  });
});

describe("issueLines: whole numbers past the safe range", () => {
  const schema = z.object({ n: z.number().int().optional() });

  it("names zod's own bound in plain words", () => {
    expect(lines(schema, { n: 1e30 })).toEqual(["a.yaml: n must be 9007199254740991 or less"]);
    expect(lines(schema, { n: -1e30 })).toEqual(["a.yaml: n must be -9007199254740991 or more"]);
  });
});
