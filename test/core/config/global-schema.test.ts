// Acceptance tests for HL-205 items 8 and 11, and the schema's own checks:
// the global schema, its key lists, one line per bad value, and the custom
// phrase case in issueLines. The cases and lines come from
// .hydraloop/specs/HL-205/spec.md and design.md. These tests read no file
// but the fixture, so no home folder is touched.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import { z } from 'zod'
import { ConfigError, issueLines } from '../../../src/core/config/issue-lines.js'
import {
  GLOBAL_BLOCK_KEYS,
  GLOBAL_CONFIG_KEYS,
  globalConfigSchema,
} from '../../../src/core/config/global-schema.js'
import type { GlobalConfig, GlobalConfigInput } from '../../../src/core/config/global-schema.js'
import { parseGlobalConfig } from '../../../src/core/config/load-global.js'
import { BLOCK_KEYS } from '../../../src/core/config/schema.js'

// parseGlobalConfig names the file config.yaml when it is given no name.
const FILE = 'config.yaml'

const FIXTURE = fileURLToPath(new URL('../../fixtures/config/global.yaml', import.meta.url))
const FIXTURE_TEXT = readFileSync(FIXTURE, 'utf8')

const LOGIN = 'must be a GitHub login'
const ZONE = 'must be a time zone such as UTC or Europe/Berlin'
const LINE = 'must be one line of text'
const COMMAND = 'must be one command line with no space at the start or end'
const AGENT_NAME = 'is a key that must be a lower-case name such as claude-code'

/** The ConfigError parseGlobalConfig throws. Checks the parts every bad config shares. */
function parseError(text: string, file?: string): ConfigError {
  let err: unknown
  try {
    parseGlobalConfig(text, file)
  } catch (thrown) {
    err = thrown
  }
  expect(err).toBeInstanceOf(ConfigError)
  const error = err as ConfigError
  expect(error.code).toBe('CONFIG_INVALID')
  expect(error.exitCode).toBe(20)
  expect(error.lines.length).toBeGreaterThan(0)
  expect(error.message).toBe(error.lines.join('; '))
  for (const line of error.lines) expect(line).not.toMatch(/[\r\n]/)
  return error
}

function linesOf(text: string): readonly string[] {
  return parseError(text).lines
}

/** The config of a text that must parse with no warnings. */
function good(text: string): GlobalConfig {
  const result = parseGlobalConfig(text)
  expect(result.warnings).toEqual([])
  return result.config
}

describe('the global schema', () => {
  it('takes an empty map and fills no defaults', () => {
    const result = globalConfigSchema.safeParse({})
    expect(result.success).toBe(true)
    expect(result.data).toEqual({})
  })

  it("gives the fixture's data back as written", () => {
    const data = parseYaml(FIXTURE_TEXT) as GlobalConfigInput
    expect(globalConfigSchema.parse(data)).toEqual(data)
  })

  it('fills no defaults inside a block', () => {
    const data: GlobalConfigInput = { defaults: { daily_limit: 5 }, person: { name: 'Son' } }
    expect(globalConfigSchema.parse(data)).toEqual({
      defaults: { daily_limit: 5 },
      person: { name: 'Son' },
    })
  })

  it('keeps unknown keys at the top, in a block and in an agent block', () => {
    const data = {
      colour: 'blue',
      person: { name: 'Son', nickname: 'S' },
      agents: { 'claude-code': { command: 'claude -p', flags: '--x' } },
    }
    expect(globalConfigSchema.parse(data)).toEqual(data)
  })
})

describe('the key lists', () => {
  it('GLOBAL_CONFIG_KEYS lists the top-level keys', () => {
    expect([...GLOBAL_CONFIG_KEYS].sort()).toEqual(
      [
        'version',
        'person',
        'approvers',
        'notify',
        'github',
        'defaults',
        'agents',
        'models',
        'never',
      ].sort(),
    )
  })

  it('GLOBAL_BLOCK_KEYS lists person, notify, github, defaults and models', () => {
    expect(Object.keys(GLOBAL_BLOCK_KEYS).sort()).toEqual([
      'defaults',
      'github',
      'models',
      'notify',
      'person',
    ])
    const blocks = GLOBAL_BLOCK_KEYS as Readonly<Record<string, readonly string[]>>
    expect([...(blocks.person ?? [])].sort()).toEqual(['github', 'name', 'style', 'timezone'])
    expect([...(blocks.notify ?? [])].sort()).toEqual(['channel', 'chat_id', 'server', 'topic'])
    expect([...(blocks.github ?? [])]).toEqual(['transport'])
    expect([...(blocks.defaults ?? [])].sort()).toEqual(
      ['daily_limit', 'max_new_issues', 'review_rounds', 'stale_lock_minutes'].sort(),
    )
  })

  it("notify and models have the repo blocks' keys", () => {
    const blocks = GLOBAL_BLOCK_KEYS as Readonly<Record<string, readonly string[]>>
    expect([...(blocks.notify ?? [])].sort()).toEqual([...BLOCK_KEYS.notify].sort())
    expect([...(blocks.models ?? [])].sort()).toEqual([...BLOCK_KEYS.models].sort())
  })
})

describe('item 8: good values pass as written', () => {
  it('version 1', () => {
    expect(good('version: 1\n')).toEqual({ version: 1 })
  })

  it('a time zone is kept as written: UTC, utc and Europe/Berlin', () => {
    expect(good('person:\n  timezone: UTC\n').person?.timezone).toBe('UTC')
    expect(good('person:\n  timezone: utc\n').person?.timezone).toBe('utc')
    expect(good('person:\n  timezone: Europe/Berlin\n').person?.timezone).toBe('Europe/Berlin')
  })

  it('logins with digits, hyphens, 39 characters, or a legacy double or trailing hyphen', () => {
    for (const login of ['son-nguyen-301', 'a', '9lives', 'a'.repeat(39), 'son--x', 'son-']) {
      expect(good(`person:\n  github: ${login}\n`).person?.github).toBe(login)
    }
    expect(good('approvers: [son, ann-2]\n').approvers).toEqual(['son', 'ann-2'])
  })

  it('defaults.max_new_issues 0 and the other defaults at 1', () => {
    const text =
      'defaults:\n  max_new_issues: 0\n  review_rounds: 1\n  daily_limit: 1\n  stale_lock_minutes: 1\n'
    expect(good(text).defaults).toEqual({
      max_new_issues: 0,
      review_rounds: 1,
      daily_limit: 1,
      stale_lock_minutes: 1,
    })
  })

  it('agent names of lower-case letters, digits and hyphens', () => {
    const text =
      'agents:\n  claude-code:\n    command: claude -p\n  codex:\n    command: codex exec\n  agent2:\n    command: run-it\n'
    expect(good(text).agents).toEqual({
      'claude-code': { command: 'claude -p' },
      codex: { command: 'codex exec' },
      agent2: { command: 'run-it' },
    })
  })

  it('notify as a channel name', () => {
    expect(good('notify: none\n').notify).toBe('none')
  })

  it('a style path with a space inside', () => {
    expect(good('person:\n  style: "my notes/style.md"\n').person?.style).toBe('my notes/style.md')
  })
})

describe('item 8: one line per bad value', () => {
  const cases: [string, string, string][] = [
    // version
    ['version: 0', 'version: 0\n', 'version must be 1 or more'],
    ['version: 1.5', 'version: 1.5\n', 'version must be a whole number'],
    ['version: "1"', 'version: "1"\n', 'version must be a number, not text'],
    // person
    ['person: Son', 'person: Son\n', 'person must be a map of keys, not text'],
    ['person: with no value', 'person:\n', 'person is empty; give it keys or remove the line'],
    ['person.name: ""', 'person:\n  name: ""\n', `person.name ${LINE}`],
    ['person.name: "  "', 'person:\n  name: "  "\n', `person.name ${LINE}`],
    ['person.name on two lines', 'person:\n  name: "a\\nb"\n', `person.name ${LINE}`],
    ['person.name: 5', 'person:\n  name: 5\n', 'person.name must be text, not a number'],
    // person.github
    ['person.github: ""', 'person:\n  github: ""\n', `person.github ${LOGIN}`],
    ['person.github: "  "', 'person:\n  github: "  "\n', `person.github ${LOGIN}`],
    ['person.github: " son "', 'person:\n  github: " son "\n', `person.github ${LOGIN}`],
    ['person.github on two lines', 'person:\n  github: "son\\nann"\n', `person.github ${LOGIN}`],
    ['person.github: -son', 'person:\n  github: -son\n', `person.github ${LOGIN}`],
    ['person.github: son_x', 'person:\n  github: son_x\n', `person.github ${LOGIN}`],
    ['person.github: son.x', 'person:\n  github: son.x\n', `person.github ${LOGIN}`],
    [
      'person.github of 40 characters',
      `person:\n  github: ${'a'.repeat(40)}\n`,
      `person.github ${LOGIN}`,
    ],
    ['person.github: 5', 'person:\n  github: 5\n', 'person.github must be text, not a number'],
    // person.style
    ['person.style: " style.md "', 'person:\n  style: " style.md "\n', `person.style ${COMMAND}`],
    ['person.style: ""', 'person:\n  style: ""\n', `person.style ${COMMAND}`],
    ['person.style: "  "', 'person:\n  style: "  "\n', `person.style ${COMMAND}`],
    [
      'person.style: ~ (YAML null)',
      'person:\n  style: ~\n',
      'person.style is empty; give it text or remove the line',
    ],
    ['person.style on two lines', 'person:\n  style: "a.md\\nb.md"\n', `person.style ${COMMAND}`],
    // person.timezone: one line for each bad value
    ['person.timezone: Mars/Base', 'person:\n  timezone: Mars/Base\n', `person.timezone ${ZONE}`],
    ['person.timezone: " UTC "', 'person:\n  timezone: " UTC "\n', `person.timezone ${ZONE}`],
    ['person.timezone: ""', 'person:\n  timezone: ""\n', `person.timezone ${LINE}`],
    ['person.timezone: "  "', 'person:\n  timezone: "  "\n', `person.timezone ${LINE}`],
    [
      'person.timezone on two lines',
      'person:\n  timezone: "UTC\\nEurope/Berlin"\n',
      `person.timezone ${LINE}`,
    ],
    [
      'person.timezone: 5',
      'person:\n  timezone: 5\n',
      'person.timezone must be text, not a number',
    ],
    // approvers
    ['approvers: son', 'approvers: son\n', 'approvers must be a list, not text'],
    ['approvers with a bad login', 'approvers: [son, -ann]\n', `approvers[1] ${LOGIN}`],
    ['approvers with ""', 'approvers: [""]\n', `approvers[0] ${LOGIN}`],
    ['approvers with "  "', 'approvers: [son, "  "]\n', `approvers[1] ${LOGIN}`],
    ['approvers with " son "', 'approvers: [" son "]\n', `approvers[0] ${LOGIN}`],
    ['approvers with a two-line value', 'approvers: [son, "ann\\nbo"]\n', `approvers[1] ${LOGIN}`],
    // notify
    ['notify: email', 'notify: email\n', 'notify must be one of: agent-push, ntfy, telegram, none'],
    [
      'notify.channel: email',
      'notify:\n  channel: email\n',
      'notify.channel must be one of: agent-push, ntfy, telegram, none',
    ],
    [
      'notify.server: 3',
      'notify:\n  channel: ntfy\n  server: 3\n',
      'notify.server must be text, not a number',
    ],
    ['notify with no channel', 'notify:\n  topic: builds\n', 'notify.channel is required'],
    // github
    ['github: 5', 'github: 5\n', 'github must be a map of keys, not a number'],
    [
      'github.transport: graphql',
      'github:\n  transport: graphql\n',
      'github.transport must be one of: rest',
    ],
    // defaults
    [
      'defaults.review_rounds: 0',
      'defaults:\n  review_rounds: 0\n',
      'defaults.review_rounds must be 1 or more',
    ],
    [
      'defaults.daily_limit: 0',
      'defaults:\n  daily_limit: 0\n',
      'defaults.daily_limit must be 1 or more',
    ],
    [
      'defaults.daily_limit: 1.5',
      'defaults:\n  daily_limit: 1.5\n',
      'defaults.daily_limit must be a whole number',
    ],
    [
      'defaults.daily_limit: many',
      'defaults:\n  daily_limit: many\n',
      'defaults.daily_limit must be a number, not text',
    ],
    [
      'defaults.stale_lock_minutes: 0',
      'defaults:\n  stale_lock_minutes: 0\n',
      'defaults.stale_lock_minutes must be 1 or more',
    ],
    [
      'defaults.max_new_issues: -1',
      'defaults:\n  max_new_issues: -1\n',
      'defaults.max_new_issues must be 0 or more',
    ],
    ['defaults: 5', 'defaults: 5\n', 'defaults must be a map of keys, not a number'],
    // agents
    [
      'an agent name with a capital',
      'agents:\n  Claude:\n    command: claude -p\n',
      `agents.Claude ${AGENT_NAME}`,
    ],
    [
      'an agent name with an underscore',
      'agents:\n  claude_code:\n    command: claude -p\n',
      `agents.claude_code ${AGENT_NAME}`,
    ],
    [
      'an agent name that starts with a digit',
      'agents:\n  1agent:\n    command: claude -p\n',
      `agents.1agent ${AGENT_NAME}`,
    ],
    [
      'an agent name that starts with a hyphen',
      'agents:\n  -agent:\n    command: claude -p\n',
      `agents.-agent ${AGENT_NAME}`,
    ],
    [
      'an agent name with a dot',
      'agents:\n  "a.b":\n    command: claude -p\n',
      `agents["a.b"] ${AGENT_NAME}`,
    ],
    [
      'an agent with no command',
      'agents:\n  claude-code:\n    model: opus\n',
      'agents.claude-code.command is required',
    ],
    [
      'an agent command ""',
      'agents:\n  claude-code:\n    command: ""\n',
      `agents.claude-code.command ${COMMAND}`,
    ],
    [
      'an agent command "  "',
      'agents:\n  claude-code:\n    command: "  "\n',
      `agents.claude-code.command ${COMMAND}`,
    ],
    [
      'an agent command " claude -p"',
      'agents:\n  claude-code:\n    command: " claude -p"\n',
      `agents.claude-code.command ${COMMAND}`,
    ],
    [
      'an agent command on two lines',
      'agents:\n  claude-code:\n    command: "claude\\n-p"\n',
      `agents.claude-code.command ${COMMAND}`,
    ],
    [
      'an agent command: 5',
      'agents:\n  claude-code:\n    command: 5\n',
      'agents.claude-code.command must be text, not a number',
    ],
    [
      'an agent given as text',
      'agents:\n  claude-code: claude -p\n',
      'agents.claude-code must be a map of keys, not text',
    ],
    ['agents as a list', 'agents: [claude-code]\n', 'agents must be a map of keys, not a list'],
    // models
    ['models.default: opus', 'models:\n  default: opus\n', 'models.default must be agent/model'],
    [
      'models.roles.reviewer: opus',
      'models:\n  roles:\n    reviewer: opus\n',
      'models.roles.reviewer must be agent/model',
    ],
    ['models: [a]', 'models: [a]\n', 'models must be a map of keys, not a list'],
    // never
    ['never: text', 'never: push to main\n', 'never must be a list, not text'],
    ['never with ""', 'never: [ok, ""]\n', `never[1] ${LINE}`],
    ['never with "  "', 'never: ["  "]\n', `never[0] ${LINE}`],
    ['never with a two-line value', 'never: [ok, "a\\nb"]\n', `never[1] ${LINE}`],
  ]
  for (const [name, text, line] of cases) {
    it(name, () => {
      expect(linesOf(text)).toEqual([`${FILE}: ${line}`])
    })
  }

  it('the time zone line has no colon after the path', () => {
    const [line] = linesOf('person:\n  timezone: Mars/Base\n')
    expect(line).toBe(`config.yaml: person.timezone ${ZONE}`)
    expect(line).not.toContain('person.timezone:')
  })

  it('three bad values give three lines', () => {
    const lines = linesOf('person:\n  timezone: ""\n  github: -son\ndefaults:\n  daily_limit: 0\n')
    expect(lines).toHaveLength(3)
    expect(lines).toEqual(
      expect.arrayContaining([
        `${FILE}: person.timezone ${LINE}`,
        `${FILE}: person.github ${LOGIN}`,
        `${FILE}: defaults.daily_limit must be 1 or more`,
      ]),
    )
  })

  it('a bad value with an unknown key gives the line and no warning', () => {
    expect(linesOf('colour: blue\ndefaults:\n  daily_limit: 0\n')).toEqual([
      `${FILE}: defaults.daily_limit must be 1 or more`,
    ])
  })
})

describe('item 11: a custom issue with params.phrase', () => {
  function lines(schema: z.ZodType, data: unknown): string[] {
    const result = schema.safeParse(data)
    if (result.success) {
      throw new Error('expected the data to fail')
    }
    return issueLines(result.error.issues, data, 'a.yaml', schema)
  }

  const withPhrase = z
    .string()
    .refine((value) => value === 'x', { message: 'must be x', params: { phrase: true } })
  const withoutPhrase = z.string().refine((value) => value === 'x', 'must be x')

  it('reads <path> <message>, with no colon', () => {
    expect(lines(z.object({ a: withPhrase }), { a: 'y' })).toEqual(['a.yaml: a must be x'])
  })

  it('works at a deeper path', () => {
    expect(lines(z.object({ b: z.object({ c: withPhrase }) }), { b: { c: 'y' } })).toEqual([
      'a.yaml: b.c must be x',
    ])
  })

  it('a custom issue without the phrase flag keeps <path>: <message>', () => {
    expect(lines(z.object({ a: withoutPhrase }), { a: 'y' })).toEqual(['a.yaml: a: must be x'])
  })

  it('a custom issue with phrase false keeps <path>: <message>', () => {
    const schema = z.object({
      a: z
        .string()
        .refine((value) => value === 'x', { message: 'must be x', params: { phrase: false } }),
    })
    expect(lines(schema, { a: 'y' })).toEqual(['a.yaml: a: must be x'])
  })

  it('a custom issue with other params and no phrase keeps <path>: <message>', () => {
    const schema = z.object({
      a: z
        .string()
        .refine((value) => value === 'x', { message: 'must be x', params: { other: 1 } }),
    })
    expect(lines(schema, { a: 'y' })).toEqual(['a.yaml: a: must be x'])
  })

  it('a phrase issue at the root reads the message alone', () => {
    expect(lines(withPhrase, 'y')).toEqual(['a.yaml: must be x'])
  })
})
