// Tests from review round 1 of HL-206 (PR #400). A new file, so the approved
// merge.test.ts and merge-loaders.test.ts stay as they are.
import { describe, expect, it } from "vitest";
import { parseRepoConfig } from "../../../src/core/config/load-repo.js";
import { mergeConfig } from "../../../src/core/config/merge.js";
import type { GlobalConfig } from "../../../src/core/config/global-schema.js";
import type { RepoConfigInput } from "../../../src/core/config/schema.js";

const BASE = { repo: "son/app", owner: "son", id: "AP" } as const;

function repoInput(extra: Record<string, unknown> = {}): RepoConfigInput {
  return { ...BASE, ...extra } as RepoConfigInput;
}

describe("review round 1: a key that holds undefined has no source", () => {
  it("lists no source for a top-level undefined with no global file", () => {
    const { config, sources } = mergeConfig(null, repoInput({ person: undefined, never: undefined }));
    expect(config.person).toBeUndefined();
    expect(config.never).toBeUndefined();
    expect(Object.keys(sources)).not.toContain("person");
    expect(Object.keys(sources)).not.toContain("never");
  });

  it("lists no source for an undefined key inside a block", () => {
    const { sources } = mergeConfig(null, repoInput({ models: { default: undefined, fallback: ["a/b"] } }));
    expect(Object.keys(sources)).not.toContain("models.default");
    expect(sources["models.fallback"]).toBe("repo");
  });

  it("still fills an undefined key from the global file", () => {
    const global: GlobalConfig = { person: { name: "Son" } };
    const { config, sources } = mergeConfig(global, repoInput({ person: undefined }));
    expect(config.person).toBe("Son");
    expect(sources.person).toBe("global");
  });
});

describe("review round 1: an empty block or list has one entry", () => {
  it("gives a repo models: {} one entry", () => {
    const { config, sources } = mergeConfig(null, repoInput({ models: {} }));
    expect(config.models).toEqual({});
    expect(sources.models).toBe("repo");
  });

  it("gives no models entry once a key is in the block", () => {
    const global: GlobalConfig = { models: { default: "claude-code/sonnet" } };
    const { sources } = mergeConfig(global, repoInput({ models: {} }));
    expect(sources["models.default"]).toBe("global");
    expect(Object.keys(sources)).not.toContain("models");
  });

  it("gives an empty never list from the global file the source global", () => {
    const { config, sources } = mergeConfig({ never: [] }, repoInput());
    expect(config.never).toEqual([]);
    expect(sources.never).toBe("global");
  });

  it("gives an empty never list held by both files the source repo", () => {
    const { sources } = mergeConfig({ never: [] }, repoInput({ never: [] }));
    expect(sources.never).toBe("repo");
  });
});

describe("review round 1: the merge keeps its inputs safe when input and config share an object", () => {
  it("does not change the loader's config through the merged config", () => {
    const loaded = parseRepoConfig("repo: son/app\nowner: son\nid: AP\nextra:\n  a: 1\n");
    const merged = mergeConfig(null, loaded.input);
    (merged.config as Record<string, { a: number }>).extra!.a = 2;
    expect((loaded.config as Record<string, { a: number }>).extra!.a).toBe(1);
    expect((loaded.input as Record<string, { a: number }>).extra!.a).toBe(1);
  });
});
