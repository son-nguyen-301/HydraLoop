// Acceptance tests for HL-202 items 1 to 9: load hydraloop.yaml from the repo
// root with clear errors. The cases and lines come from
// .hydraloop/specs/HL-202/spec.md and design.md.
// Each file a test needs goes in a fresh temp folder, removed after the test.
import { readFileSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parse as parseYaml } from 'yaml'
import {
  ConfigError,
  EXIT_CODES,
  HydraError,
  REPO_CONFIG_FILE,
  issueLines,
  loadRepoConfig,
  parseRepoConfig,
  repoConfigSchema,
  toHydraError,
} from '../../../src/core/index.js'
import type { LoadedRepoConfig } from '../../../src/core/index.js'

type Data = Record<string, unknown>

// The file name is written out here, so a wrong REPO_CONFIG_FILE cannot hide.
const FILE = 'hydraloop.yaml'

const HOMEREEL = fileURLToPath(new URL('../../fixtures/config/homereel.yaml', import.meta.url))
const BROKEN = fileURLToPath(new URL('../../fixtures/config/broken.yaml', import.meta.url))
const OWN_CONFIG = fileURLToPath(new URL('../../../hydraloop.yaml', import.meta.url))
const BROKEN_TEXT = readFileSync(BROKEN, 'utf8')

// The three required keys, as YAML. Most cases add lines to this.
const BASE = 'repo: son-nguyen-301/HydraLoop\nowner: son-nguyen-301\nid: HL\n'

const folders: string[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function freshDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'hl-202-'))
  folders.push(dir)
  return dir
}

/** A fresh folder holding `text` as hydraloop.yaml. */
async function repoWith(text: string): Promise<string> {
  const dir = await freshDir()
  await writeFile(join(dir, FILE), text, 'utf8')
  return dir
}

async function load(text: string): Promise<LoadedRepoConfig> {
  return loadRepoConfig(await repoWith(text))
}

/** The ConfigError a load throws. Checks the parts every bad config shares. */
async function rejection(promise: Promise<unknown>): Promise<ConfigError> {
  const err = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  expect(err).toBeInstanceOf(ConfigError)
  const error = err as ConfigError
  expect(error.code).toBe('CONFIG_INVALID')
  expect(error.lines.length).toBeGreaterThan(0)
  expect(error.message).toBe(error.lines.join('; '))
  for (const line of error.lines) expect(line).not.toMatch(/[\r\n]/)
  return error
}

async function linesOf(text: string): Promise<readonly string[]> {
  return (await rejection(load(text))).lines
}

async function warningsOf(text: string): Promise<string[]> {
  return (await load(text)).warnings
}

/** The ConfigError parseRepoConfig throws. */
function parseError(text: string, file?: string): ConfigError {
  let err: unknown
  try {
    parseRepoConfig(text, file)
  } catch (thrown) {
    err = thrown
  }
  expect(err).toBeInstanceOf(ConfigError)
  return err as ConfigError
}

/** A YAML syntax line: the place, then one plain line of yaml's words, with no code frame. */
function expectSyntaxLine(line: string, row: number, column: number): void {
  const head = `${FILE}: line ${row}, column ${column}: `
  expect(line.startsWith(head)).toBe(true)
  const words = line.slice(head.length)
  expect(words.trim().length).toBeGreaterThan(0)
  expect(words).not.toMatch(/[\r\n^]/)
  expect(words).not.toMatch(/ at line \d+, column \d+/)
  expect(words.endsWith(':')).toBe(false)
}

const unknown = (path: string): string => `${FILE}: unknown key ${path}; it is kept but not used`

describe('item 1: a good file loads', () => {
  it('homereel.yaml gives the config, no warnings and the absolute path', async () => {
    const dir = await freshDir()
    await copyFile(HOMEREEL, join(dir, FILE))
    const result: LoadedRepoConfig = await loadRepoConfig(dir)
    expect(result.config.id).toBe('HR')
    expect(result.config.limits.daily).toBe(20)
    expect(result.config.memory.dir).toBe('.hydraloop/memory')
    expect(result.warnings).toEqual([])
    expect(isAbsolute(result.path)).toBe(true)
    expect(result.path).toBe(resolve(dir, FILE))
  })

  it("the config is the schema's output for the file", async () => {
    const dir = await freshDir()
    await copyFile(HOMEREEL, join(dir, FILE))
    const text = await readFile(HOMEREEL, 'utf8')
    const result = await loadRepoConfig(dir)
    expect(result.config).toEqual(repoConfigSchema.parse(parseYaml(text)))
  })

  it("this repo's own hydraloop.yaml gives planning sprint and no warnings", async () => {
    const dir = await freshDir()
    await copyFile(OWN_CONFIG, join(dir, FILE))
    const result = await loadRepoConfig(dir)
    expect(result.config.planning).toBe('sprint')
    expect(result.config.id).toBe('HL')
    expect(result.config.limits.daily).toBe(30)
    expect(result.warnings).toEqual([])
  })

  it('a relative folder still gives the absolute path', async () => {
    const dir = await repoWith(BASE)
    const result = await loadRepoConfig(relative(process.cwd(), dir))
    expect(isAbsolute(result.path)).toBe(true)
    expect(result.path).toBe(resolve(dir, FILE))
  })

  it('a file with only the required keys gets the defaults', async () => {
    const result = await load(BASE)
    expect(result.config.limits).toEqual({
      daily: 30,
      review_rounds: 3,
      stale_lock_minutes: 90,
      max_new_issues: 3,
    })
    expect(result.config.merge).toEqual({ wait_for_ci: true })
    expect(result.config.memory).toEqual({ dir: '.hydraloop/memory' })
    expect(result.config.shape).toEqual({ review_rounds: 2 })
    expect(result.warnings).toEqual([])
  })
})

const BROKEN_LINES = [
  `${FILE}: owner is required`,
  `${FILE}: notify.channel must be one of: agent-push, ntfy, telegram, none`,
  `${FILE}: trigger must be one of: claude-routine, github-actions, local`,
  `${FILE}: checks[1] must be text, not a number`,
  `${FILE}: limits.daily must be a number, not text`,
  `${FILE}: shape is empty; give it keys or remove the line`,
  `${FILE}: run.timeout must be a duration such as 60s, 30m or 2h`,
]

async function brokenRepo(): Promise<string> {
  const dir = await freshDir()
  await copyFile(BROKEN, join(dir, FILE))
  return dir
}

describe('item 2: broken.yaml gives the exact lines', () => {
  it('broken.yaml holds the problems the spec lists', async () => {
    const data = parseYaml(BROKEN_TEXT) as Data
    expect('owner' in data).toBe(false)
    expect(data.limits).toEqual({ daily: 'many' })
    expect(data.trigger).toBe('nightly')
    expect(data.notify).toEqual({ channel: 'email' })
    expect('shape' in data).toBe(true)
    expect(data.shape).toBeNull()
    expect((data.run as Data).timeout).toBe('1h30m')
    expect(typeof (data.checks as unknown[])[1]).toBe('number')
  })

  it("the lines are exact, in the schema's order, and the message joins them with '; '", async () => {
    const error = await rejection(loadRepoConfig(await brokenRepo()))
    expect(error.lines).toEqual(BROKEN_LINES)
    expect(error.message).toBe(BROKEN_LINES.join('; '))
  })

  it('the error is a HydraError with code CONFIG_INVALID and exit code 20', async () => {
    const error = await rejection(loadRepoConfig(await brokenRepo()))
    expect(error).toBeInstanceOf(HydraError)
    expect(error.code).toBe('CONFIG_INVALID')
    expect(error.exitCode).toBe(20)
    expect(EXIT_CODES.CONFIG_INVALID).toBe(20)
    expect(error.name).toBe('HydraError')
    expect(toHydraError(error)).toBe(error)
  })

  it('an unknown key in a file that fails gives no line', async () => {
    // broken.yaml holds colour: blue. A failing file reports no warnings.
    const error = await rejection(loadRepoConfig(await brokenRepo()))
    expect(error.lines.some((line: string) => line.includes('colour'))).toBe(false)
    expect(await linesOf('repo: son-nguyen-301/HydraLoop\nid: HL\ncolour: blue\n')).toEqual([
      `${FILE}: owner is required`,
    ])
  })

  it('a ConfigError built by hand joins its lines and keeps the cause', () => {
    const cause = new Error('inner')
    const error = new ConfigError(['a.yaml: x is required', 'a.yaml: y is required'], { cause })
    expect(error.lines).toEqual(['a.yaml: x is required', 'a.yaml: y is required'])
    expect(error.message).toBe('a.yaml: x is required; a.yaml: y is required')
    expect(error.code).toBe('CONFIG_INVALID')
    expect(error.exitCode).toBe(20)
    expect(error.cause).toBe(cause)
    expect(error).toBeInstanceOf(HydraError)
  })
})

describe('item 3: a YAML syntax error names its line and column', () => {
  it('a bad indent', async () => {
    const lines = await linesOf(BASE + 'limits:\n    daily: 5\n  review_rounds: 3\n')
    expect(lines).toHaveLength(1)
    expectSyntaxLine(lines[0]!, 6, 1)
  })

  it('a duplicate key', async () => {
    const lines = await linesOf(BASE + 'owner: son\n')
    expect(lines).toHaveLength(1)
    expectSyntaxLine(lines[0]!, 4, 1)
  })

  it('an unclosed quote', async () => {
    const lines = await linesOf(BASE + 'person: "Son\nbase: main\n')
    expect(lines).toHaveLength(1)
    expectSyntaxLine(lines[0]!, 6, 1)
  })

  it('a tab used as indent', async () => {
    const lines = await linesOf(BASE + 'limits:\n\tdaily: 5\n')
    expect(lines).toHaveLength(1)
    expectSyntaxLine(lines[0]!, 5, 1)
  })

  it('two syntax errors give two lines, in file order', async () => {
    const lines = await linesOf(BASE + 'owner: son\nlimits:\n\tdaily: 5\n')
    expect(lines).toHaveLength(2)
    expectSyntaxLine(lines[0]!, 4, 1)
    expectSyntaxLine(lines[1]!, 6, 1)
  })

  it('a file with a syntax error reports no schema lines', async () => {
    // No owner, no id and a bad limits.daily: the schema would give three lines.
    const lines = await linesOf('repo: a/b\nrepo: c/d\nlimits:\n  daily: many\n')
    expect(lines).toHaveLength(1)
    expectSyntaxLine(lines[0]!, 2, 1)
  })

  it("two documents give a plain line, not yaml's developer hint", async () => {
    expect(await linesOf(BASE + '---\nrepo: c/d\n')).toEqual([
      `${FILE}: line 4, column 1: the file holds more than one document; keep one`,
    ])
  })
})

describe('item 4: other ways the YAML can fail', () => {
  it('an alias to a missing anchor gives one line naming the alias', async () => {
    const lines = await linesOf(BASE + 'person: *nope\n')
    expect(lines).toHaveLength(1)
    expect(lines[0]!.startsWith(`${FILE}: `)).toBe(true)
    expect(lines[0]).toContain('nope')
  })

  it('an empty file is empty', async () => {
    expect(await linesOf('')).toEqual([`${FILE}: the file is empty`])
  })

  it('a file of only comments is empty', async () => {
    expect(await linesOf('# just a comment\n\n# another\n')).toEqual([`${FILE}: the file is empty`])
  })

  it('a file of only blank lines is empty', async () => {
    expect(await linesOf('\n  \n\n')).toEqual([`${FILE}: the file is empty`])
  })

  it('a top-level list is not a map', async () => {
    expect(await linesOf('- a\n- b\n')).toEqual([`${FILE}: must be a map of keys, not a list`])
  })

  it('a top-level number, text or true is not a map', async () => {
    expect(await linesOf('5\n')).toEqual([`${FILE}: must be a map of keys, not a number`])
    expect(await linesOf('hello\n')).toEqual([`${FILE}: must be a map of keys, not text`])
    expect(await linesOf('true\n')).toEqual([`${FILE}: must be a map of keys, not true or false`])
  })

  it('an unknown tag is a warning with its line and column, and the file loads', async () => {
    const result = await load(BASE + 'person: !foo Son\n')
    expect(result.config.person).toBe('Son')
    expect(result.warnings).toHaveLength(1)
    expectSyntaxLine(result.warnings[0]!, 4, 9)
    expect(result.warnings[0]).toContain('!foo')
  })
})

describe('item 5: a file that cannot be read', () => {
  it('no hydraloop.yaml in the folder', async () => {
    const dir = await freshDir()
    const error = await rejection(loadRepoConfig(dir))
    expect(error.lines).toEqual([`${FILE}: not found in ${dir}`])
  })

  it('a folder that does not exist', async () => {
    const dir = join(await freshDir(), 'no-such-folder')
    const error = await rejection(loadRepoConfig(dir))
    expect(error.lines).toEqual([`${FILE}: not found in ${dir}`])
  })

  it('a folder named hydraloop.yaml', async () => {
    const dir = await freshDir()
    await mkdir(join(dir, FILE))
    const error = await rejection(loadRepoConfig(dir))
    expect(error.lines).toHaveLength(1)
    expect(error.lines[0]).toMatch(/^hydraloop\.yaml: cannot read it \(E[A-Z]+\)$/)
  })
})

const BLOCK_BASES: Record<string, string> = {
  notify: 'notify:\n  channel: ntfy\n',
  rules: 'rules:\n',
  limits: 'limits:\n',
  merge: 'merge:\n',
  models: 'models:\n',
  memory: 'memory:\n',
  shape: 'shape:\n',
  run: 'run:\n  start: npm start\n',
  ops: 'ops:\n',
  after_merge: 'after_merge:\n  wait_for: deploy\n',
}

describe('item 6: unknown keys warn and still load', () => {
  const TEXT =
    BASE +
    'colour: blue\n' +
    'merge:\n  wait_for_cl: false\n' +
    'limits:\n  daily: 5\n  weekly: 9\n' +
    'notify:\n  channel: ntfy\n  room: builds\n' +
    'run:\n  start: npm start\n  port: 3000\n' +
    'models:\n  effort:\n    small: low\n  roles:\n    planner: claude-code/opus\n' +
    'later: 1\n'

  it('each unknown key gives one warning, in file order', async () => {
    expect(await warningsOf(TEXT)).toEqual([
      unknown('colour'),
      unknown('merge.wait_for_cl'),
      unknown('limits.weekly'),
      unknown('notify.room'),
      unknown('run.port'),
      unknown('later'),
    ])
  })

  it('the unknown values stay in the config, and the defaults still fill', async () => {
    const config = (await load(TEXT)).config as unknown as Data
    expect(config.colour).toBe('blue')
    expect(config.later).toBe(1)
    expect(config.merge).toEqual({ wait_for_cl: false, wait_for_ci: true })
    expect((config.limits as Data).weekly).toBe(9)
    expect((config.limits as Data).daily).toBe(5)
    expect(config.notify).toEqual({ channel: 'ntfy', room: 'builds' })
    expect((config.run as Data).port).toBe(3000)
    expect((config.models as Data).effort).toEqual({ small: 'low' })
  })

  for (const [block, base] of Object.entries(BLOCK_BASES)) {
    it(`an unknown key in ${block} warns`, async () => {
      expect(await warningsOf(BASE + base + '  extra: 1\n')).toEqual([unknown(`${block}.extra`)])
    })
  }

  it('keys in models.effort and models.roles do not warn', async () => {
    const text =
      BASE +
      'models:\n  effort:\n    small: low\n    huge: max\n  roles:\n    planner: claude-code/opus\n'
    expect(await warningsOf(text)).toEqual([])
  })

  it('keys inside models.advisor and models.escalate do not warn', async () => {
    const text =
      BASE +
      'models:\n  advisor:\n    model: claude-code/opus\n    extra: 1\n  escalate:\n    to: claude-code/opus\n    extra: 2\n'
    expect(await warningsOf(text)).toEqual([])
  })

  it('notify as a channel name gives no warning', async () => {
    expect(await warningsOf(BASE + 'notify: ntfy\n')).toEqual([])
  })

  it('a file with only known keys gives no warnings', async () => {
    expect(await warningsOf(BASE + 'limits:\n  daily: 5\nmerge:\n  method: squash\n')).toEqual([])
  })
})

describe('item 7: union lines pick the right branch', () => {
  const cases: [string, string, string][] = [
    [
      'notify: email',
      BASE + 'notify: email\n',
      'notify must be one of: agent-push, ntfy, telegram, none',
    ],
    [
      'notify: { channel: ntfy, server: 3 }',
      BASE + 'notify:\n  channel: ntfy\n  server: 3\n',
      'notify.server must be text, not a number',
    ],
    ['run.timeout: 0', BASE + 'run:\n  start: x\n  timeout: 0\n', 'run.timeout must be 1 or more'],
    [
      'models.advisor: opus',
      BASE + 'models:\n  advisor: opus\n',
      'models.advisor must be agent/model',
    ],
    [
      'models.advisor: { max_per_run: 0 }',
      BASE + 'models:\n  advisor:\n    max_per_run: 0\n',
      'models.advisor.max_per_run must be 1 or more',
    ],
    [
      'after_merge.done_when: 5 (no branch fits)',
      BASE + 'after_merge:\n  wait_for: deploy\n  done_when: 5\n',
      'after_merge.done_when must be text or a map of keys, not a number',
    ],
    [
      'run.timeout: true (no branch fits)',
      BASE + 'run:\n  start: x\n  timeout: true\n',
      'run.timeout must be a whole number or text, not true or false',
    ],
    [
      'after_merge.every: 1h30m',
      BASE + 'after_merge:\n  wait_for: deploy\n  every: 1h30m\n',
      'after_merge.every must be a duration such as 60s, 30m or 2h',
    ],
  ]
  for (const [name, text, line] of cases) {
    it(name, async () => {
      expect(await linesOf(text)).toEqual([`${FILE}: ${line}`])
    })
  }
})

describe('item 7b: empty unions, odd values and odd keys', () => {
  const cases: [string, string, string][] = [
    [
      'notify: with no value',
      BASE + 'notify:\n',
      'notify is empty; give it keys or remove the line',
    ],
    [
      'run.timeout: with no value',
      BASE + 'run:\n  start: x\n  timeout:\n',
      'run.timeout is empty; give it a whole number or text or remove the line',
    ],
    [
      'run: { start: x, timeout: } in flow form',
      BASE + 'run: { start: x, timeout: }\n',
      'run.timeout is empty; give it a whole number or text or remove the line',
    ],
    [
      'runbook: true',
      BASE + 'runbook: true\n',
      'runbook must be text or a number, not true or false',
    ],
    [
      'limits.daily: .inf',
      BASE + 'limits:\n  daily: .inf\n',
      'limits.daily must be a number, not .inf',
    ],
    [
      'limits.daily: -.inf',
      BASE + 'limits:\n  daily: -.inf\n',
      'limits.daily must be a number, not -.inf',
    ],
    [
      'limits.daily: .nan',
      BASE + 'limits:\n  daily: .nan\n',
      'limits.daily must be a number, not .nan',
    ],
    [
      'a blank key in models.effort',
      BASE + 'models:\n  effort:\n    "  ": low\n',
      'models.effort["  "] is a key that must be one line of text',
    ],
    [
      'a key with a dot and a space in models.effort',
      BASE + 'models:\n  effort:\n    "a.b c": ""\n',
      'models.effort["a.b c"] must be one line of text',
    ],
    [
      'a list index inside a block',
      BASE + 'rules:\n  hard: [x, ""]\n',
      'rules.hard[1] must be one line of text',
    ],
  ]
  for (const [name, text, line] of cases) {
    it(name, async () => {
      expect(await linesOf(text)).toEqual([`${FILE}: ${line}`])
    })
  }

  it('an unknown top-level key "a.b" warns with the key in brackets', async () => {
    expect(await warningsOf(BASE + '"a.b": 1\n')).toEqual([unknown('["a.b"]')])
  })

  it('an unknown key with a space or a line break warns on one line', async () => {
    expect(await warningsOf(BASE + '"a b": 1\n')).toEqual([unknown('["a b"]')])
    expect(await warningsOf(BASE + '"a\\nb": 1\n')).toEqual([unknown('["a\\nb"]')])
  })

  it('an unknown key that is a plain word has no brackets', async () => {
    expect(await warningsOf(BASE + 'a-b_1: 1\n')).toEqual([unknown('a-b_1')])
  })

  it('a list used as a key writes nothing on stderr and warns as a text key', async () => {
    const emitWarning = vi.spyOn(process, 'emitWarning').mockImplementation(() => undefined)
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const result = await load(BASE + '? [a, b]\n: 1\n')
    expect(emitWarning).not.toHaveBeenCalled()
    expect(consoleWarn).not.toHaveBeenCalled()
    expect(result.warnings).toEqual([unknown('["[ a, b ]"]')])
  })
})

describe('item 8: other kinds of problem', () => {
  it('a missing repo and id each give is required', async () => {
    expect(await linesOf('owner: son-nguyen-301\n')).toEqual([
      `${FILE}: repo is required`,
      `${FILE}: id is required`,
    ])
  })

  const cases: [string, string, string][] = [
    ['limits.daily: 1.5', BASE + 'limits:\n  daily: 1.5\n', 'limits.daily must be a whole number'],
    ['limits.daily: 0', BASE + 'limits:\n  daily: 0\n', 'limits.daily must be 1 or more'],
    [
      'limits.max_new_issues: -1',
      BASE + 'limits:\n  max_new_issues: -1\n',
      'limits.max_new_issues must be 0 or more',
    ],
    ['paused: "yes"', BASE + 'paused: "yes"\n', 'paused must be true or false, not text'],
    [
      'owner: ""',
      'repo: son-nguyen-301/HydraLoop\nowner: ""\nid: HL\n',
      'owner must be one command line with no space at the start or end',
    ],
    ['runbook: "  "', BASE + 'runbook: "  "\n', 'runbook must be one line of text'],
    ['person: "  "', BASE + 'person: "  "\n', 'person must be one line of text'],
    ['person on two lines', BASE + 'person: "a\\nb"\n', 'person must be one line of text'],
    ['memory.dir: ""', BASE + 'memory:\n  dir: ""\n', 'memory.dir must be one line of text'],
    [
      'id: hl',
      'repo: son-nguyen-301/HydraLoop\nowner: son-nguyen-301\nid: hl\n',
      'id must be 2 to 5 capital letters',
    ],
    [
      'limits: with no value',
      BASE + 'limits:\n',
      'limits is empty; give it keys or remove the line',
    ],
    [
      'owner: with no value',
      'repo: son-nguyen-301/HydraLoop\nowner:\nid: HL\n',
      'owner is empty; give it text',
    ],
    [
      'after_merge: { poll: x }',
      BASE + 'after_merge:\n  poll: x\n',
      'after_merge.wait_for is required',
    ],
    ['notify: { server: x }', BASE + 'notify:\n  server: x\n', 'notify.channel is required'],
    ['run with no start', BASE + 'run:\n  timeout: 60s\n', 'run.start is required'],
    [
      'models: { effort: [a] }',
      BASE + 'models:\n  effort: [a]\n',
      'models.effort must be a map of keys, not a list',
    ],
    ['checks: npm test', BASE + 'checks: npm test\n', 'checks must be a list, not text'],
    ['limits: 5', BASE + 'limits: 5\n', 'limits must be a map of keys, not a number'],
    ['limits: [1]', BASE + 'limits: [1]\n', 'limits must be a map of keys, not a list'],
    [
      'run: { start: x, timeout: 1.5 }',
      BASE + 'run:\n  start: x\n  timeout: 1.5\n',
      'run.timeout must be a whole number',
    ],
  ]
  for (const [name, text, line] of cases) {
    it(name, async () => {
      expect(await linesOf(text)).toEqual([`${FILE}: ${line}`])
    })
  }

  // The kind word for a list of names is not fixed by the design, so only the
  // start of the line and the missing "remove the line" are checked.
  it('a required name list with no value is empty, with no remove the line', async () => {
    for (const [text, path] of [
      [BASE + 'after_merge:\n  wait_for:\n', 'after_merge.wait_for'],
      [BASE + 'notify:\n  channel:\n', 'notify.channel'],
    ] as const) {
      const lines = await linesOf(text)
      expect(lines).toHaveLength(1)
      expect(lines[0]!.startsWith(`${FILE}: ${path} is empty; give it `)).toBe(true)
      expect(lines[0]).not.toContain('remove the line')
    }
  })
})

describe('item 9: parseRepoConfig, issueLines and the exports', () => {
  it('the API imports from src/core/index.ts', () => {
    expect(REPO_CONFIG_FILE).toBe('hydraloop.yaml')
    expect(typeof loadRepoConfig).toBe('function')
    expect(typeof parseRepoConfig).toBe('function')
    expect(typeof issueLines).toBe('function')
    expect(new ConfigError(['x'])).toBeInstanceOf(HydraError)
  })

  it('a good text gives the same config and warnings as the loader', async () => {
    const text = (await readFile(HOMEREEL, 'utf8')) + 'colour: blue\n'
    const loaded = await load(text)
    const parsed = parseRepoConfig(text)
    expect(parsed.config).toEqual(loaded.config)
    expect(parsed.warnings).toEqual(loaded.warnings)
    expect(parsed.warnings).toEqual([unknown('colour')])
  })

  it("with no file name the lines start with hydraloop.yaml, as the loader's do", async () => {
    expect(parseError(BROKEN_TEXT).lines).toEqual(BROKEN_LINES)
  })

  const texts: [string, string][] = [
    ['broken.yaml', BROKEN_TEXT],
    ['two syntax errors', BASE + 'owner: son\nlimits:\n\tdaily: 5\n'],
    ['two documents', BASE + '---\nrepo: c/d\n'],
    ['an alias to a missing anchor', BASE + 'person: *nope\n'],
    ['an empty file', ''],
    ['a top-level list', '- a\n'],
    ['a missing repo and id', 'owner: son-nguyen-301\n'],
  ]
  for (const [name, text] of texts) {
    it(`${name}: x.yaml gives the loader's lines with x.yaml in front`, async () => {
      const loaderLines = await linesOf(text)
      const lines = parseError(text, 'x.yaml').lines
      expect(lines).toEqual(
        loaderLines.map((line) => line.replace(/^hydraloop\.yaml: /, 'x.yaml: ')),
      )
      for (const line of lines) expect(line.startsWith('x.yaml: ')).toBe(true)
    })
  }

  it('warnings use the file name too', () => {
    const result = parseRepoConfig(BASE + 'colour: blue\nmerge:\n  wait_for_cl: false\n', 'x.yaml')
    expect(result.warnings).toEqual([
      'x.yaml: unknown key colour; it is kept but not used',
      'x.yaml: unknown key merge.wait_for_cl; it is kept but not used',
    ])
  })

  it("issueLines gives the loader's lines for the same issues", () => {
    const data = parseYaml(BROKEN_TEXT) as unknown
    const issues = repoConfigSchema.safeParse(data).error?.issues ?? []
    expect(issues.length).toBeGreaterThan(0)
    expect(issueLines(issues, data, 'hydraloop.yaml')).toEqual(BROKEN_LINES)
    expect(issueLines(issues, data, 'a.yaml')).toEqual(
      BROKEN_LINES.map((line) => line.replace(/^hydraloop\.yaml: /, 'a.yaml: ')),
    )
  })

  it('issueLines writes the same line once', () => {
    const data = parseYaml(BROKEN_TEXT) as unknown
    const issues = repoConfigSchema.safeParse(data).error?.issues ?? []
    expect(issueLines([...issues, ...issues], data, 'hydraloop.yaml')).toEqual(BROKEN_LINES)
  })

  it('issueLines gives no lines for no issues', () => {
    expect(issueLines([], {}, 'hydraloop.yaml')).toEqual([])
  })
})
