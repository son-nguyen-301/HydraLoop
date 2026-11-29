// Acceptance tests for HL-201 items 1 to 9: the zod schema for hydraloop.yaml.
// The cases come from the table in .hydraloop/specs/HL-201/spec.md.
import { readFileSync } from 'node:fs'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import type { z } from 'zod'
import {
  BLOCK_KEYS,
  REPO_CONFIG_KEYS,
  afterMergeSchema,
  limitsSchema,
  memorySchema,
  mergeSchema,
  modelsSchema,
  notifySchema,
  opsSchema,
  repoConfigSchema,
  rulesSchema,
  runSchema,
  shapeSchema,
} from '../../../src/core/index.js'
import type { RepoConfig } from '../../../src/core/index.js'

type Data = Record<string, unknown>

function readYaml(path: string): unknown {
  return parseYaml(readFileSync(new URL(path, import.meta.url), 'utf8'))
}

// The three required keys. Every other case adds to these.
const BASE: Data = { repo: 'son-nguyen-301/HydraLoop', owner: 'son-nguyen-301', id: 'HL' }

function check(extra: Data) {
  return repoConfigSchema.safeParse({ ...BASE, ...extra })
}

function passes(extra: Data): Data {
  const result = check(extra)
  expect(result.error?.issues ?? []).toEqual([])
  expect(result.success).toBe(true)
  return result.data as Data
}

function fails(extra: Data): void {
  expect(check(extra).success).toBe(false)
}

// The issue paths of a failed parse, as dotted strings.
function issuePaths(input: unknown): string[] {
  const result = repoConfigSchema.safeParse(input)
  expect(result.success).toBe(false)
  return (result.error?.issues ?? []).map((issue: { path: readonly PropertyKey[] }) =>
    issue.path.join('.'),
  )
}

// The keys of an object schema, through zod's public shape. It looks through
// optional, default and prefault wrappers, and picks the object form of a union.
function objectKeys(schema: unknown): string[] {
  let current = schema as {
    shape?: Record<string, unknown>
    unwrap?: () => unknown
    options?: unknown[]
  }
  for (let step = 0; step < 10; step += 1) {
    if (current.shape !== undefined) return Object.keys(current.shape).sort()
    if (current.options !== undefined) {
      const objectForm = current.options.find(
        (option) => (option as { shape?: unknown }).shape !== undefined,
      )
      if (objectForm === undefined) break
      current = objectForm as typeof current
      continue
    }
    if (typeof current.unwrap !== 'function') break
    current = current.unwrap() as typeof current
  }
  throw new Error('not an object schema')
}

const STORY_BLOCKS = [
  'runbook',
  'repo',
  'owner',
  'approvers',
  'notify',
  'id',
  'branch',
  'trigger',
  'setup',
  'checks',
  'rules',
  'guard_paths',
  'live',
  'limits',
  'planning',
  'merge',
  'models',
  'memory',
  'shape',
  'run',
  'smoke',
  'ops',
  'before_build',
  'after_merge',
  'never',
  'paused',
]

describe('item 1: the Homereel fixture parses and defaults fill', () => {
  const homereel = readYaml('../../fixtures/config/homereel.yaml') as Data

  it('(a) the fixture has every block from story 2.1', () => {
    expect(STORY_BLOCKS).toHaveLength(26)
    for (const block of STORY_BLOCKS) expect(homereel).toHaveProperty(block)
  })

  it('(a) the fixture parses', () => {
    const result = repoConfigSchema.safeParse(homereel)
    expect(result.error?.issues ?? []).toEqual([])
    expect(result.success).toBe(true)
  })

  it('(b) a file with only repo, owner and id gets every default', () => {
    const data = passes({})
    expect(data.limits).toEqual({
      daily: 30,
      review_rounds: 3,
      stale_lock_minutes: 90,
      max_new_issues: 3,
    })
    expect(data.merge).toEqual({ wait_for_ci: true })
    expect(data.memory).toEqual({ dir: '.hydraloop/memory' })
    expect(data.shape).toEqual({ review_rounds: 2 })
  })

  it('(b) keys with no default stay absent', () => {
    const data = passes({})
    expect(Object.keys(data).sort()).toEqual([
      'id',
      'limits',
      'memory',
      'merge',
      'owner',
      'repo',
      'shape',
    ])
    expect(data.merge).not.toHaveProperty('method')
    expect(data).not.toHaveProperty('paused')
    expect(data).not.toHaveProperty('after_merge')
  })

  it('(b) an after_merge block with only wait_for gets no on_fail', () => {
    const data = passes({ after_merge: { wait_for: 'deploy' } })
    expect(data.after_merge).toEqual({ wait_for: 'deploy' })
  })

  it('(c) a limits block with only daily 5 gets the other three defaults', () => {
    const data = passes({ limits: { daily: 5 } })
    expect(data.limits).toEqual({
      daily: 5,
      review_rounds: 3,
      stale_lock_minutes: 90,
      max_new_issues: 3,
    })
  })

  it('(c) a merge block with only method merge gets wait_for_ci true', () => {
    const data = passes({ merge: { method: 'merge' } })
    expect(data.merge).toEqual({ method: 'merge', wait_for_ci: true })
  })
})

describe("item 2: this repo's own hydraloop.yaml parses", () => {
  it('parses with no change and keeps its values', () => {
    const own = readYaml('../../../hydraloop.yaml')
    const result = repoConfigSchema.safeParse(own)
    expect(result.error?.issues ?? []).toEqual([])
    expect(result.success).toBe(true)
    const data = result.data as Data
    expect((data.limits as Data).daily).toBe(30)
    expect(data.planning).toBe('sprint')
    expect(data.runbook).toBe(0.1)
    expect(typeof data.runbook).toBe('number')
    expect(data.trigger).toBe('claude-routine')
  })

  // On purpose: runbook stays as YAML reads it. 1.0 is the number 1; "1.0" is a string.
  it('runbook: 1.0 gives the number 1', () => {
    const data = passes(parseYaml('runbook: 1.0\n') as Data)
    expect(data.runbook).toBe(1)
  })

  it('runbook: "1.0" gives the string "1.0"', () => {
    const data = passes(parseYaml('runbook: "1.0"\n') as Data)
    expect(data.runbook).toBe('1.0')
  })
})

describe('item 3: bad and missing required values name their path', () => {
  it('a bad trigger value is rejected at path trigger', () => {
    expect(issuePaths({ ...BASE, trigger: 'cron' })).toContain('trigger')
  })

  for (const key of ['owner', 'repo', 'id']) {
    it(`a missing ${key} is rejected at path ${key}`, () => {
      const input: Data = { ...BASE }
      delete input[key]
      expect(issuePaths(input)).toContain(key)
    })
  }
})

describe('item 4: id, branch and repo', () => {
  for (const id of ['HL', 'ABCDE']) {
    it(`id ${JSON.stringify(id)} passes`, () => passes({ id }))
  }
  for (const id of ['H', 'ABCDEF', 'hl', 'H1']) {
    it(`id ${JSON.stringify(id)} fails`, () => fails({ id }))
  }

  it('branch "hl" passes', () => passes({ branch: 'hl' }))
  for (const branch of ['HL', 'h l', 'hl/x', 'hl-2', '']) {
    it(`branch ${JSON.stringify(branch)} fails`, () => fails({ branch }))
  }

  it('repo "son-nguyen-301/HydraLoop" passes', () => passes({ repo: 'son-nguyen-301/HydraLoop' }))
  for (const repo of ['HydraLoop', 'a/b/c', '/x', '']) {
    it(`repo ${JSON.stringify(repo)} fails`, () => fails({ repo }))
  }
})

describe('item 5: command lists and line lists', () => {
  const commandLists: Array<[string, (entry: unknown) => Data]> = [
    ['ops.allow', (entry) => ({ ops: { allow: [entry] } })],
    ['checks', (entry) => ({ checks: [entry] })],
    ['before_build', (entry) => ({ before_build: [entry] })],
  ]
  const lineLists: Array<[string, (entry: unknown) => Data]> = [
    ['ops.never', (entry) => ({ ops: { never: [entry] } })],
  ]
  const badEverywhere: Array<[string, unknown]> = [
    ['a two-line entry', 'npm test\nnpm run build'],
    ['an empty entry', ''],
    ['an entry of only spaces', '   '],
    ['a non-string', 5],
  ]
  const badCommands: Array<[string, unknown]> = [
    ['a space at the start', ' npm test'],
    ['a space at the end', 'npm test '],
  ]

  for (const [name, build] of commandLists) {
    it(`${name} takes a command`, () =>
      passes(build('ssh homelab docker ps --filter name=homereel')))
    for (const [label, entry] of [...badEverywhere, ...badCommands]) {
      it(`${name} rejects ${label}`, () => fails(build(entry)))
    }
  }

  for (const [name, build] of lineLists) {
    it(`${name} takes a line`, () => passes(build('read or print secrets')))
    for (const [label, entry] of badEverywhere) {
      it(`${name} rejects ${label}`, () => fails(build(entry)))
    }
  }
})

describe('item 6: the enum values', () => {
  const cases: Array<{
    name: string
    build: (value: unknown) => Data
    good: string[]
    bad: unknown[]
  }> = [
    {
      name: 'trigger',
      build: (value) => ({ trigger: value }),
      good: ['claude-routine', 'github-actions', 'local'],
      bad: ['cron', 'Local', '', 1],
    },
    {
      name: 'planning',
      build: (value) => ({ planning: value }),
      good: ['queue', 'sprint'],
      bad: ['kanban', 'Sprint', '', 1],
    },
    {
      name: 'notify as a string',
      build: (value) => ({ notify: value }),
      good: ['agent-push', 'ntfy', 'telegram', 'none'],
      bad: ['email', 'NTFY', '', 1],
    },
    {
      name: 'notify.channel',
      build: (value) => ({ notify: { channel: value } }),
      good: ['agent-push', 'ntfy', 'telegram', 'none'],
      bad: ['email', 'NTFY', '', 1],
    },
    {
      name: 'after_merge.on_fail',
      build: (value) => ({ after_merge: { wait_for: 'deploy', on_fail: value } }),
      good: ['stop-and-alert'],
      bad: ['retry', 'stop', '', 1],
    },
  ]

  for (const { name, build, good, bad } of cases) {
    for (const value of good) {
      it(`${name} accepts ${JSON.stringify(value)}`, () => passes(build(value)))
    }
    for (const value of bad) {
      it(`${name} rejects ${JSON.stringify(value)}`, () => fails(build(value)))
    }
  }

  it('a notify block with no channel fails', () => {
    fails({ notify: { server: 'https://ntfy.sh', topic: 'homereel-runs' } })
  })

  it('a notify block with channel ntfy, server and topic passes', () => {
    const data = passes({
      notify: { channel: 'ntfy', server: 'https://ntfy.sh', topic: 'homereel-runs' },
    })
    expect(data.notify).toEqual({
      channel: 'ntfy',
      server: 'https://ntfy.sh',
      topic: 'homereel-runs',
    })
  })
})

describe('item 6b: run, after_merge and durations', () => {
  it('run without start fails', () => fails({ run: { wait_for: 'http://localhost:3000' } }))
  it('run with start passes', () => passes({ run: { start: 'npm run dev' } }))

  it('after_merge without wait_for fails', () =>
    fails({ after_merge: { poll: 'curl -fsS http://x/health' } }))
  for (const waitFor of ['release', 'deploy']) {
    it(`after_merge.wait_for accepts ${waitFor}`, () =>
      passes({ after_merge: { wait_for: waitFor } }))
  }
  for (const waitFor of ['merge', 'Deploy', '', 1]) {
    it(`after_merge.wait_for rejects ${JSON.stringify(waitFor)}`, () =>
      fails({ after_merge: { wait_for: waitFor } }))
  }

  // Each duration is written as a YAML scalar, so 120 is the number 120 and 60s is a string.
  const places: Array<[string, string, (value: unknown) => Data]> = [
    ['run', 'timeout', (value) => ({ run: { start: 'npm run dev', timeout: value } })],
    ['after_merge', 'every', (value) => ({ after_merge: { wait_for: 'deploy', every: value } })],
    [
      'after_merge',
      'timeout',
      (value) => ({ after_merge: { wait_for: 'deploy', timeout: value } }),
    ],
  ]
  const goodDurations = ['60s', '30m', '2h', '120']
  const badDurations = ['1h30m', '0', '0s', '-5', '10d', '1.5']

  for (const [block, key, build] of places) {
    for (const raw of goodDurations) {
      it(`${block}.${key} accepts ${raw} and keeps it as written`, () => {
        const value: unknown = parseYaml(raw)
        const data = passes(build(value))
        expect((data[block] as Data)[key]).toBe(value)
      })
    }
    for (const raw of badDurations) {
      it(`${block}.${key} rejects ${raw}`, () => fails(build(parseYaml(raw))))
    }
  }
})

describe('item 7: unknown keys are kept and the known keys are listed', () => {
  it('an unknown top-level key passes and stays in the result', () => {
    const data = passes({ future_block: { a: 1 } })
    expect(data.future_block).toEqual({ a: 1 })
  })

  const inside: Array<[string, Data]> = [
    ['limits', {}],
    ['shape', {}],
    ['run', { start: 'npm run dev' }],
    ['models', {}],
  ]
  for (const [block, base] of inside) {
    it(`an unknown key inside ${block} passes and stays in the result`, () => {
      const data = passes({ [block]: { ...base, future_key: 'kept' } })
      expect((data[block] as Data).future_key).toBe('kept')
    })
  }

  // The 31 top-level keys, written out here. The next test ties them to REPO_CONFIG_KEYS.
  const topKeys = [...STORY_BLOCKS, 'runner', 'person', 'workdir', 'base', 'found_id_start']

  it('REPO_CONFIG_KEYS is exactly the story 2.1 blocks plus runner, person, workdir, base and found_id_start', () => {
    expect(topKeys).toHaveLength(31)
    expect([...REPO_CONFIG_KEYS].sort()).toEqual([...topKeys].sort())
  })

  // [{}] is wrong for every value kind in the design, so a known top-level key must reject it.
  for (const key of topKeys) {
    it(`top-level key ${key} is checked`, () => fails({ [key]: [{}] }))
  }

  it('REPO_CONFIG_KEYS equals the keys of repoConfigSchema', () => {
    expect(objectKeys(repoConfigSchema)).toEqual([...REPO_CONFIG_KEYS].sort())
  })

  // Each object block and its sub-schema.
  const blocks: Array<[string, unknown, Data]> = [
    ['notify', notifySchema, { channel: 'ntfy' }],
    ['rules', rulesSchema, {}],
    ['limits', limitsSchema, {}],
    ['merge', mergeSchema, {}],
    ['models', modelsSchema, {}],
    ['memory', memorySchema, {}],
    ['shape', shapeSchema, {}],
    ['run', runSchema, { start: 'npm run dev' }],
    ['ops', opsSchema, {}],
    ['after_merge', afterMergeSchema, { wait_for: 'deploy' }],
  ]
  const blockKeys = BLOCK_KEYS as unknown as Record<string, readonly string[]>

  it('BLOCK_KEYS has one entry per object block', () => {
    expect(Object.keys(blockKeys).sort()).toEqual(blocks.map(([name]) => name).sort())
  })

  for (const [name, schema, base] of blocks) {
    it(`the ${name} sub-schema keys equal BLOCK_KEYS.${name}`, () => {
      expect(objectKeys(schema)).toEqual([...(blockKeys[name] ?? [])].sort())
    })

    // [{}] is wrong for every value kind in the design, so a known key must reject it.
    it(`each key in BLOCK_KEYS.${name} is checked`, () => {
      passes({ [name]: base })
      const keys = blockKeys[name] ?? []
      expect(keys.length).toBeGreaterThan(0)
      for (const key of keys) {
        expect(check({ [name]: { ...base, [key]: [{}] } }).success, `${name}.${key}`).toBe(false)
      }
    })
  }

  it('BLOCK_KEYS.limits is exactly daily, review_rounds, stale_lock_minutes, max_new_issues', () => {
    expect([...BLOCK_KEYS.limits].sort()).toEqual(
      ['daily', 'review_rounds', 'stale_lock_minutes', 'max_new_issues'].sort(),
    )
  })

  it('BLOCK_KEYS.shape is exactly review_rounds, ui_paths, approver_approves, migration_paths, service_paths', () => {
    expect([...BLOCK_KEYS.shape].sort()).toEqual(
      ['review_rounds', 'ui_paths', 'approver_approves', 'migration_paths', 'service_paths'].sort(),
    )
  })

  it('BLOCK_KEYS.ops is exactly setup, ready_line, allow, never', () => {
    expect([...BLOCK_KEYS.ops].sort()).toEqual(['setup', 'ready_line', 'allow', 'never'].sort())
  })

  it('rules.tool_check_after is a known key', () => {
    expect(BLOCK_KEYS.rules).toContain('tool_check_after')
  })

  it('shape.migration_paths and shape.service_paths are checked', () => {
    passes({ shape: { migration_paths: ['db/migrations/**'], service_paths: ['services/*'] } })
    fails({ shape: { migration_paths: [5] } })
    fails({ shape: { service_paths: [5] } })
  })

  it('rules.tool_check_after is checked', () => {
    passes({ rules: { tool_check_after: 3 } })
    fails({ rules: { tool_check_after: 'three' } })
  })
})

describe('item 8: models is a checked shape', () => {
  const notModels = ['sonnet', 'claude-code/', '/sonnet', 'a/b/c', 'claude code/sonnet']

  it('default, roles and fallback take agent/model', () => {
    passes({
      models: {
        default: 'claude-code/sonnet',
        roles: { reviewer: 'claude-code/opus' },
        fallback: ['codex/default'],
      },
    })
  })

  for (const model of notModels) {
    it(`default ${JSON.stringify(model)} fails`, () => fails({ models: { default: model } }))
    it(`a role ${JSON.stringify(model)} fails`, () =>
      fails({ models: { roles: { reviewer: model } } }))
    it(`a fallback entry ${JSON.stringify(model)} fails`, () =>
      fails({ models: { fallback: [model] } }))
  }

  it('roles as a list fails', () => fails({ models: { roles: ['claude-code/opus'] } }))

  it('advisor as a model passes', () => passes({ models: { advisor: 'claude-code/opus' } }))

  it('advisor as a block with model, when and max_per_run passes', () => {
    passes({
      models: { advisor: { model: 'claude-code/opus', when: ['after-plan'], max_per_run: 5 } },
    })
  })

  it('advisor.max_per_run 0 fails', () => {
    fails({
      models: { advisor: { model: 'claude-code/opus', when: ['after-plan'], max_per_run: 0 } },
    })
  })

  it('escalate with to claude-code/opus passes', () => {
    passes({ models: { escalate: { to: 'claude-code/opus', when: ['second-failed-proof'] } } })
  })

  it('escalate with to opus fails', () => {
    fails({ models: { escalate: { to: 'opus', when: ['second-failed-proof'] } } })
  })
})

describe('item 9: the types', () => {
  it('RepoConfig and the sub-schemas have the right types', () => {
    const config: RepoConfig = repoConfigSchema.parse(BASE)

    expectTypeOf<RepoConfig>().toEqualTypeOf<z.infer<typeof repoConfigSchema>>()
    expectTypeOf(config.limits.daily).toEqualTypeOf<number>()
    expectTypeOf(config.trigger).toEqualTypeOf<
      'claude-routine' | 'github-actions' | 'local' | undefined
    >()

    expectTypeOf<RepoConfig['limits']>().toEqualTypeOf<z.output<typeof limitsSchema>>()
    expectTypeOf<RepoConfig['shape']>().toEqualTypeOf<z.output<typeof shapeSchema>>()
    expectTypeOf<RepoConfig['ops']>().toEqualTypeOf<z.output<typeof opsSchema> | undefined>()
    expectTypeOf<RepoConfig['after_merge']>().toEqualTypeOf<
      z.output<typeof afterMergeSchema> | undefined
    >()
    expectTypeOf<RepoConfig['models']>().toEqualTypeOf<z.output<typeof modelsSchema> | undefined>()

    // @ts-expect-error limits.daily is a number, so the string "30" does not type check.
    const bad: RepoConfig = { ...config, limits: { ...config.limits, daily: '30' } }
    expect(bad).toBeDefined()
  })
})
