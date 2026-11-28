import { describe, expect, it } from "vitest";
import * as core from "../src/core/index.js";

describe("sample", () => {
  it("loads the core module", () => {
    expect(core).toBeTypeOf("object");
  });
});
