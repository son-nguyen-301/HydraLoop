// Acceptance tests for HL-207 items 1 to 4 and 7 to 11: loadConfig picks the
// files to read. A cloud run reads only hydraloop.yaml and logs one line. A
// local run merges the global file in (D-016). Item 1 is the issue's proof.
// The cases come from .hydraloop/specs/HL-207/spec.md and design.md.
//
// No test reads process.env, the real home folder or ~/.hydraloop. Every
// loadConfig call passes `env`, and `home` or `userHome` inside a fresh temp
// folder that is removed after the test. Every call but one passes a `log`
// callback. The one that tests the stderr default spies on process.stderr and
// process.stdout and restores them.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as core from "../../../src/core/index.js";
import * as configIndex from "../../../src/core/config/index.js";
import * as envModule from "../../../src/core/env.js";
import { loadConfig } from "../../../src/core/config/index.js";
import { CLOUD_SIGNALS, LOCAL_OVERRIDE, isCloudRun, runPlace } from "../../../src/core/env.js";
import { ConfigError, HydraError, loadGlobalConfig, loadRepoConfig, mergeConfig } from "../../../src/core/index.js";
import type {
  CloudSignal,
  Env,
  LoadConfigOptions,
  LoadedConfig,
  LoadedGlobalConfig,
  RunPlace,
} from "../../../src/core/index.js";

const BASE = "repo: son/app\nowner: son\nid: AP\n";

// Sets three values the repo file leaves out: person, limits.daily and never.
const GLOBAL = "person:\n  name: Son\ndefaults:\n  daily_limit: 7\nnever:\n  - global rule\n";

// The label of <userHome>/.hydraloop/config.yaml in a global line.
const LABEL = "~/.hydraloop/config.yaml";

const SIGNALS = ["CLAUDE_CODE_REMOTE", "GITHUB_ACTIONS"] as const;

const cloudLine = (key: string): string =>
  `cloud run (${key}=true): only hydraloop.yaml is read; the global config is skipped`;

const unknown = (label: string, path: string): string => `${label}: unknown key ${path}; it is kept but not used`;

// The broken global files. Each throws ConfigError when it is read.
const BROKEN = [
  ["bad YAML", "person: [\n"],
  ["a bad value", "defaults:\n  daily_limit: -1\n"],
  ["a folder named config.yaml", null],
] as const;

const folders: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

interface Place {
  /** The repo folder, with hydraloop.yaml. */
  repo: string;
  /** The stand-in for the user's home folder. */
  user: string;
  /** The default HydraLoop home: <user>/.hydraloop. */
  home: string;
  /** Another folder, for HYDRALOOP_HOME or the home option. */
  other: string;
}

/** A fresh place. `repoText` null writes no hydraloop.yaml. */
async function freshPlace(repoText: string | null = BASE): Promise<Place> {
  const root = await mkdtemp(join(tmpdir(), "hl-207-"));
  folders.push(root);
  const place: Place = {
    repo: join(root, "repo"),
    user: join(root, "user"),
    home: join(root, "user", ".hydraloop"),
    other: join(root, "other"),
  };
  await mkdir(place.repo);
  await mkdir(place.user);
  await mkdir(place.other);
  if (repoText !== null) {
    await writeFile(join(place.repo, "hydraloop.yaml"), repoText, "utf8");
  }
  return place;
}

/** Writes <home>/config.yaml. `text` null makes a folder there instead. */
async function writeGlobal(home: string, text: string | null): Promise<void> {
  await mkdir(home, { recursive: true });
  const file = join(home, "config.yaml");
  if (text === null) {
    await mkdir(file);
  } else {
    await writeFile(file, text, "utf8");
  }
}

/** A place whose default home holds `globalText` as config.yaml. */
async function placeWith(globalText: string | null, repoText: string = BASE): Promise<Place> {
  const place = await freshPlace(repoText);
  await writeGlobal(place.home, globalText);
  return place;
}

/** A log callback that collects its lines. */
function collector(): { log: (line: string) => void; got: string[] } {
  const got: string[] = [];
  return { got, log: (line: string) => void got.push(line) };
}

/** loadConfig with the place's user home, and a collecting log. */
async function load(
  place: Place,
  env: Env,
  extra: Omit<LoadConfigOptions, "env" | "log"> = {},
): Promise<{ result: LoadedConfig; got: string[] }> {
  const { log, got } = collector();
  const result = await loadConfig(place.repo, { env, userHome: place.user, ...extra, log });
  return { result, got };
}

/** The ConfigError a promise rejects with. */
async function rejection(promise: Promise<unknown>): Promise<ConfigError> {
  const err = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(err).toBeInstanceOf(ConfigError);
  const error = err as ConfigError;
  expect(error).toBeInstanceOf(HydraError);
  expect(error.code).toBe("CONFIG_INVALID");
  expect(error.lines.length).toBeGreaterThan(0);
  return error;
}

function mustGlobal(result: LoadedConfig): LoadedGlobalConfig {
  expect(result.global).not.toBeNull();
  return result.global as LoadedGlobalConfig;
}

function expectNoGlobalSource(result: LoadedConfig): void {
  expect(Object.values(result.sources)).not.toContain("global");
}

describe("item 1: a cloud run does not use the global value (the issue's proof)", () => {
  describe.each(SIGNALS)("%s=true", (name) => {
    it("a value only the global file sets is not in the config", async () => {
      const place = await placeWith(GLOBAL);
      const { result } = await load(place, { [name]: "true" });

      expect(result.config.person).toBeUndefined();
      expect(result.config.limits.daily).toBe(30);
      expect(result.config.never).toBeUndefined();
      expect(result.sources["limits.daily"]).toBe("default");
      expect(result.sources).not.toHaveProperty("person");
      expect(result.sources).not.toHaveProperty("never[0]");
      expectNoGlobalSource(result);
      expect(result.global).toBeNull();
      expect(result.run).toStrictEqual({ cloud: true, reason: name });
    });

    it("the config and sources are the repo file alone", async () => {
      const place = await placeWith(GLOBAL);
      const { result } = await load(place, { [name]: "true" });
      const merged = mergeConfig(null, result.repo.input);
      expect(result.config).toEqual(merged.config);
      expect(result.sources).toEqual(merged.sources);
      expect(result.config).toEqual(result.repo.config);
    });

    it("the same files on a local run do use the global value", async () => {
      const place = await placeWith(GLOBAL);
      const { result } = await load(place, {});
      expect(result.config.person).toBe("Son");
      expect(result.config.limits.daily).toBe(7);
      expect(result.config.never).toEqual(["global rule"]);
      expect(result.run).toStrictEqual({ cloud: false, reason: null });
    });
  });

  it("both signals together are a cloud run too", async () => {
    const place = await placeWith(GLOBAL);
    const { result, got } = await load(place, { CLAUDE_CODE_REMOTE: "true", GITHUB_ACTIONS: "true" });
    expect(result.config.person).toBeUndefined();
    expect(result.global).toBeNull();
    expectNoGlobalSource(result);
    expect(got).toEqual([cloudLine("CLAUDE_CODE_REMOTE")]);
  });

  it("a signal on the prototype of the env does not make a cloud run", async () => {
    const place = await placeWith(GLOBAL);
    const env = Object.create({ CLAUDE_CODE_REMOTE: "true" }) as Env;
    const { result, got } = await load(place, env);
    expect(result.run).toStrictEqual({ cloud: false, reason: null });
    expect(result.config.person).toBe("Son");
    expect(got).toEqual([]);
  });
});

describe("item 2: a cloud run does not read the global file", () => {
  describe.each(BROKEN)("a global file with %s", (_what, text) => {
    it.each(SIGNALS)("does not throw on a cloud run (%s), in the default home", async (name) => {
      const place = await placeWith(text);
      const { result, got } = await load(place, { [name]: "true" });
      expect(result.global).toBeNull();
      expect(result.warnings).toEqual([]);
      expect(got).toEqual([cloudLine(name)]);
    });

    it("does not throw on a cloud run when HYDRALOOP_HOME points at it", async () => {
      const place = await freshPlace();
      await writeGlobal(place.other, text);
      const { result, got } = await load(place, { CLAUDE_CODE_REMOTE: "true", HYDRALOOP_HOME: place.other });
      expect(result.global).toBeNull();
      expect(got).toEqual([cloudLine("CLAUDE_CODE_REMOTE")]);
    });

    it("does not throw on a cloud run when the home option points at it", async () => {
      const place = await freshPlace();
      await writeGlobal(place.other, text);
      const { result, got } = await load(place, { GITHUB_ACTIONS: "true" }, { home: place.other });
      expect(result.global).toBeNull();
      expectNoGlobalSource(result);
      // The ignored home option gets no line of its own.
      expect(got).toEqual([cloudLine("GITHUB_ACTIONS")]);
    });

    it("throws ConfigError on a local run, and logs nothing", async () => {
      const place = await placeWith(text);
      const log = vi.fn();
      await rejection(loadConfig(place.repo, { env: {}, userHome: place.user, log }));
      expect(log).not.toHaveBeenCalled();
    });

    it("throws ConfigError on a local run through the home option and HYDRALOOP_HOME", async () => {
      const place = await freshPlace();
      await writeGlobal(place.other, text);
      const log = vi.fn();
      await rejection(loadConfig(place.repo, { env: {}, userHome: place.user, home: place.other, log }));
      await rejection(loadConfig(place.repo, { env: { HYDRALOOP_HOME: place.other }, userHome: place.user, log }));
      expect(log).not.toHaveBeenCalled();
    });
  });

  it("a home option with a good global file is ignored on a cloud run", async () => {
    const place = await freshPlace();
    await writeGlobal(place.other, GLOBAL);
    const { result } = await load(place, { CLAUDE_CODE_REMOTE: "true" }, { home: place.other });
    expect(result.global).toBeNull();
    expect(result.config.person).toBeUndefined();
    expect(result.config.limits.daily).toBe(30);
    expectNoGlobalSource(result);
  });

  it("the global file's warnings are not in warnings on a cloud run", async () => {
    const place = await placeWith(`${GLOBAL}extra: 1\n`, `${BASE}extra_top: 1\n`);
    const { result } = await load(place, { CLAUDE_CODE_REMOTE: "true" });
    expect(result.warnings).toEqual([unknown("hydraloop.yaml", "extra_top")]);
    expect(result.warnings).toEqual(result.repo.warnings);
    expect(result.global).toBeNull();
  });

  it("the same global warning is in warnings on a local run", async () => {
    const place = await placeWith(`${GLOBAL}extra: 1\n`, `${BASE}extra_top: 1\n`);
    const { result } = await load(place, {});
    expect(result.warnings).toEqual([unknown("hydraloop.yaml", "extra_top"), unknown(LABEL, "extra")]);
  });
});

describe("item 3: a local run merges the global file", () => {
  it("the global value fills the gap, and a repo value still wins", async () => {
    const place = await placeWith(GLOBAL, `${BASE}limits:\n  daily: 5\n`);
    const { log, got } = collector();
    const spy = vi.fn(log);
    const result = await loadConfig(place.repo, { env: {}, userHome: place.user, log: spy });

    expect(result.config.person).toBe("Son");
    expect(result.sources["person"]).toBe("global");
    expect(result.config.never).toEqual(["global rule"]);
    expect(result.sources["never[0]"]).toBe("global");
    expect(result.config.limits.daily).toBe(5);
    expect(result.sources["limits.daily"]).toBe("repo");
    expect(result.sources["limits.review_rounds"]).toBe("default");
    expect(result.run).toStrictEqual({ cloud: false, reason: null });

    expect(result.lines).toEqual([]);
    expect(got).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });

  it("global holds the loaded global file", async () => {
    const place = await placeWith(GLOBAL);
    const { result } = await load(place, {});
    const global = mustGlobal(result);
    expect(global).toEqual(await loadGlobalConfig({ env: {}, userHome: place.user }));
    expect(global.path).toBe(join(place.home, "config.yaml"));
    expect(global.config.defaults?.daily_limit).toBe(7);
  });

  it("the config and sources equal mergeConfig of the two files", async () => {
    const place = await placeWith(GLOBAL, `${BASE}limits:\n  daily: 5\n`);
    const { result } = await load(place, {});
    const merged = mergeConfig(mustGlobal(result).config, result.repo.input);
    expect(result.config).toEqual(merged.config);
    expect(result.sources).toEqual(merged.sources);
  });

  it("warnings are the repo warnings, then the global warnings", async () => {
    const place = await placeWith(`extra_g: 1\n${GLOBAL}person_x: 2\n`, `extra_top: 1\n${BASE}limits:\n  weekly: 2\n`);
    const { result } = await load(place, {});
    const global = mustGlobal(result);
    expect(result.repo.warnings).toEqual([
      unknown("hydraloop.yaml", "extra_top"),
      unknown("hydraloop.yaml", "limits.weekly"),
    ]);
    expect(global.warnings).toEqual([unknown(LABEL, "extra_g"), unknown(LABEL, "person_x")]);
    expect(result.warnings).toEqual([...result.repo.warnings, ...global.warnings]);
  });

  it("with no global file, global is null and the config is the repo file alone", async () => {
    const place = await freshPlace(`${BASE}limits:\n  daily: 5\n`);
    const { result, got } = await load(place, {});
    expect(result.global).toBeNull();
    const merged = mergeConfig(null, result.repo.input);
    expect(result.config).toEqual(merged.config);
    expect(result.sources).toEqual(merged.sources);
    expectNoGlobalSource(result);
    expect(result.warnings).toEqual([]);
    expect(result.lines).toEqual([]);
    expect(got).toEqual([]);
  });

  it("an empty home folder with no config.yaml gives null too", async () => {
    const place = await freshPlace();
    await mkdir(place.home);
    const { result } = await load(place, {});
    expect(result.global).toBeNull();
  });
});

describe("item 4: the cloud line", () => {
  it.each(SIGNALS)("%s: the log callback gets the one line, and lines holds it", async (name) => {
    const place = await placeWith(GLOBAL);
    const log = vi.fn();
    const result = await loadConfig(place.repo, { env: { [name]: "true" }, userHome: place.user, log });
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(cloudLine(name));
    expect(result.lines).toEqual([cloudLine(name)]);
  });

  it("the exact text from the design", async () => {
    const place = await freshPlace();
    const { result, got } = await load(place, { CLAUDE_CODE_REMOTE: "true" });
    const text = "cloud run (CLAUDE_CODE_REMOTE=true): only hydraloop.yaml is read; the global config is skipped";
    expect(got).toEqual([text]);
    expect(result.lines).toEqual([text]);
  });

  it("the line names the key with =true, whatever the raw value", async () => {
    const place = await freshPlace();
    const first = await load(place, { CLAUDE_CODE_REMOTE: " TRUE " });
    expect(first.got).toEqual([cloudLine("CLAUDE_CODE_REMOTE")]);
    const second = await load(place, { CLAUDE_CODE_REMOTE: "no", GITHUB_ACTIONS: "True" });
    expect(second.got).toEqual([cloudLine("GITHUB_ACTIONS")]);
  });

  it("the line is logged with no global file too", async () => {
    const place = await freshPlace();
    const { result, got } = await load(place, { GITHUB_ACTIONS: "true" });
    expect(got).toEqual([cloudLine("GITHUB_ACTIONS")]);
    expect(result.lines).toEqual(got);
  });

  it("with no log option, the line goes to stderr and nothing to stdout", async () => {
    const place = await placeWith(GLOBAL);
    const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    let result: LoadedConfig;
    let errCalls: unknown[][];
    let outCalls: unknown[][];
    try {
      result = await loadConfig(place.repo, { env: { CLAUDE_CODE_REMOTE: "true" }, userHome: place.user });
    } finally {
      errCalls = err.mock.calls.map((call) => [...call]);
      outCalls = out.mock.calls.map((call) => [...call]);
      err.mockRestore();
      out.mockRestore();
    }
    expect(errCalls).toHaveLength(1);
    expect(String(errCalls[0]?.[0])).toBe(`hydraloop: ${cloudLine("CLAUDE_CODE_REMOTE")}\n`);
    expect(outCalls).toEqual([]);
    expect(result.lines).toEqual([cloudLine("CLAUDE_CODE_REMOTE")]);
  });

  it("a throw from the log callback goes up to the caller", async () => {
    const place = await freshPlace();
    const boom = new Error("log broke");
    const log = vi.fn((): void => {
      throw boom;
    });
    const err = await loadConfig(place.repo, { env: { CLAUDE_CODE_REMOTE: "true" }, userHome: place.user, log }).then(
      () => undefined,
      (thrown: unknown) => thrown,
    );
    expect(err).toBe(boom);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("a local run never calls the log callback, so a broken one does no harm", async () => {
    const place = await placeWith(GLOBAL);
    const log = vi.fn((): void => {
      throw new Error("log broke");
    });
    const result = await loadConfig(place.repo, { env: {}, userHome: place.user, log });
    expect(result.config.person).toBe("Son");
    expect(log).not.toHaveBeenCalled();
  });
});

describe("item 7: HYDRALOOP_LOCAL forces a local run", () => {
  it("with CLAUDE_CODE_REMOTE=true, the global file is read and used, and nothing is logged", async () => {
    const place = await placeWith(GLOBAL);
    const log = vi.fn();
    const result = await loadConfig(place.repo, {
      env: { CLAUDE_CODE_REMOTE: "true", HYDRALOOP_LOCAL: "true" },
      userHome: place.user,
      log,
    });
    expect(result.run).toStrictEqual({ cloud: false, reason: "HYDRALOOP_LOCAL" });
    expect(mustGlobal(result).path).toBe(join(place.home, "config.yaml"));
    expect(result.config.person).toBe("Son");
    expect(result.sources["person"]).toBe("global");
    expect(result.config.limits.daily).toBe(7);
    expect(result.lines).toEqual([]);
    expect(log).not.toHaveBeenCalled();
  });

  it("with both signals too", async () => {
    const place = await placeWith(GLOBAL);
    const { result, got } = await load(place, {
      CLAUDE_CODE_REMOTE: "true",
      GITHUB_ACTIONS: "true",
      HYDRALOOP_LOCAL: " True ",
    });
    expect(result.run).toStrictEqual({ cloud: false, reason: "HYDRALOOP_LOCAL" });
    expect(result.config.person).toBe("Son");
    expect(got).toEqual([]);
  });

  it("a forced local run reads a broken global file and throws", async () => {
    const place = await placeWith("person: [\n");
    const log = vi.fn();
    await rejection(
      loadConfig(place.repo, { env: { GITHUB_ACTIONS: "true", HYDRALOOP_LOCAL: "true" }, userHome: place.user, log }),
    );
    expect(log).not.toHaveBeenCalled();
  });

  it("HYDRALOOP_LOCAL that is not true leaves the cloud run", async () => {
    const place = await placeWith(GLOBAL);
    const { result, got } = await load(place, { CLAUDE_CODE_REMOTE: "true", HYDRALOOP_LOCAL: "1" });
    expect(result.run).toStrictEqual({ cloud: true, reason: "CLAUDE_CODE_REMOTE" });
    expect(result.global).toBeNull();
    expect(got).toEqual([cloudLine("CLAUDE_CODE_REMOTE")]);
  });
});

describe("item 8: one env drives both", () => {
  it("HYDRALOOP_HOME in the env option picks the global folder", async () => {
    const place = await freshPlace();
    await writeGlobal(place.home, "person:\n  name: Default Home\n");
    await writeGlobal(place.other, "person:\n  name: From Env\n");
    const { result } = await load(place, { HYDRALOOP_HOME: place.other });
    const global = mustGlobal(result);
    expect(global.home).toBe(place.other);
    expect(global.path).toBe(join(place.other, "config.yaml"));
    expect(result.config.person).toBe("From Env");
    expect(global).toEqual(await loadGlobalConfig({ env: { HYDRALOOP_HOME: place.other }, userHome: place.user }));
  });

  it("the home option passes through, and wins over HYDRALOOP_HOME", async () => {
    const place = await freshPlace();
    const picked = join(place.other, "picked");
    await writeGlobal(place.other, "person:\n  name: From Env\n");
    await writeGlobal(picked, "person:\n  name: From Option\n");
    const { result } = await load(place, { HYDRALOOP_HOME: place.other }, { home: picked });
    const global = mustGlobal(result);
    expect(global.home).toBe(picked);
    expect(result.config.person).toBe("From Option");
  });

  it("the home option alone, with an empty env", async () => {
    const place = await freshPlace();
    await writeGlobal(place.other, GLOBAL);
    const { result } = await load(place, {}, { home: place.other });
    expect(mustGlobal(result).path).toBe(join(place.other, "config.yaml"));
    expect(result.config.limits.daily).toBe(7);
  });

  it("the userHome option passes through: <userHome>/.hydraloop, and ~ in the labels", async () => {
    const place = await placeWith(`${GLOBAL}extra: 1\n`);
    const { result } = await load(place, {});
    const global = mustGlobal(result);
    expect(global.home).toBe(place.home);
    expect(global.warnings).toEqual([unknown(LABEL, "extra")]);
  });

  it("userHome sets where person.style ~ points", async () => {
    const place = await placeWith("person:\n  name: Son\n  style: ~/style.md\n");
    await writeFile(join(place.user, "style.md"), "Short sentences.\n", "utf8");
    const { result } = await load(place, {});
    const global = mustGlobal(result);
    expect(global.stylePath).toBe(join(place.user, "style.md"));
    expect(global.style).toBe("Short sentences.\n");
  });

  it("a missing global file in the HYDRALOOP_HOME folder gives null, even with one in the default home", async () => {
    const place = await placeWith(GLOBAL);
    const { result } = await load(place, { HYDRALOOP_HOME: place.other });
    expect(result.global).toBeNull();
    expect(result.config.person).toBeUndefined();
  });
});

describe("item 9: a bad hydraloop.yaml throws on both runs", () => {
  const RUNS: [string, Env][] = [
    ["cloud (CLAUDE_CODE_REMOTE)", { CLAUDE_CODE_REMOTE: "true" }],
    ["cloud (GITHUB_ACTIONS)", { GITHUB_ACTIONS: "true" }],
    ["local", {}],
    ["forced local", { CLAUDE_CODE_REMOTE: "true", HYDRALOOP_LOCAL: "true" }],
  ];

  it.each(RUNS)("a missing hydraloop.yaml, %s run", async (_what, env) => {
    const place = await freshPlace(null);
    await writeGlobal(place.home, GLOBAL);
    const log = vi.fn();
    const error = await rejection(loadConfig(place.repo, { env, userHome: place.user, log }));
    expect(error.lines).toEqual([`hydraloop.yaml: not found in ${place.repo}`]);
    expect(log).not.toHaveBeenCalled();
  });

  it.each(RUNS)("a bad hydraloop.yaml, %s run", async (_what, env) => {
    const place = await placeWith(GLOBAL, `${BASE}limits:\n  daily: -1\n`);
    const log = vi.fn();
    const error = await rejection(loadConfig(place.repo, { env, userHome: place.user, log }));
    const fromLoader = await rejection(loadRepoConfig(place.repo));
    expect(error.lines).toEqual(fromLoader.lines);
    expect(log).not.toHaveBeenCalled();
  });

  it.each(RUNS)("bad YAML in hydraloop.yaml, %s run", async (_what, env) => {
    const place = await placeWith(GLOBAL, "repo: [\n");
    const log = vi.fn();
    await rejection(loadConfig(place.repo, { env, userHome: place.user, log }));
    expect(log).not.toHaveBeenCalled();
  });

  it("with both files bad on a local run, the repo error is the one thrown", async () => {
    const place = await placeWith("person: [\n", `${BASE}limits:\n  daily: -1\n`);
    const error = await rejection(loadConfig(place.repo, { env: {}, userHome: place.user, log: vi.fn() }));
    const fromLoader = await rejection(loadRepoConfig(place.repo));
    expect(error.lines).toEqual(fromLoader.lines);
  });
});

describe("item 10: the result", () => {
  const KEYS = ["config", "global", "lines", "repo", "run", "sources", "warnings"];

  it("has exactly the seven keys, on a cloud and a local run", async () => {
    const place = await placeWith(GLOBAL);
    const cloud = await load(place, { CLAUDE_CODE_REMOTE: "true" });
    const local = await load(place, {});
    expect(Object.keys(cloud.result).sort()).toEqual(KEYS);
    expect(Object.keys(local.result).sort()).toEqual(KEYS);
  });

  it("repo is the loadRepoConfig result", async () => {
    const place = await placeWith(GLOBAL, `${BASE}extra_top: 1\n`);
    const expected = await loadRepoConfig(place.repo);
    for (const env of [{ GITHUB_ACTIONS: "true" }, {}]) {
      const { result } = await load(place, env);
      expect(result.repo).toEqual(expected);
      expect(result.repo.path).toBe(join(place.repo, "hydraloop.yaml"));
    }
  });

  it("run is the runPlace result for the env", async () => {
    const place = await placeWith(GLOBAL);
    const envs: Env[] = [
      {},
      { CLAUDE_CODE_REMOTE: "true" },
      { GITHUB_ACTIONS: "true" },
      { CLAUDE_CODE_REMOTE: "true", GITHUB_ACTIONS: "true" },
      { GITHUB_ACTIONS: "true", HYDRALOOP_LOCAL: "true" },
    ];
    for (const env of envs) {
      const { result } = await load(place, env);
      expect(result.run).toStrictEqual(runPlace(env));
    }
  });

  it("the warnings arrays of repo and global are not changed", async () => {
    const place = await placeWith(`${GLOBAL}extra: 1\n`, `${BASE}extra_top: 1\n`);
    const { result } = await load(place, {});
    const global = mustGlobal(result);
    expect(result.repo.warnings).toEqual([unknown("hydraloop.yaml", "extra_top")]);
    expect(global.warnings).toEqual([unknown(LABEL, "extra")]);
    expect(result.warnings).toEqual([unknown("hydraloop.yaml", "extra_top"), unknown(LABEL, "extra")]);
    expect(result.warnings).not.toBe(result.repo.warnings);
    expect(result.warnings).not.toBe(global.warnings);

    // warnings is a new array: a push into it reaches neither file's list.
    result.warnings.push("added");
    expect(result.repo.warnings).toEqual([unknown("hydraloop.yaml", "extra_top")]);
    expect(global.warnings).toEqual([unknown(LABEL, "extra")]);
  });

  it("on a cloud run warnings is a new array too", async () => {
    const place = await freshPlace(`${BASE}extra_top: 1\n`);
    const { result } = await load(place, { CLAUDE_CODE_REMOTE: "true" });
    expect(result.warnings).toEqual([unknown("hydraloop.yaml", "extra_top")]);
    expect(result.warnings).not.toBe(result.repo.warnings);
    result.warnings.push("added");
    expect(result.repo.warnings).toEqual([unknown("hydraloop.yaml", "extra_top")]);
  });

  it("each call gives its own lines", async () => {
    const place = await freshPlace();
    const first = await load(place, { CLAUDE_CODE_REMOTE: "true" });
    const second = await load(place, { CLAUDE_CODE_REMOTE: "true" });
    expect(first.result.lines).toEqual([cloudLine("CLAUDE_CODE_REMOTE")]);
    expect(second.result.lines).toEqual([cloudLine("CLAUDE_CODE_REMOTE")]);
    expect(first.result.lines).not.toBe(second.result.lines);
  });

  it("the env option is not changed", async () => {
    const place = await placeWith(GLOBAL);
    const env = Object.freeze({ CLAUDE_CODE_REMOTE: "true", HYDRALOOP_HOME: place.other });
    await load(place, env);
    const local = Object.freeze({ HYDRALOOP_HOME: place.home });
    await load(place, local);
    expect(env).toStrictEqual({ CLAUDE_CODE_REMOTE: "true", HYDRALOOP_HOME: place.other });
    expect(local).toStrictEqual({ HYDRALOOP_HOME: place.home });
  });
});

describe("item 11: core exports", () => {
  it("exports loadConfig, isCloudRun, runPlace, CLOUD_SIGNALS and LOCAL_OVERRIDE", () => {
    for (const name of ["loadConfig", "isCloudRun", "runPlace", "CLOUD_SIGNALS", "LOCAL_OVERRIDE"]) {
      expect(core).toHaveProperty(name);
    }
    expect(core.loadConfig).toBe(loadConfig);
    expect(core.isCloudRun).toBe(isCloudRun);
    expect(core.runPlace).toBe(runPlace);
    expect(core.CLOUD_SIGNALS).toBe(CLOUD_SIGNALS);
    expect(core.LOCAL_OVERRIDE).toBe(LOCAL_OVERRIDE);
    expect(typeof core.loadConfig).toBe("function");
  });

  it("still does not export formatPath", () => {
    expect(core).not.toHaveProperty("formatPath");
  });

  it("still exports the loaders and the merge", () => {
    for (const name of ["loadRepoConfig", "loadGlobalConfig", "mergeConfig", "ConfigError", "hydraloopHome"]) {
      expect(core).toHaveProperty(name);
    }
  });

  it("config/index.ts holds only loadConfig; it is not a barrel", () => {
    expect(Object.keys(configIndex)).toEqual(["loadConfig"]);
  });

  it("env.ts does not export the true test", () => {
    expect(Object.keys(envModule).sort()).toEqual(["CLOUD_SIGNALS", "LOCAL_OVERRIDE", "isCloudRun", "runPlace"]);
  });

  it("exports the types", async () => {
    const place = await freshPlace();
    const env: Env = { GITHUB_ACTIONS: "true" };
    const options: LoadConfigOptions = { env, userHome: place.user, log: () => undefined };
    const result: LoadedConfig = await core.loadConfig(place.repo, options);
    const run: RunPlace = result.run;
    const signal: CloudSignal | undefined = core.CLOUD_SIGNALS[1];
    expect(run).toStrictEqual({ cloud: true, reason: "GITHUB_ACTIONS" });
    expect(signal?.name).toBe("GITHUB_ACTIONS");
  });
});
