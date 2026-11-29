// Acceptance tests for HL-206 items 10 and 12: the repo loader returns the file
// as written (input), and the core exports the merge. The approved HL-202 and
// HL-205 test files stay as they are; these cases live here.
// A file a test needs goes in a fresh temp folder, removed after the test.
// No test reads the home folder or the env.
import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import * as core from "../../../src/core/index.js";
import { CONFIG_FIELD_MAP, mergeConfig } from "../../../src/core/config/merge.js";
import { parseGlobalConfig } from "../../../src/core/config/load-global.js";
import { loadRepoConfig, parseRepoConfig } from "../../../src/core/config/load-repo.js";
import type { LoadedRepoConfig, RepoConfigInput } from "../../../src/core/index.js";
import type { ConfigFieldRow, ConfigSource, MergedConfig } from "../../../src/core/index.js";

const fixture = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../../fixtures/config/${name}`, import.meta.url)), "utf8");

const HOMEREEL_TEXT = fixture("homereel.yaml");
const GLOBAL_TEXT = fixture("global.yaml");

const BASE = "repo: son/app\nowner: son\nid: AP\n";

const folders: string[] = [];

afterEach(async () => {
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

/** A fresh folder holding `text` as hydraloop.yaml. */
async function repoWith(text: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "hl-206-"));
  folders.push(dir);
  await writeFile(join(dir, "hydraloop.yaml"), text, "utf8");
  return dir;
}

describe("item 10: parseRepoConfig returns input", () => {
  it("input is the file as written, with no defaults", () => {
    const result = parseRepoConfig(BASE);
    expect(result.input).toEqual({ repo: "son/app", owner: "son", id: "AP" });
    expect(result.input).not.toHaveProperty("limits");
    expect(result.input).not.toHaveProperty("merge");
    expect(result.input).not.toHaveProperty("memory");
    expect(result.input).not.toHaveProperty("shape");
    // config still has the defaults.
    expect(result.config.limits.daily).toBe(30);
    expect(result.config.memory.dir).toBe(".hydraloop/memory");
  });

  it("input keeps a block as written, with no defaults filled in it", () => {
    const result = parseRepoConfig(`${BASE}limits:\n  daily: 5\nmerge:\n  method: squash\n`);
    expect(result.input.limits).toEqual({ daily: 5 });
    expect(result.input.merge).toEqual({ method: "squash" });
    expect(result.config.limits).toEqual({ daily: 5, review_rounds: 3, stale_lock_minutes: 90, max_new_issues: 3 });
  });

  it("input keeps an empty block as written", () => {
    const result = parseRepoConfig(`${BASE}limits: {}\n`);
    expect(result.input.limits).toEqual({});
  });

  it("input keeps unknown keys, at the top level and in a block", () => {
    const result = parseRepoConfig(`${BASE}extra_top:\n  deep: 1\nlimits:\n  weekly: 2\n`);
    const input = result.input as Record<string, unknown>;
    expect(input["extra_top"]).toEqual({ deep: 1 });
    expect(input["limits"]).toEqual({ weekly: 2 });
    expect(result.warnings).toEqual([
      "hydraloop.yaml: unknown key extra_top; it is kept but not used",
      "hydraloop.yaml: unknown key limits.weekly; it is kept but not used",
    ]);
  });

  it("input of the Homereel fixture deep-equals its YAML", () => {
    const result = parseRepoConfig(HOMEREEL_TEXT);
    expect(result.input).toEqual(parseYaml(HOMEREEL_TEXT));
  });

  it("the result holds config, input and warnings", () => {
    expect(Object.keys(parseRepoConfig(BASE)).sort()).toEqual(["config", "input", "warnings"]);
  });

  it("input fits mergeConfig, and a merge with no global file gives config", () => {
    const result = parseRepoConfig(HOMEREEL_TEXT);
    const input: RepoConfigInput = result.input;
    expect(mergeConfig(null, input).config).toEqual(result.config);
  });
});

describe("item 10: loadRepoConfig returns input", () => {
  it("input is the file as written", async () => {
    const text = `${BASE}extra_top: 1\nnever:\n  - push to main\n`;
    const loaded: LoadedRepoConfig = await loadRepoConfig(await repoWith(text));
    expect(loaded.input).toEqual(parseYaml(text));
    expect(loaded.input).not.toHaveProperty("limits");
    expect(loaded.config.limits.daily).toBe(30);
    expect(Object.keys(loaded).sort()).toEqual(["config", "input", "path", "warnings"]);
  });

  it("input of the Homereel fixture equals what parseRepoConfig gives", async () => {
    const loaded = await loadRepoConfig(await repoWith(HOMEREEL_TEXT));
    expect(loaded.input).toEqual(parseRepoConfig(HOMEREEL_TEXT).input);
    expect(loaded.input).toEqual(parseYaml(HOMEREEL_TEXT));
  });
});

describe("item 10: parseGlobalConfig does not change", () => {
  it("still returns only config and warnings", () => {
    const result = parseGlobalConfig(GLOBAL_TEXT);
    expect(Object.keys(result).sort()).toEqual(["config", "warnings"]);
    expect(result).not.toHaveProperty("input");
  });
});

describe("item 12: core exports for the merge", () => {
  it("exports mergeConfig and CONFIG_FIELD_MAP", () => {
    expect(core).toHaveProperty("mergeConfig");
    expect(core).toHaveProperty("CONFIG_FIELD_MAP");
    expect(typeof core.mergeConfig).toBe("function");
    expect(core.mergeConfig).toBe(mergeConfig);
    expect(core.CONFIG_FIELD_MAP).toBe(CONFIG_FIELD_MAP);
  });

  it("still does not export formatPath", () => {
    expect(core).not.toHaveProperty("formatPath");
  });

  it("exports the types", () => {
    const row: ConfigFieldRow = { global: ["never"], repo: ["never"], how: "join" };
    const source: ConfigSource = "default";
    const merged: MergedConfig = core.mergeConfig(null, { repo: "son/app", owner: "son", id: "AP" });
    expect(row.how).toBe("join");
    expect(merged.sources["limits.daily"]).toBe(source);
  });
});
