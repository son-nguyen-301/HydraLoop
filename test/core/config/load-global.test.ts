// Acceptance tests for HL-205 items 1 to 7, 9 and 10: load the global file
// ~/.hydraloop/config.yaml. The cases and lines come from
// .hydraloop/specs/HL-205/spec.md and design.md.
//
// No test reads the real home folder. Every loadGlobalConfig and hydraloopHome
// call passes `home` or HYDRALOOP_HOME, and `userHome`, both inside a fresh temp
// folder that is removed after the test. No call leans on process.env or
// os.homedir().
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { ConfigError, HydraError } from "../../../src/core/index.js";
import { GLOBAL_CONFIG_KEYS } from "../../../src/core/config/global-schema.js";
import {
  GLOBAL_CONFIG_FILE,
  hydraloopHome,
  loadGlobalConfig,
  parseGlobalConfig,
} from "../../../src/core/config/load-global.js";
import type { LoadedGlobalConfig } from "../../../src/core/config/load-global.js";

type Data = Record<string, unknown>;
type Env = Readonly<Record<string, string | undefined>>;

const FIXTURE = fileURLToPath(new URL("../../fixtures/config/global.yaml", import.meta.url));
const FIXTURE_TEXT = readFileSync(FIXTURE, "utf8");

// The label when the home folder is <userHome>/.hydraloop.
const LABEL = "~/.hydraloop/config.yaml";

const folders: string[] = [];

afterEach(async () => {
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

interface Place {
  /** The temp folder that holds everything. */
  root: string;
  /** The stand-in for the user's home folder: <root>/user. */
  user: string;
  /** The default HydraLoop home: <root>/user/.hydraloop. Not made yet. */
  home: string;
}

async function freshPlace(): Promise<Place> {
  const root = await mkdtemp(join(tmpdir(), "hl-205-"));
  folders.push(root);
  const user = join(root, "user");
  await mkdir(user);
  return { root, user, home: join(user, ".hydraloop") };
}

/** Writes `text` as <home>/config.yaml, making the home folder first. */
async function writeConfig(home: string, text: string): Promise<void> {
  await mkdir(home, { recursive: true });
  await writeFile(join(home, "config.yaml"), text, "utf8");
}

async function writeText(file: string, text: string): Promise<void> {
  await mkdir(resolve(file, ".."), { recursive: true });
  await writeFile(file, text, "utf8");
}

/** Loads from the place's default home, with an empty env. */
async function loadAt(place: Place, home: string = place.home): Promise<LoadedGlobalConfig | null> {
  return loadGlobalConfig({ home, env: {}, userHome: place.user });
}

/** A load that must find a file. */
async function mustLoad(place: Place, home: string = place.home): Promise<LoadedGlobalConfig> {
  const result = await loadAt(place, home);
  expect(result).not.toBeNull();
  return result as LoadedGlobalConfig;
}

/** A fresh place whose default home holds `text` as config.yaml. */
async function placeWith(text: string): Promise<Place> {
  const place = await freshPlace();
  await writeConfig(place.home, text);
  return place;
}

async function loadText(text: string): Promise<LoadedGlobalConfig> {
  return mustLoad(await placeWith(text));
}

/** The ConfigError a load throws. Checks the parts every bad config shares. */
async function rejection(promise: Promise<unknown>): Promise<ConfigError> {
  const err = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(err).toBeInstanceOf(ConfigError);
  const error = err as ConfigError;
  expect(error).toBeInstanceOf(HydraError);
  expect(error.code).toBe("CONFIG_INVALID");
  expect(error.exitCode).toBe(20);
  expect(error.lines.length).toBeGreaterThan(0);
  expect(error.message).toBe(error.lines.join("; "));
  for (const line of error.lines) expect(line).not.toMatch(/[\r\n]/);
  return error;
}

async function linesOf(text: string): Promise<readonly string[]> {
  const place = await placeWith(text);
  return (await rejection(loadAt(place))).lines;
}

/** The ConfigError parseGlobalConfig throws. */
function parseError(text: string, file?: string): ConfigError {
  let err: unknown;
  try {
    parseGlobalConfig(text, file);
  } catch (thrown) {
    err = thrown;
  }
  expect(err).toBeInstanceOf(ConfigError);
  return err as ConfigError;
}

/** A YAML syntax line: the place, then one plain line of yaml's words, with no code frame. */
function expectSyntaxLine(line: string, label: string, row: number, column: number): void {
  const head = `${label}: line ${row}, column ${column}: `;
  expect(line.startsWith(head)).toBe(true);
  const words = line.slice(head.length);
  expect(words.trim().length).toBeGreaterThan(0);
  expect(words).not.toMatch(/[\r\n^]/);
  expect(words).not.toMatch(/ at line \d+, column \d+/);
}

const unknown = (label: string, path: string): string => `${label}: unknown key ${path}; it is kept but not used`;

const notFound = (label: string, shown: string): string =>
  `${label}: person.style file ${shown} is not found; no style is used`;

const cannotRead = (label: string, shown: string, code: string): string =>
  `${label}: person.style file ${shown} cannot be read (${code}); no style is used`;

const STYLE_TEXT = "# Style\n\nShort sentences. Plain words.\nViết ngắn gọn. Ünïcödé — ok.\r\nNo emoji.\n";

describe("item 1: parseGlobalConfig parses the fixture", () => {
  it("gives no warnings and the fixture's values as written", () => {
    const result = parseGlobalConfig(FIXTURE_TEXT);
    expect(result.warnings).toEqual([]);
    expect(result.config).toEqual(parseYaml(FIXTURE_TEXT));
  });

  it("holds the values the design names", () => {
    const { config } = parseGlobalConfig(FIXTURE_TEXT);
    expect(config.version).toBe(1);
    expect(config.person?.name).toBe("Son");
    expect(config.person?.github).toBe("son-nguyen-301");
    expect(config.person?.style).toBe("~/.hydraloop/style.md");
    expect(config.person?.timezone).toBe("Europe/Berlin");
    expect(config.approvers).toEqual(["son-nguyen-301"]);
    expect(config.github?.transport).toBe("rest");
    expect(config.defaults).toEqual({ review_rounds: 3, daily_limit: 30, stale_lock_minutes: 90, max_new_issues: 3 });
    expect(config.agents?.["claude-code"]?.command).toBe("claude -p");
    expect(config.models?.default).toBe("claude-code/sonnet");
    expect(config.never).toEqual(["push to the default branch", "publish to npm"]);
  });

  it("the fixture has every key in the issue's list, and approvers", () => {
    const data = parseYaml(FIXTURE_TEXT) as Data;
    for (const key of ["version", "person", "approvers", "notify", "github", "defaults", "agents", "models", "never"]) {
      expect(data).toHaveProperty(key);
      expect(GLOBAL_CONFIG_KEYS).toContain(key);
    }
  });

  it("fills no defaults", () => {
    expect(parseGlobalConfig("version: 1\n")).toEqual({ config: { version: 1 }, warnings: [] });
    expect(parseGlobalConfig("defaults:\n  daily_limit: 5\n").config).toEqual({ defaults: { daily_limit: 5 } });
  });

  it("reads no style file", () => {
    // No style.md exists, yet there is no warning: only the loader reads the style file.
    expect(parseGlobalConfig("person:\n  style: style.md\n")).toEqual({
      config: { person: { style: "style.md" } },
      warnings: [],
    });
  });
});

describe("item 2: loadGlobalConfig loads a copy of the fixture", () => {
  it("returns the config, path, home, style and stylePath", async () => {
    const place = await placeWith(FIXTURE_TEXT);
    await writeText(join(place.home, "style.md"), STYLE_TEXT);
    const result = await mustLoad(place);
    expect(result.config).toEqual(parseGlobalConfig(FIXTURE_TEXT).config);
    expect(result.warnings).toEqual([]);
    expect(result.home).toBe(place.home);
    expect(result.path).toBe(join(place.home, "config.yaml"));
    expect(isAbsolute(result.path)).toBe(true);
    expect(result.style).toBe(STYLE_TEXT);
    expect(result.stylePath).toBe(join(place.user, ".hydraloop", "style.md"));
  });

  it("the fixture's ~/ style path reads from userHome even when the home folder is elsewhere", async () => {
    const place = await freshPlace();
    const home = join(place.root, "elsewhere");
    await writeConfig(home, FIXTURE_TEXT);
    await writeText(join(place.user, ".hydraloop", "style.md"), STYLE_TEXT);
    const result = await mustLoad(place, home);
    expect(result.home).toBe(home);
    expect(result.style).toBe(STYLE_TEXT);
    expect(result.stylePath).toBe(join(place.user, ".hydraloop", "style.md"));
    expect(result.warnings).toEqual([]);
  });

  it("with no style file the fixture loads with one warning", async () => {
    const p = await placeWith(FIXTURE_TEXT);
    const result = await mustLoad(p);
    expect(result.config).toEqual(parseGlobalConfig(FIXTURE_TEXT).config);
    expect(result.warnings).toEqual([notFound(LABEL, "~/.hydraloop/style.md")]);
    expect(result.style).toBeNull();
    expect(result.stylePath).toBe(join(p.home, "style.md"));
  });

  it("a file with no person.style gives null for style and stylePath", async () => {
    const result = await loadText("version: 1\n");
    expect(result.config).toEqual({ version: 1 });
    expect(result.style).toBeNull();
    expect(result.stylePath).toBeNull();
    expect(result.warnings).toEqual([]);
  });

  it("GLOBAL_CONFIG_FILE is config.yaml", () => {
    expect(GLOBAL_CONFIG_FILE).toBe("config.yaml");
  });
});

describe("item 3: no file gives null", () => {
  it("config.yaml is missing from the home folder", async () => {
    const p = await freshPlace();
    await mkdir(p.home);
    expect(await loadAt(p)).toBeNull();
  });

  it("the home folder is missing", async () => {
    const p = await freshPlace();
    expect(await loadAt(p, join(p.root, "no-such-folder"))).toBeNull();
  });

  it("the HYDRALOOP_HOME folder is missing", async () => {
    const p = await freshPlace();
    const env: Env = { HYDRALOOP_HOME: join(p.root, "no-such-folder") };
    expect(await loadGlobalConfig({ env, userHome: p.user })).toBeNull();
  });

  it("<userHome>/.hydraloop is missing and HYDRALOOP_HOME is not set", async () => {
    const p = await freshPlace();
    expect(await loadGlobalConfig({ env: {}, userHome: p.user })).toBeNull();
  });
});

describe("item 4: the home folder", () => {
  it("hydraloopHome gives HYDRALOOP_HOME when it is set", async () => {
    const p = await freshPlace();
    const home = join(p.root, "hl");
    expect(hydraloopHome({ HYDRALOOP_HOME: home }, p.user)).toBe(home);
  });

  it("hydraloopHome falls back to <userHome>/.hydraloop", async () => {
    const p = await freshPlace();
    expect(hydraloopHome({}, p.user)).toBe(p.home);
    expect(hydraloopHome({ HYDRALOOP_HOME: undefined }, p.user)).toBe(p.home);
    expect(hydraloopHome({ OTHER: join(p.root, "x") }, p.user)).toBe(p.home);
  });

  it("hydraloopHome ignores a blank HYDRALOOP_HOME", async () => {
    const p = await freshPlace();
    expect(hydraloopHome({ HYDRALOOP_HOME: "" }, p.user)).toBe(p.home);
    expect(hydraloopHome({ HYDRALOOP_HOME: "   " }, p.user)).toBe(p.home);
    expect(hydraloopHome({ HYDRALOOP_HOME: "\t\n" }, p.user)).toBe(p.home);
  });

  it("hydraloopHome resolves a relative HYDRALOOP_HOME against the current folder", async () => {
    const p = await freshPlace();
    const home = join(p.root, "hl");
    const rel = relative(process.cwd(), home);
    expect(isAbsolute(rel)).toBe(false);
    expect(hydraloopHome({ HYDRALOOP_HOME: rel }, p.user)).toBe(home);
  });

  it("hydraloopHome gives an absolute path for a userHome with a trailing slash", async () => {
    const p = await freshPlace();
    expect(hydraloopHome({}, p.user + sep)).toBe(p.home);
  });

  it("HYDRALOOP_HOME moves the folder the loader reads", async () => {
    const p = await freshPlace();
    const home = join(p.root, "moved");
    await writeConfig(home, "version: 1\n");
    await writeConfig(p.home, "version: 2\n");
    const result = await loadGlobalConfig({ env: { HYDRALOOP_HOME: home }, userHome: p.user });
    expect(result?.config).toEqual({ version: 1 });
    expect(result?.home).toBe(home);
    expect(result?.path).toBe(join(home, "config.yaml"));
  });

  it("a blank HYDRALOOP_HOME is ignored by the loader", async () => {
    const p = await freshPlace();
    await writeConfig(p.home, "version: 2\n");
    const result = await loadGlobalConfig({ env: { HYDRALOOP_HOME: "  " }, userHome: p.user });
    expect(result?.config).toEqual({ version: 2 });
    expect(result?.home).toBe(p.home);
  });

  it("options.home wins over HYDRALOOP_HOME", async () => {
    const p = await freshPlace();
    const fromEnv = join(p.root, "env");
    const fromOption = join(p.root, "option");
    await writeConfig(fromEnv, "version: 1\n");
    await writeConfig(fromOption, "version: 3\n");
    const result = await loadGlobalConfig({ home: fromOption, env: { HYDRALOOP_HOME: fromEnv }, userHome: p.user });
    expect(result?.config).toEqual({ version: 3 });
    expect(result?.home).toBe(fromOption);
  });

  it("a relative HYDRALOOP_HOME gives an absolute home and path", async () => {
    const p = await freshPlace();
    const home = join(p.root, "rel");
    await writeConfig(home, "version: 1\n");
    const result = await loadGlobalConfig({ env: { HYDRALOOP_HOME: relative(process.cwd(), home) }, userHome: p.user });
    expect(result?.home).toBe(home);
    expect(result?.path).toBe(join(home, "config.yaml"));
  });

  it("a relative options.home gives an absolute home and path", async () => {
    const p = await freshPlace();
    const home = join(p.root, "rel");
    await writeConfig(home, "version: 1\n");
    const result = await loadGlobalConfig({ home: relative(process.cwd(), home), env: {}, userHome: p.user });
    expect(result?.home).toBe(home);
    expect(result?.path).toBe(join(home, "config.yaml"));
  });
});

describe("item 5: a file that cannot be read", () => {
  it("a folder named config.yaml throws cannot read it (EISDIR)", async () => {
    const p = await freshPlace();
    await mkdir(join(p.home, "config.yaml"), { recursive: true });
    const error = await rejection(loadAt(p));
    expect(error.lines).toEqual([`${LABEL}: cannot read it (EISDIR)`]);
  });

  it("a home folder that is a file throws cannot read it (ENOTDIR), not null", async () => {
    const p = await freshPlace();
    await writeFile(p.home, "not a folder\n", "utf8");
    const error = await rejection(loadAt(p));
    expect(error.lines).toEqual([`${LABEL}: cannot read it (ENOTDIR)`]);
  });
});

describe("item 6: the label", () => {
  it("shows ~ when the file is inside userHome", async () => {
    const p = await placeWith("defaults:\n  daily_limit: 0\n");
    expect((await rejection(loadAt(p))).lines).toEqual([`${LABEL}: defaults.daily_limit must be 1 or more`]);
  });

  it("shows ~ for a home folder elsewhere inside userHome", async () => {
    const p = await freshPlace();
    const home = join(p.user, "config", "hl");
    await writeConfig(home, "defaults:\n  daily_limit: 0\n");
    expect((await rejection(loadAt(p, home))).lines).toEqual([
      "~/config/hl/config.yaml: defaults.daily_limit must be 1 or more",
    ]);
  });

  it("shows ~ when userHome has a trailing slash", async () => {
    const p = await placeWith("defaults:\n  daily_limit: 0\n");
    const error = await rejection(loadGlobalConfig({ home: p.home, env: {}, userHome: p.user + sep }));
    expect(error.lines).toEqual([`${LABEL}: defaults.daily_limit must be 1 or more`]);
  });

  it("shows ~ when userHome is relative", async () => {
    const p = await placeWith("defaults:\n  daily_limit: 0\n");
    const error = await rejection(
      loadGlobalConfig({ home: p.home, env: {}, userHome: relative(process.cwd(), p.user) }),
    );
    expect(error.lines).toEqual([`${LABEL}: defaults.daily_limit must be 1 or more`]);
  });

  it("a relative userHome still gives an absolute home and path", async () => {
    const p = await placeWith("version: 1\n");
    const result = await loadGlobalConfig({ env: {}, userHome: relative(process.cwd(), p.user) });
    expect(result?.home).toBe(p.home);
    expect(result?.path).toBe(join(p.home, "config.yaml"));
  });

  it("shows the absolute path when the file is outside userHome", async () => {
    const p = await freshPlace();
    const home = join(p.root, "outside");
    await writeConfig(home, "defaults:\n  daily_limit: 0\n");
    expect((await rejection(loadAt(p, home))).lines).toEqual([
      `${join(home, "config.yaml")}: defaults.daily_limit must be 1 or more`,
    ]);
  });

  it("a folder whose name starts with userHome is not inside it (/home/sonia is not in /home/son)", async () => {
    const p = await freshPlace();
    const son = join(p.root, "son");
    const home = join(p.root, "sonia", ".hydraloop");
    await mkdir(son);
    await writeConfig(home, "defaults:\n  daily_limit: 0\n");
    const error = await rejection(loadGlobalConfig({ home, env: {}, userHome: son }));
    expect(error.lines).toEqual([`${join(home, "config.yaml")}: defaults.daily_limit must be 1 or more`]);
  });

  it("the read error uses the label too", async () => {
    const p = await freshPlace();
    const home = join(p.root, "outside");
    await mkdir(join(home, "config.yaml"), { recursive: true });
    expect((await rejection(loadAt(p, home))).lines).toEqual([`${join(home, "config.yaml")}: cannot read it (EISDIR)`]);
  });

  it("parseGlobalConfig uses config.yaml when it gets no file name", () => {
    expect(parseError("defaults:\n  daily_limit: 0\n").lines).toEqual([
      "config.yaml: defaults.daily_limit must be 1 or more",
    ]);
  });

  it("parseGlobalConfig uses the file name it is given, in lines and warnings", () => {
    expect(parseError("defaults:\n  daily_limit: 0\n", "x.yaml").lines).toEqual([
      "x.yaml: defaults.daily_limit must be 1 or more",
    ]);
    expect(parseGlobalConfig("colour: blue\n", "x.yaml").warnings).toEqual([unknown("x.yaml", "colour")]);
  });
});

describe("item 7: empty files, non-maps and YAML errors", () => {
  it("an empty file is an empty config with no warnings", async () => {
    const result = await loadText("");
    expect(result.config).toEqual({});
    expect(result.warnings).toEqual([]);
    expect(result.style).toBeNull();
    expect(result.stylePath).toBeNull();
  });

  it("a file of only comments is an empty config with no warnings", async () => {
    const result = await loadText("# version: 1\n# person:\n#   name: Son\n");
    expect(result.config).toEqual({});
    expect(result.warnings).toEqual([]);
  });

  it("a file of only blank lines is an empty config", async () => {
    expect((await loadText("\n  \n\n")).config).toEqual({});
  });

  it("parseGlobalConfig gives the same for an empty text", () => {
    expect(parseGlobalConfig("")).toEqual({ config: {}, warnings: [] });
    expect(parseGlobalConfig("# only a comment\n")).toEqual({ config: {}, warnings: [] });
  });

  it("a top-level list is not a map", async () => {
    expect(await linesOf("- a\n- b\n")).toEqual([`${LABEL}: must be a map of keys, not a list`]);
  });

  it("a top-level number, text or true is not a map", async () => {
    expect(await linesOf("5\n")).toEqual([`${LABEL}: must be a map of keys, not a number`]);
    expect(await linesOf("hello\n")).toEqual([`${LABEL}: must be a map of keys, not text`]);
    expect(await linesOf("true\n")).toEqual([`${LABEL}: must be a map of keys, not true or false`]);
  });

  it("a duplicate key names its line and column", async () => {
    const lines = await linesOf("version: 1\nversion: 2\n");
    expect(lines).toHaveLength(1);
    expectSyntaxLine(lines[0]!, LABEL, 2, 1);
  });

  it("a bad indent names its line and column", async () => {
    const lines = await linesOf("person:\n    name: Son\n  github: son\n");
    expect(lines).toHaveLength(1);
    expectSyntaxLine(lines[0]!, LABEL, 3, 1);
  });

  it("a syntax error gives no schema lines", async () => {
    const lines = await linesOf("version: 0\nversion: 0\n");
    expect(lines).toHaveLength(1);
    expectSyntaxLine(lines[0]!, LABEL, 2, 1);
  });

  it("two documents give the plain line", async () => {
    expect(await linesOf("version: 1\n---\nversion: 2\n")).toEqual([
      `${LABEL}: line 2, column 1: the file holds more than one document; keep one`,
    ]);
  });

  it("an alias to a missing anchor gives one line naming the alias", async () => {
    const lines = await linesOf("person:\n  name: *nope\n");
    expect(lines).toHaveLength(1);
    expect(lines[0]!.startsWith(`${LABEL}: `)).toBe(true);
    expect(lines[0]).toContain("nope");
  });

  it("parseGlobalConfig gives the D-013 lines with its file name", () => {
    expect(parseError("- a\n").lines).toEqual(["config.yaml: must be a map of keys, not a list"]);
    const lines = parseError("version: 1\nversion: 2\n").lines;
    expect(lines).toHaveLength(1);
    expectSyntaxLine(lines[0]!, "config.yaml", 2, 1);
  });

  it("a bad value through the loader gives the same line as parseGlobalConfig, with the label", async () => {
    const text = "person:\n  timezone: Mars/Base\n";
    expect(await linesOf(text)).toEqual(
      parseError(text).lines.map((line) => line.replace(/^config\.yaml: /, `${LABEL}: `)),
    );
    expect(await linesOf(text)).toEqual([
      `${LABEL}: person.timezone must be a time zone such as UTC or Europe/Berlin`,
    ]);
  });
});

describe("item 9: unknown keys warn and are kept", () => {
  const TEXT =
    "colour: blue\n" +
    "person:\n  name: Son\n  nickname: S\n" +
    "notify:\n  channel: ntfy\n  room: builds\n" +
    "github:\n  transport: rest\n  proxy: none\n" +
    "agents:\n" +
    "  claude-code:\n    command: claude -p\n    flags: --verbose\n" +
    "  codex:\n    command: codex exec\n    model: x\n" +
    "defaults:\n  weekly: 9\n" +
    "models:\n  extra: 1\n  effort:\n    small: low\n  roles:\n    planner: claude-code/opus\n" +
    "later: 1\n";

  it("each unknown key gives one warning, in file order", () => {
    expect(parseGlobalConfig(TEXT).warnings).toEqual([
      unknown("config.yaml", "colour"),
      unknown("config.yaml", "person.nickname"),
      unknown("config.yaml", "notify.room"),
      unknown("config.yaml", "github.proxy"),
      unknown("config.yaml", "agents.claude-code.flags"),
      unknown("config.yaml", "agents.codex.model"),
      unknown("config.yaml", "defaults.weekly"),
      unknown("config.yaml", "models.extra"),
      unknown("config.yaml", "later"),
    ]);
  });

  it("the loader gives the same warnings with the label", async () => {
    const result = await loadText(TEXT);
    expect(result.warnings).toEqual(parseGlobalConfig(TEXT).warnings.map((w) => w.replace(/^config\.yaml: /, `${LABEL}: `)));
  });

  it("the unknown values stay in the config", () => {
    const config = parseGlobalConfig(TEXT).config as unknown as Data;
    expect(config.colour).toBe("blue");
    expect(config.later).toBe(1);
    expect(config.person).toEqual({ name: "Son", nickname: "S" });
    expect(config.notify).toEqual({ channel: "ntfy", room: "builds" });
    expect((config.agents as Data)["claude-code"]).toEqual({ command: "claude -p", flags: "--verbose" });
    expect(config.defaults).toEqual({ weekly: 9 });
  });

  it("agent names never warn", () => {
    const text = "agents:\n  claude-code:\n    command: claude -p\n  some-new-agent:\n    command: run\n";
    expect(parseGlobalConfig(text).warnings).toEqual([]);
  });

  it("keys inside models.effort, models.roles and models.advisor do not warn", () => {
    const text =
      "models:\n  effort:\n    huge: max\n  roles:\n    planner: claude-code/opus\n  advisor:\n    model: claude-code/opus\n    extra: 1\n";
    expect(parseGlobalConfig(text).warnings).toEqual([]);
  });

  it("notify as a channel name, approvers and never give no warning", () => {
    expect(parseGlobalConfig("notify: ntfy\napprovers: [son]\nnever: [x]\n").warnings).toEqual([]);
  });

  it("an odd unknown key is in brackets", () => {
    expect(parseGlobalConfig('"a.b": 1\nperson:\n  "x y": 2\n').warnings).toEqual([
      unknown("config.yaml", '["a.b"]'),
      unknown("config.yaml", 'person["x y"]'),
    ]);
  });

  it("an unknown tag is a YAML warning with its line and column, before the unknown keys", () => {
    const result = parseGlobalConfig("person:\n  name: !foo Son\ncolour: blue\n");
    expect(result.config.person?.name).toBe("Son");
    expect(result.warnings).toHaveLength(2);
    expectSyntaxLine(result.warnings[0]!, "config.yaml", 2, 9);
    expect(result.warnings[0]).toContain("!foo");
    expect(result.warnings[1]).toBe(unknown("config.yaml", "colour"));
  });
});

describe("item 10: the style file", () => {
  it("a relative path reads from the home folder", async () => {
    const p = await placeWith("person:\n  style: style.md\n");
    await writeText(join(p.home, "style.md"), STYLE_TEXT);
    const result = await mustLoad(p);
    expect(result.style).toBe(STYLE_TEXT);
    expect(result.stylePath).toBe(join(p.home, "style.md"));
    expect(result.warnings).toEqual([]);
  });

  it("a relative path reads from the home folder when the home folder is moved", async () => {
    const p = await freshPlace();
    const home = join(p.root, "moved");
    await writeConfig(home, "person:\n  style: notes/style.md\n");
    await writeText(join(home, "notes", "style.md"), STYLE_TEXT);
    const result = await loadGlobalConfig({ env: { HYDRALOOP_HOME: home }, userHome: p.user });
    expect(result?.style).toBe(STYLE_TEXT);
    expect(result?.stylePath).toBe(join(home, "notes", "style.md"));
  });

  it("a ~/ path reads from userHome", async () => {
    const p = await placeWith("person:\n  style: ~/notes/style.md\n");
    await writeText(join(p.user, "notes", "style.md"), STYLE_TEXT);
    const result = await mustLoad(p);
    expect(result.style).toBe(STYLE_TEXT);
    expect(result.stylePath).toBe(join(p.user, "notes", "style.md"));
    expect(result.warnings).toEqual([]);
  });

  it("an absolute path stays", async () => {
    const p = await freshPlace();
    const file = join(p.root, "shared", "style.md");
    await writeConfig(p.home, `person:\n  style: ${file}\n`);
    await writeText(file, STYLE_TEXT);
    const result = await mustLoad(p);
    expect(result.style).toBe(STYLE_TEXT);
    expect(result.stylePath).toBe(file);
  });

  it("~user/... is not expanded: it resolves against the home folder", async () => {
    const p = await placeWith("person:\n  style: ~son/style.md\n");
    await writeText(join(p.home, "~son", "style.md"), STYLE_TEXT);
    const result = await mustLoad(p);
    expect(result.style).toBe(STYLE_TEXT);
    expect(result.stylePath).toBe(join(p.home, "~son", "style.md"));
  });

  it("the text is kept as is, line ends and all", async () => {
    const text = "  lead space\r\nno end";
    const p = await placeWith("person:\n  style: style.md\n");
    await writeText(join(p.home, "style.md"), text);
    expect((await mustLoad(p)).style).toBe(text);
  });

  it("an empty style file gives empty text, not null", async () => {
    const p = await placeWith("person:\n  style: style.md\n");
    await writeText(join(p.home, "style.md"), "");
    const result = await mustLoad(p);
    expect(result.style).toBe("");
    expect(result.warnings).toEqual([]);
  });

  it("a missing relative style file is a warning, and style is null", async () => {
    const p = await placeWith("person:\n  style: style.md\n");
    const result = await mustLoad(p);
    expect(result.warnings).toEqual([notFound(LABEL, "~/.hydraloop/style.md")]);
    expect(result.style).toBeNull();
    expect(result.stylePath).toBe(join(p.home, "style.md"));
    expect(result.config.person?.style).toBe("style.md");
  });

  it("a missing ~/ style file is a warning with the ~ path", async () => {
    const p = await placeWith("person:\n  style: ~/notes/style.md\n");
    const result = await mustLoad(p);
    expect(result.warnings).toEqual([notFound(LABEL, "~/notes/style.md")]);
    expect(result.style).toBeNull();
    expect(result.stylePath).toBe(join(p.user, "notes", "style.md"));
  });

  it("a missing absolute style file inside userHome is shown with ~", async () => {
    const p = await freshPlace();
    const file = join(p.user, "notes", "style.md");
    await writeConfig(p.home, `person:\n  style: ${file}\n`);
    const result = await mustLoad(p);
    expect(result.warnings).toEqual([notFound(LABEL, "~/notes/style.md")]);
    expect(result.stylePath).toBe(file);
  });

  it("a missing style file outside userHome is shown in full, with the full label", async () => {
    const p = await freshPlace();
    const home = join(p.root, "outside");
    await writeConfig(home, "person:\n  style: style.md\n");
    const result = await mustLoad(p, home);
    expect(result.warnings).toEqual([notFound(join(home, "config.yaml"), join(home, "style.md"))]);
    expect(result.style).toBeNull();
  });

  it("a style file in a missing folder is not found", async () => {
    const p = await placeWith("person:\n  style: gone/style.md\n");
    const result = await mustLoad(p);
    expect(result.warnings).toEqual([notFound(LABEL, "~/.hydraloop/gone/style.md")]);
    expect(result.style).toBeNull();
  });

  it("a style path that is a folder is the cannot be read warning", async () => {
    const p = await placeWith("person:\n  style: styles\n");
    await mkdir(join(p.home, "styles"));
    const result = await mustLoad(p);
    expect(result.warnings).toEqual([cannotRead(LABEL, "~/.hydraloop/styles", "EISDIR")]);
    expect(result.style).toBeNull();
    expect(result.stylePath).toBe(join(p.home, "styles"));
  });

  it('style: "~" is userHome itself, a folder, so it cannot be read', async () => {
    // A bare ~ is YAML for null, so the value is quoted.
    const p = await placeWith('person:\n  style: "~"\n');
    const result = await mustLoad(p);
    expect(result.warnings).toEqual([cannotRead(LABEL, "~", "EISDIR")]);
    expect(result.style).toBeNull();
    expect(result.stylePath).toBe(p.user);
  });

  it("the style warning comes after the YAML warnings and the unknown keys", async () => {
    const p = await placeWith("person:\n  name: !foo Son\n  style: style.md\ncolour: blue\n");
    const result = await mustLoad(p);
    expect(result.warnings).toHaveLength(3);
    expectSyntaxLine(result.warnings[0]!, LABEL, 2, 9);
    expect(result.warnings[1]).toBe(unknown(LABEL, "colour"));
    expect(result.warnings[2]).toBe(notFound(LABEL, "~/.hydraloop/style.md"));
  });

  it("no style problem throws", async () => {
    const p = await freshPlace();
    const styles = ["style.md", "~/none.md", join(p.root, "none.md"), "~"];
    for (const [index, style] of styles.entries()) {
      const home = join(p.root, `home-${index}`);
      await writeConfig(home, `person:\n  style: ${JSON.stringify(style)}\n`);
      const result = await loadAt(p, home);
      expect(result).not.toBeNull();
      expect(result?.style).toBeNull();
      expect(result?.warnings).toHaveLength(1);
    }
  });
});
