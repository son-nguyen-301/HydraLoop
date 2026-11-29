// Tests for the HL-205 review round 1 fixes: time zone offsets, a trimmed
// HYDRALOOP_HOME, a blank home option, and the exported names.
//
// No test reads the real home folder: every call passes `userHome` and a home
// or HYDRALOOP_HOME inside a fresh temp folder.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import * as core from "../../../src/core/index.js";
import { ConfigError } from "../../../src/core/index.js";
import { hydraloopHome, loadGlobalConfig, parseGlobalConfig } from "../../../src/core/config/load-global.js";

const folders: string[] = [];

afterEach(async () => {
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function temp(): Promise<{ root: string; user: string; home: string }> {
  const root = await mkdtemp(join(tmpdir(), "hl205-review-"));
  folders.push(root);
  const user = join(root, "user");
  const home = join(root, "hlhome");
  await mkdir(user);
  await mkdir(home);
  await writeFile(join(home, "config.yaml"), "version: 1\n");
  return { root, user, home };
}

function linesOf(text: string): string[] {
  try {
    parseGlobalConfig(text);
  } catch (err) {
    expect(err).toBeInstanceOf(ConfigError);
    return [...(err as ConfigError).lines];
  }
  throw new Error("expected a ConfigError");
}

describe("a time zone offset is rejected on every Node version", () => {
  // "\u221205:00" starts with the Unicode minus sign U+2212.
  for (const value of ["+05:00", "-03:00", "+0530", "-1", "\u221205:00", "\u22120300"]) {
    it(`person.timezone ${JSON.stringify(value)} gives one line`, () => {
      expect(linesOf(`person:\n  timezone: "${value}"\n`)).toEqual([
        "config.yaml: person.timezone must be a time zone such as UTC or Europe/Berlin",
      ]);
    });
  }

  it("a named zone with a sign inside still passes", () => {
    expect(parseGlobalConfig("person:\n  timezone: Etc/GMT+5\n").config).toEqual({
      person: { timezone: "Etc/GMT+5" },
    });
  });
});

describe("the home folder value is trimmed", () => {
  it("hydraloopHome trims HYDRALOOP_HOME", async () => {
    const p = await temp();
    expect(hydraloopHome({ HYDRALOOP_HOME: `  ${p.home}  ` }, p.user)).toBe(p.home);
  });

  it("the loader reads a HYDRALOOP_HOME with spaces at the ends", async () => {
    const p = await temp();
    const result = await loadGlobalConfig({ env: { HYDRALOOP_HOME: ` ${p.home}\n` }, userHome: p.user });
    expect(result?.home).toBe(p.home);
    expect(result?.config).toEqual({ version: 1 });
  });

  it("a blank home option falls back to HYDRALOOP_HOME", async () => {
    const p = await temp();
    const result = await loadGlobalConfig({ home: "  ", env: { HYDRALOOP_HOME: p.home }, userHome: p.user });
    expect(result?.home).toBe(p.home);
  });

  it("an empty home option with no env falls back to <userHome>/.hydraloop", async () => {
    const p = await temp();
    expect(await loadGlobalConfig({ home: "", env: {}, userHome: p.user })).toBeNull();
    await mkdir(join(p.user, ".hydraloop"));
    await writeFile(join(p.user, ".hydraloop", "config.yaml"), "version: 2\n");
    const result = await loadGlobalConfig({ home: "", env: {}, userHome: p.user });
    expect(result?.home).toBe(join(p.user, ".hydraloop"));
    expect(result?.config).toEqual({ version: 2 });
  });

  it("a home option with spaces at the ends is trimmed", async () => {
    const p = await temp();
    const result = await loadGlobalConfig({ home: ` ${p.home} `, env: {}, userHome: p.user });
    expect(result?.home).toBe(p.home);
  });
});

describe("the core exports the global API by name", () => {
  it("keeps the global block schemas inside", () => {
    for (const name of [
      "personSchema",
      "githubSchema",
      "defaultsSchema",
      "agentSchema",
      "agentsSchema",
      "GITHUB_TRANSPORTS",
    ]) {
      expect(core).not.toHaveProperty(name);
    }
    expect(core).toHaveProperty("GLOBAL_AGENT_KEYS");
    expect(core.GLOBAL_AGENT_KEYS).toEqual(["command"]);
  });
});
