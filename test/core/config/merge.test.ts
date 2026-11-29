// Acceptance tests for HL-206 items 1 to 9 and 11: merge the owner's global
// file into hydraloop.yaml. The cases come from .hydraloop/specs/HL-206/spec.md
// and design.md ("The field map", "Rules", "The source map").
//
// mergeConfig is pure. These tests read no home folder and no env. They build
// both inputs in code, or parse the fixture text with the loaders.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseGlobalConfig } from '../../../src/core/config/load-global.js'
import { parseRepoConfig } from '../../../src/core/config/load-repo.js'
import { BLOCK_KEYS, repoConfigSchema } from '../../../src/core/config/schema.js'
import type { GlobalConfig } from '../../../src/core/config/global-schema.js'
import type { RepoConfig, RepoConfigInput } from '../../../src/core/config/schema.js'
import { CONFIG_FIELD_MAP, mergeConfig } from '../../../src/core/config/merge.js'
import type { ConfigFieldRow, ConfigSource, MergedConfig } from '../../../src/core/config/merge.js'

type Data = Record<string, unknown>

const fixture = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../../fixtures/config/${name}`, import.meta.url)), 'utf8')

const HOMEREEL_TEXT = fixture('homereel.yaml')
const GLOBAL_TEXT = fixture('global.yaml')

/** The smallest valid repo file: the three required keys. */
const BASE = { repo: 'son/app', owner: 'son', id: 'AP' } as const

function repoInput(extra: Data = {}): RepoConfigInput {
  return { ...BASE, ...extra }
}

/** A repo input with no owner. Outside the contract; built with a cast (design "A missing owner"). */
function noOwnerInput(extra: Data = {}): RepoConfigInput {
  return { repo: BASE.repo, id: BASE.id, ...extra } as unknown as RepoConfigInput
}

/** The value at a config path such as ["limits", "daily"]. */
function at(config: RepoConfig, path: readonly string[]): unknown {
  let current: unknown = config
  for (const key of path) {
    if (current === null || typeof current !== 'object') {
      return undefined
    }
    current = (current as Data)[key]
  }
  return current
}

/** The entries of the source map whose key starts with `prefix`, as a plain object. */
function sourcesUnder(sources: Record<string, ConfigSource>, prefix: string): Data {
  const out: Data = {}
  for (const key of Object.keys(sources)) {
    if (key === prefix || key.startsWith(`${prefix}.`) || key.startsWith(`${prefix}[`)) {
      out[key] = sources[key]
    }
  }
  return out
}

/** One fill row as a test case: where the value goes, a repo value and a different global value. */
interface FillCase {
  name: string
  /** The path in the merged config. */
  path: readonly string[]
  /** The source map key. */
  key: string
  repoValue: unknown
  globalValue: unknown
  /** The repo input part that sets repoValue. */
  repo: Data
  /** The global config that sets globalValue. */
  global: GlobalConfig
}

const limitCase = (
  field: string,
  globalField: string,
  repoValue: number,
  globalValue: number,
): FillCase => ({
  name: `defaults.${globalField} to limits.${field}`,
  path: ['limits', field],
  key: `limits.${field}`,
  repoValue,
  globalValue,
  repo: { limits: { [field]: repoValue } },
  global: { defaults: { [globalField]: globalValue } },
})

const modelCase = (field: string, repoValue: unknown, globalValue: unknown): FillCase => ({
  name: `models.${field} to models.${field}`,
  path: ['models', field],
  key: `models.${field}`,
  repoValue,
  globalValue,
  repo: { models: { [field]: repoValue } },
  global: { models: { [field]: globalValue } },
})

const FILL_CASES: readonly FillCase[] = [
  {
    name: 'person.name to person',
    path: ['person'],
    key: 'person',
    repoValue: 'Repo Person',
    globalValue: 'Global Name',
    repo: { person: 'Repo Person' },
    global: { person: { name: 'Global Name' } },
  },
  {
    name: 'person.github to owner',
    path: ['owner'],
    key: 'owner',
    repoValue: 'repo-owner',
    globalValue: 'global-owner',
    repo: { owner: 'repo-owner' },
    global: { person: { github: 'global-owner' } },
  },
  {
    name: 'approvers to approvers',
    path: ['approvers'],
    key: 'approvers',
    repoValue: ['repo-approver'],
    globalValue: ['global-one', 'global-two'],
    repo: { approvers: ['repo-approver'] },
    global: { approvers: ['global-one', 'global-two'] },
  },
  {
    name: 'notify to notify',
    path: ['notify'],
    key: 'notify',
    repoValue: { channel: 'telegram', chat_id: '42' },
    globalValue: { channel: 'ntfy', server: 'https://ntfy.sh', topic: 'global-topic' },
    repo: { notify: { channel: 'telegram', chat_id: '42' } },
    global: { notify: { channel: 'ntfy', server: 'https://ntfy.sh', topic: 'global-topic' } },
  },
  limitCase('review_rounds', 'review_rounds', 7, 9),
  limitCase('daily', 'daily_limit', 11, 12),
  limitCase('stale_lock_minutes', 'stale_lock_minutes', 45, 60),
  // A repo 0 still wins: it is a value, not a gap.
  limitCase('max_new_issues', 'max_new_issues', 0, 5),
  modelCase('default', 'claude-code/sonnet', 'codex/default'),
  modelCase('effort', { small: 'high' }, { small: 'low', full: 'max' }),
  modelCase(
    'roles',
    { reviewer: 'claude-code/opus' },
    { reviewer: 'codex/default', security: 'codex/default' },
  ),
  modelCase('advisor', 'claude-code/opus', {
    model: 'codex/default',
    when: ['after-plan'],
    max_per_run: 2,
  }),
  modelCase(
    'escalate',
    { to: 'claude-code/opus' },
    { to: 'codex/default', when: ['second-failed-proof'] },
  ),
  modelCase('fallback', ['codex/default'], ['claude-code/haiku', 'codex/default']),
]

/** A global file that sets every fill field, with values unlike any repo value below. */
const FULL_GLOBAL: GlobalConfig = {
  person: { name: 'Global Name', github: 'global-owner' },
  approvers: ['global-one', 'global-two'],
  notify: { channel: 'ntfy', server: 'https://ntfy.sh', topic: 'global-topic' },
  defaults: { review_rounds: 9, daily_limit: 12, stale_lock_minutes: 60, max_new_issues: 5 },
  models: {
    default: 'codex/default',
    effort: { small: 'low', full: 'max' },
    roles: { reviewer: 'codex/default' },
    advisor: 'codex/default',
    escalate: { to: 'codex/default' },
    fallback: ['claude-code/haiku'],
  },
}

describe('item 1: a repo value wins', () => {
  it.each(FILL_CASES)('$name: the repo value stays, with source repo', (row) => {
    const { config, sources } = mergeConfig(row.global, repoInput(row.repo))
    expect(at(config, row.path)).toEqual(row.repoValue)
    expect(sources[row.key]).toBe('repo')
  })

  it('a repo notify block wins whole, with no global key mixed in', () => {
    const { config } = mergeConfig(
      { notify: { channel: 'ntfy', server: 'https://ntfy.sh', topic: 'global-topic' } },
      repoInput({ notify: { channel: 'telegram', chat_id: '42' } }),
    )
    expect(config.notify).toEqual({ channel: 'telegram', chat_id: '42' })
  })

  it('a repo notify name wins over a global notify block', () => {
    const { config, sources } = mergeConfig(
      { notify: { channel: 'ntfy', topic: 'global-topic' } },
      repoInput({ notify: 'agent-push' }),
    )
    expect(config.notify).toBe('agent-push')
    expect(sources['notify']).toBe('repo')
  })

  it('a repo approvers list wins whole and is not joined', () => {
    const { config } = mergeConfig(
      { approvers: ['global-one'] },
      repoInput({ approvers: ['repo-approver'] }),
    )
    expect(config.approvers).toEqual(['repo-approver'])
  })

  it('a repo models.effort map wins whole, with no global key mixed in', () => {
    const { config } = mergeConfig(
      { models: { effort: { small: 'low', full: 'max' } } },
      repoInput({ models: { effort: { small: 'high' } } }),
    )
    expect(config.models?.effort).toEqual({ small: 'high' })
  })

  it('when the repo sets every fill field, nothing comes from the global file', () => {
    const repo = repoInput({
      owner: 'repo-owner',
      person: 'Repo Person',
      approvers: ['repo-approver'],
      notify: 'none',
      limits: { daily: 1, review_rounds: 2, stale_lock_minutes: 3, max_new_issues: 4 },
      models: {
        default: 'claude-code/sonnet',
        effort: { small: 'high' },
        roles: { reviewer: 'claude-code/opus' },
        advisor: 'claude-code/opus',
        escalate: { to: 'claude-code/opus' },
        fallback: ['codex/default'],
      },
    })
    const merged = mergeConfig(FULL_GLOBAL, repo)
    expect(merged.config).toEqual(repoConfigSchema.parse(structuredClone(repo)))
    expect(Object.values(merged.sources)).not.toContain('global')
  })
})

describe('item 2: the global file fills gaps', () => {
  it.each(FILL_CASES)('$name: a gap gets the global value, with source global', (row) => {
    const repo = row.key === 'owner' ? noOwnerInput() : repoInput()
    const { config, sources } = mergeConfig(row.global, repo)
    expect(at(config, row.path)).toEqual(row.globalValue)
    expect(sources[row.key]).toBe('global')
  })

  it('person.github fills owner for an input built with no owner', () => {
    const { config, sources } = mergeConfig({ person: { github: 'global-owner' } }, noOwnerInput())
    expect(config.owner).toBe('global-owner')
    expect(sources['owner']).toBe('global')
  })

  it('an input with no owner and no person.github throws', () => {
    expect(() => mergeConfig({ person: { name: 'Son' } }, noOwnerInput())).toThrow()
    expect(() => mergeConfig(null, noOwnerInput())).toThrow()
  })

  it('a missing limits block is a gap for all four limits', () => {
    const { config, sources } = mergeConfig(
      {
        defaults: { review_rounds: 9, daily_limit: 12, stale_lock_minutes: 60, max_new_issues: 5 },
      },
      repoInput(),
    )
    expect(config.limits).toEqual({
      daily: 12,
      review_rounds: 9,
      stale_lock_minutes: 60,
      max_new_issues: 5,
    })
    expect(sourcesUnder(sources, 'limits')).toEqual({
      'limits.daily': 'global',
      'limits.review_rounds': 'global',
      'limits.stale_lock_minutes': 'global',
      'limits.max_new_issues': 'global',
    })
  })

  it('a repo limits: {} is a gap for all four limits', () => {
    const { config, sources } = mergeConfig(
      {
        defaults: { review_rounds: 9, daily_limit: 12, stale_lock_minutes: 60, max_new_issues: 5 },
      },
      repoInput({ limits: {} }),
    )
    expect(config.limits).toEqual({
      daily: 12,
      review_rounds: 9,
      stale_lock_minutes: 60,
      max_new_issues: 5,
    })
    expect(sourcesUnder(sources, 'limits')).toEqual({
      'limits.daily': 'global',
      'limits.review_rounds': 'global',
      'limits.stale_lock_minutes': 'global',
      'limits.max_new_issues': 'global',
    })
  })

  it('a global max_new_issues of 0 fills the gap', () => {
    const { config, sources } = mergeConfig({ defaults: { max_new_issues: 0 } }, repoInput())
    expect(config.limits.max_new_issues).toBe(0)
    expect(sources['limits.max_new_issues']).toBe('global')
  })

  it('a repo key that holds undefined is a gap', () => {
    const { config, sources } = mergeConfig(
      { person: { name: 'Global Name' }, defaults: { daily_limit: 12 } },
      repoInput({ person: undefined, limits: { daily: undefined, review_rounds: 4 } }),
    )
    expect(config.person).toBe('Global Name')
    expect(config.limits.daily).toBe(12)
    expect(config.limits.review_rounds).toBe(4)
    expect(sources['person']).toBe('global')
    expect(sources['limits.daily']).toBe('global')
    expect(sources['limits.review_rounds']).toBe('repo')
  })

  it('a repo with only the required keys gets every fill field from the global file', () => {
    const { config } = mergeConfig(FULL_GLOBAL, noOwnerInput())
    expect(config).toEqual({
      repo: 'son/app',
      owner: 'global-owner',
      id: 'AP',
      person: 'Global Name',
      approvers: ['global-one', 'global-two'],
      notify: { channel: 'ntfy', server: 'https://ntfy.sh', topic: 'global-topic' },
      limits: { daily: 12, review_rounds: 9, stale_lock_minutes: 60, max_new_issues: 5 },
      merge: { wait_for_ci: true },
      models: {
        default: 'codex/default',
        effort: { small: 'low', full: 'max' },
        roles: { reviewer: 'codex/default' },
        advisor: 'codex/default',
        escalate: { to: 'codex/default' },
        fallback: ['claude-code/haiku'],
      },
      memory: { dir: '.hydraloop/memory' },
      shape: { review_rounds: 2 },
    })
  })
})

describe('item 3: the never lists are joined', () => {
  it('puts the repo items first, then the global items, each in order', () => {
    const { config, sources } = mergeConfig(
      { never: ['global one', 'global two'] },
      repoInput({ never: ['repo one', 'repo two'] }),
    )
    expect(config.never).toEqual(['repo one', 'repo two', 'global one', 'global two'])
    expect(sourcesUnder(sources, 'never')).toEqual({
      'never[0]': 'repo',
      'never[1]': 'repo',
      'never[2]': 'global',
      'never[3]': 'global',
    })
  })

  it('removes an item in both files and keeps the repo one', () => {
    const { config, sources } = mergeConfig(
      { never: ['global one', 'shared', 'global two'] },
      repoInput({ never: ['shared', 'repo one'] }),
    )
    expect(config.never).toEqual(['shared', 'repo one', 'global one', 'global two'])
    expect(sourcesUnder(sources, 'never')).toEqual({
      'never[0]': 'repo',
      'never[1]': 'repo',
      'never[2]': 'global',
      'never[3]': 'global',
    })
  })

  it('removes duplicates inside each file, keeping the first one', () => {
    const { config, sources } = mergeConfig(
      { never: ['b', 'c', 'b', 'c'] },
      repoInput({ never: ['a', 'b', 'a'] }),
    )
    expect(config.never).toEqual(['a', 'b', 'c'])
    expect(sourcesUnder(sources, 'never')).toEqual({
      'never[0]': 'repo',
      'never[1]': 'repo',
      'never[2]': 'global',
    })
  })

  it('compares the exact text, with no trim and no case change', () => {
    const { config } = mergeConfig(
      { never: ['publish to npm', 'Publish to npm ', 'Publish to npm'] },
      repoInput({ never: ['Publish to npm'] }),
    )
    expect(config.never).toEqual(['Publish to npm', 'publish to npm', 'Publish to npm '])
  })

  it('a repo never: [] still gets the global items', () => {
    const { config, sources } = mergeConfig({ never: ['global one'] }, repoInput({ never: [] }))
    expect(config.never).toEqual(['global one'])
    expect(sourcesUnder(sources, 'never')).toEqual({ 'never[0]': 'global' })
  })

  it('a repo with no never key gets the global items', () => {
    const { config, sources } = mergeConfig(
      { never: ['global one', 'global one', 'global two'] },
      repoInput(),
    )
    expect(config.never).toEqual(['global one', 'global two'])
    expect(sourcesUnder(sources, 'never')).toEqual({ 'never[0]': 'global', 'never[1]': 'global' })
  })

  it('a repo list with no global never stays as it is', () => {
    const { config, sources } = mergeConfig(
      { person: { name: 'Son' } },
      repoInput({ never: ['repo one'] }),
    )
    expect(config.never).toEqual(['repo one'])
    expect(sourcesUnder(sources, 'never')).toEqual({ 'never[0]': 'repo' })
  })

  it('an empty merged list has one entry, never: repo', () => {
    for (const global of [{}, { never: [] }] as GlobalConfig[]) {
      const { config, sources } = mergeConfig(global, repoInput({ never: [] }))
      expect(config.never).toEqual([])
      expect(sourcesUnder(sources, 'never')).toEqual({ never: 'repo' })
    }
  })

  it('an empty repo list with a null global file has one entry, never: repo', () => {
    const { config, sources } = mergeConfig(null, repoInput({ never: [] }))
    expect(config.never).toEqual([])
    expect(sourcesUnder(sources, 'never')).toEqual({ never: 'repo' })
  })

  it('no never key when neither file has one', () => {
    const { config, sources } = mergeConfig({ person: { name: 'Son' } }, repoInput())
    expect(Object.prototype.hasOwnProperty.call(config, 'never')).toBe(false)
    expect(sourcesUnder(sources, 'never')).toEqual({})
  })
})

describe('item 4: defaults', () => {
  it('a value neither file sets comes from the schema, with source default', () => {
    const { config, sources } = mergeConfig({ person: { name: 'Son' } }, repoInput())
    expect(config.limits.daily).toBe(30)
    expect(config.merge.wait_for_ci).toBe(true)
    expect(config.memory.dir).toBe('.hydraloop/memory')
    expect(config.shape.review_rounds).toBe(2)
    expect(sources['limits.daily']).toBe('default')
    expect(sources['merge.wait_for_ci']).toBe('default')
    expect(sources['memory.dir']).toBe('default')
    expect(sources['shape.review_rounds']).toBe('default')
  })

  it('a block can mix repo, global and default values', () => {
    const { config, sources } = mergeConfig(
      { defaults: { review_rounds: 9 } },
      repoInput({ limits: { daily: 5 } }),
    )
    expect(config.limits).toEqual({
      daily: 5,
      review_rounds: 9,
      stale_lock_minutes: 90,
      max_new_issues: 3,
    })
    expect(sourcesUnder(sources, 'limits')).toEqual({
      'limits.daily': 'repo',
      'limits.review_rounds': 'global',
      'limits.stale_lock_minutes': 'default',
      'limits.max_new_issues': 'default',
    })
  })

  it('a global key that holds undefined fills nothing', () => {
    const { config, sources } = mergeConfig({ defaults: { daily_limit: undefined } }, repoInput())
    expect(config.limits.daily).toBe(30)
    expect(sources['limits.daily']).toBe('default')
  })

  it('mergeConfig(null, repo) gives the parsed repo config, with sources repo or default', () => {
    const repo = repoInput({
      checks: ['npm test'],
      limits: { daily: 5 },
      merge: { method: 'squash' },
    })
    const { config, sources } = mergeConfig(null, repo)
    expect(config).toEqual(repoConfigSchema.parse(structuredClone(repo)))
    expect(sources).toEqual({
      repo: 'repo',
      owner: 'repo',
      id: 'repo',
      checks: 'repo',
      'limits.daily': 'repo',
      'limits.review_rounds': 'default',
      'limits.stale_lock_minutes': 'default',
      'limits.max_new_issues': 'default',
      'merge.method': 'repo',
      'merge.wait_for_ci': 'default',
      'memory.dir': 'default',
      'shape.review_rounds': 'default',
    })
  })

  it('mergeConfig(null, input) of the Homereel file equals its parsed config', () => {
    const parsed = parseRepoConfig(HOMEREEL_TEXT)
    const { config, sources } = mergeConfig(null, parsed.input)
    expect(config).toEqual(parsed.config)
    for (const source of Object.values(sources)) {
      expect(['repo', 'default']).toContain(source)
    }
  })

  it('an empty global file gives the same result as no global file', () => {
    const repo = repoInput({ never: ['repo one'], models: { default: 'claude-code/sonnet' } })
    expect(mergeConfig({}, repo)).toEqual(mergeConfig(null, repo))
  })
})

describe('item 5: models merge per key', () => {
  it('the repo sets models.default and the global file fills models.roles', () => {
    const { config, sources } = mergeConfig(
      { models: { default: 'codex/default', roles: { reviewer: 'claude-code/opus' } } },
      repoInput({ models: { default: 'claude-code/sonnet' } }),
    )
    expect(config.models).toEqual({
      default: 'claude-code/sonnet',
      roles: { reviewer: 'claude-code/opus' },
    })
    expect(sourcesUnder(sources, 'models')).toEqual({
      'models.default': 'repo',
      'models.roles': 'global',
    })
  })

  it('each models key keeps its own source', () => {
    const { config, sources } = mergeConfig(
      {
        models: {
          effort: { small: 'low' },
          advisor: 'claude-code/opus',
          fallback: ['codex/default'],
        },
      },
      repoInput({
        models: { roles: { reviewer: 'claude-code/opus' }, escalate: { to: 'claude-code/opus' } },
      }),
    )
    expect(config.models).toEqual({
      effort: { small: 'low' },
      roles: { reviewer: 'claude-code/opus' },
      advisor: 'claude-code/opus',
      escalate: { to: 'claude-code/opus' },
      fallback: ['codex/default'],
    })
    expect(sourcesUnder(sources, 'models')).toEqual({
      'models.effort': 'global',
      'models.roles': 'repo',
      'models.advisor': 'global',
      'models.escalate': 'repo',
      'models.fallback': 'global',
    })
  })

  it('a repo models: {} is a gap for every models key', () => {
    const { config, sources } = mergeConfig(
      { models: { default: 'codex/default' } },
      repoInput({ models: {} }),
    )
    expect(config.models).toEqual({ default: 'codex/default' })
    expect(sourcesUnder(sources, 'models')).toEqual({ 'models.default': 'global' })
  })

  it('no models key when neither file has one', () => {
    const { config, sources } = mergeConfig({ person: { name: 'Son' } }, repoInput())
    expect(config.models).toBeUndefined()
    expect(sourcesUnder(sources, 'models')).toEqual({})
  })
})

describe('item 6: what is not mapped', () => {
  const UNMAPPED: GlobalConfig = {
    version: 1,
    person: { style: '~/.hydraloop/style.md', timezone: 'Europe/Berlin', nickname: 'sn' },
    github: { transport: 'rest' },
    agents: { 'claude-code': { command: 'claude -p' } },
    defaults: { weekly_limit: 4 },
    models: { sparkle: 'claude-code/opus' },
    extra: { deep: true },
  }

  it('global-only keys and unknown global keys never show up in the merged config', () => {
    const { config } = mergeConfig(UNMAPPED, repoInput())
    const data = config as Data
    for (const key of [
      'version',
      'github',
      'agents',
      'defaults',
      'extra',
      'style',
      'timezone',
      'transport',
    ]) {
      expect(Object.prototype.hasOwnProperty.call(data, key)).toBe(false)
    }
    expect(config.person).toBeUndefined()
    expect(config.limits).not.toHaveProperty('weekly_limit')
    expect(config.models?.['sparkle']).toBeUndefined()
  })

  it('a global file with only unmapped keys gives the same result as no global file', () => {
    const repo = repoInput({ checks: ['npm test'] })
    const merged = mergeConfig(UNMAPPED, repo)
    const alone = mergeConfig(null, repo)
    expect(merged.config).toEqual(alone.config)
    expect(merged.sources).toEqual(alone.sources)
  })

  it('keeps an unknown repo key at the top level, with source repo', () => {
    const { config, sources } = mergeConfig({}, repoInput({ extra_top: { deep: 1 } }))
    expect((config as Data)['extra_top']).toEqual({ deep: 1 })
    expect(sources['extra_top']).toBe('repo')
    expect(sourcesUnder(sources, 'extra_top')).toEqual({ extra_top: 'repo' })
  })

  it('keeps an unknown repo key in a block, with source repo', () => {
    const { config, sources } = mergeConfig(
      { defaults: { daily_limit: 12 }, models: { default: 'codex/default' } },
      repoInput({ limits: { weekly: 2 }, models: { sparkle: 'on' } }),
    )
    expect((config.limits as Data)['weekly']).toBe(2)
    expect(config.limits.daily).toBe(12)
    expect((config.models as Data)['sparkle']).toBe('on')
    expect(sources['limits.weekly']).toBe('repo')
    expect(sources['limits.daily']).toBe('global')
    expect(sources['models.sparkle']).toBe('repo')
    expect(sources['models.default']).toBe('global')
  })

  it('writes an odd key in brackets', () => {
    const { config, sources } = mergeConfig({}, repoInput({ limits: { 'a.b': 3 }, 'my key': 1 }))
    expect((config.limits as Data)['a.b']).toBe(3)
    expect(sources['limits["a.b"]']).toBe('repo')
    expect(sources['["my key"]']).toBe('repo')
    expect(sources['limits.a.b']).toBeUndefined()
  })
})

describe('item 7: the source map', () => {
  const REPO = repoInput({
    checks: ['npm test'],
    rules: { hard: ['CLAUDE.md'] },
    limits: { daily: 5 },
    merge: { method: 'squash' },
    models: { default: 'claude-code/sonnet' },
    never: ['shared'],
  })
  const GLOBAL: GlobalConfig = {
    version: 1,
    person: { name: 'Son', github: 'global-owner', timezone: 'Europe/Berlin' },
    approvers: ['son'],
    notify: 'agent-push',
    defaults: { review_rounds: 4 },
    models: { default: 'codex/default', roles: { reviewer: 'claude-code/opus' } },
    never: ['shared', 'global one'],
  }

  it('equals the exact expected map', () => {
    const { config, sources } = mergeConfig(GLOBAL, REPO)
    expect(config).toEqual({
      repo: 'son/app',
      owner: 'son',
      id: 'AP',
      person: 'Son',
      approvers: ['son'],
      notify: 'agent-push',
      checks: ['npm test'],
      rules: { hard: ['CLAUDE.md'] },
      limits: { daily: 5, review_rounds: 4, stale_lock_minutes: 90, max_new_issues: 3 },
      merge: { method: 'squash', wait_for_ci: true },
      models: { default: 'claude-code/sonnet', roles: { reviewer: 'claude-code/opus' } },
      memory: { dir: '.hydraloop/memory' },
      shape: { review_rounds: 2 },
      never: ['shared', 'global one'],
    })
    expect(sources).toEqual({
      repo: 'repo',
      owner: 'repo',
      id: 'repo',
      person: 'global',
      approvers: 'global',
      notify: 'global',
      checks: 'repo',
      rules: 'repo',
      'limits.daily': 'repo',
      'limits.review_rounds': 'global',
      'limits.stale_lock_minutes': 'default',
      'limits.max_new_issues': 'default',
      'merge.method': 'repo',
      'merge.wait_for_ci': 'default',
      'models.default': 'repo',
      'models.roles': 'global',
      'memory.dir': 'default',
      'shape.review_rounds': 'default',
      'never[0]': 'repo',
      'never[1]': 'global',
    })
  })

  it('has no prototype', () => {
    const { sources } = mergeConfig(GLOBAL, REPO)
    expect(Object.getPrototypeOf(sources)).toBeNull()
    expect(sources['constructor']).toBeUndefined()
    // eslint-disable-next-line @typescript-eslint/unbound-method -- reads the key on purpose: sources has no prototype.
    expect(sources['toString']).toBeUndefined()
  })

  it('an unknown repo key named constructor is a plain entry', () => {
    const { config, sources } = mergeConfig(null, repoInput({ constructor: 'kept' }))
    expect((config as Data)['constructor']).toBe('kept')
    expect(sources['constructor']).toBe('repo')
  })

  it('lists no key the config does not hold', () => {
    const { config, sources } = mergeConfig(GLOBAL, REPO)
    for (const key of Object.keys(sources)) {
      // Every key here is plain words, dots and list indexes.
      const path = key.split(/\.|\[(\d+)\]/).filter((part) => part !== undefined && part !== '')
      expect(at(config, path), key).not.toBeUndefined()
    }
    for (const absent of [
      'merge.owner_paths',
      'models.effort',
      'never',
      'limits',
      'version',
      'github',
    ]) {
      expect(Object.keys(sources)).not.toContain(absent)
    }
  })

  it('every source is repo, global or default', () => {
    const { sources } = mergeConfig(GLOBAL, REPO)
    for (const source of Object.values(sources)) {
      expect(['repo', 'global', 'default']).toContain(source)
    }
  })
})

/** Every object and array reachable from a value. */
function objectsIn(value: unknown, out: Set<object> = new Set()): Set<object> {
  if (value !== null && typeof value === 'object' && !out.has(value)) {
    out.add(value)
    for (const inner of Object.values(value)) {
      objectsIn(inner, out)
    }
  }
  return out
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const inner of Object.values(value)) {
      deepFreeze(inner)
    }
    Object.freeze(value)
  }
  return value
}

describe('item 8: the inputs stay as they are', () => {
  const makeRepo = (): RepoConfigInput =>
    repoInput({
      approvers: ['repo-approver'],
      limits: {},
      models: { effort: { small: 'high' } },
      never: ['shared', 'repo one'],
      rules: { hard: ['CLAUDE.md'] },
      extra_top: { deep: { list: [1, 2] } },
    })
  const makeGlobal = (): GlobalConfig => ({
    person: { name: 'Son', github: 'son' },
    // zod copies known blocks; the value of an unknown key is kept as is, so it shows a shared object.
    notify: { channel: 'ntfy', server: 'https://ntfy.sh', topic: 't', extra: { deep: [1] } },
    defaults: { daily_limit: 12 },
    models: {
      roles: { reviewer: 'claude-code/opus' },
      advisor: { model: 'claude-code/opus', when: ['after-plan'] },
      fallback: ['codex/default'],
    },
    agents: { 'claude-code': { command: 'claude -p' } },
    never: ['shared', 'global one'],
  })

  it('both inputs deep-equal copies made before the merge', () => {
    const repo = makeRepo()
    const global = makeGlobal()
    const repoBefore = structuredClone(repo)
    const globalBefore = structuredClone(global)
    mergeConfig(global, repo)
    // Strict: a key added with the value undefined counts as a change.
    expect(repo).toStrictEqual(repoBefore)
    expect(global).toStrictEqual(globalBefore)
    expect(repo.limits).toEqual({})
  })

  it('works on deep-frozen inputs', () => {
    const repo = deepFreeze(makeRepo())
    const global = deepFreeze(makeGlobal())
    expect(() => mergeConfig(global, repo)).not.toThrow()
    expect(() => mergeConfig(null, repo)).not.toThrow()
  })

  it('no object in the result is an object from either input', () => {
    const repo = makeRepo()
    const global = makeGlobal()
    const inputs = new Set([...objectsIn(repo), ...objectsIn(global)])
    const result: MergedConfig = mergeConfig(global, repo)
    for (const value of objectsIn(result)) {
      expect(inputs.has(value)).toBe(false)
    }
  })

  it('no object in the result is from the repo input when the global file is null', () => {
    const repo = makeRepo()
    const inputs = objectsIn(repo)
    for (const value of objectsIn(mergeConfig(null, repo))) {
      expect(inputs.has(value)).toBe(false)
    }
  })

  it('a change to the result does not reach the inputs', () => {
    const repo = makeRepo()
    const global = makeGlobal()
    const { config } = mergeConfig(global, repo)
    config.never?.push('added')
    config.models?.fallback?.push('added/model')
    ;(config.rules as Data)['conventions'] = ['x']
    expect(repo.never).toEqual(['shared', 'repo one'])
    expect(global.never).toEqual(['shared', 'global one'])
    expect(global.models?.fallback).toEqual(['codex/default'])
    expect(repo.rules).toEqual({ hard: ['CLAUDE.md'] })
  })
})

describe('item 9: CONFIG_FIELD_MAP', () => {
  const EXPECTED: ConfigFieldRow[] = [
    { global: ['person', 'name'], repo: ['person'], how: 'fill' },
    { global: ['person', 'github'], repo: ['owner'], how: 'fill' },
    { global: ['approvers'], repo: ['approvers'], how: 'fill' },
    { global: ['notify'], repo: ['notify'], how: 'fill' },
    { global: ['defaults', 'review_rounds'], repo: ['limits', 'review_rounds'], how: 'fill' },
    { global: ['defaults', 'daily_limit'], repo: ['limits', 'daily'], how: 'fill' },
    {
      global: ['defaults', 'stale_lock_minutes'],
      repo: ['limits', 'stale_lock_minutes'],
      how: 'fill',
    },
    { global: ['defaults', 'max_new_issues'], repo: ['limits', 'max_new_issues'], how: 'fill' },
    { global: ['models', 'default'], repo: ['models', 'default'], how: 'fill' },
    { global: ['models', 'effort'], repo: ['models', 'effort'], how: 'fill' },
    { global: ['models', 'roles'], repo: ['models', 'roles'], how: 'fill' },
    { global: ['models', 'advisor'], repo: ['models', 'advisor'], how: 'fill' },
    { global: ['models', 'escalate'], repo: ['models', 'escalate'], how: 'fill' },
    { global: ['models', 'fallback'], repo: ['models', 'fallback'], how: 'fill' },
    { global: ['never'], repo: ['never'], how: 'join' },
  ]

  it("holds the rows of the design's field map and nothing else", () => {
    expect(CONFIG_FIELD_MAP).toHaveLength(EXPECTED.length)
    expect([...CONFIG_FIELD_MAP]).toEqual(expect.arrayContaining(EXPECTED))
    for (const row of CONFIG_FIELD_MAP) {
      expect(Object.keys(row).sort()).toEqual(['global', 'how', 'repo'])
    }
  })

  it('has one row per models key', () => {
    const modelRows = CONFIG_FIELD_MAP.filter((row) => row.repo[0] === 'models')
    expect(modelRows.map((row) => row.repo[1]).sort()).toEqual([...BLOCK_KEYS.models].sort())
    for (const row of modelRows) {
      expect(row.global).toEqual(row.repo)
      expect(row.how).toBe('fill')
    }
  })

  it('joins only never', () => {
    const joins = CONFIG_FIELD_MAP.filter((row) => row.how === 'join')
    expect(joins).toEqual([{ global: ['never'], repo: ['never'], how: 'join' }])
  })

  it('is deep frozen: the list, each row and each path', () => {
    expect(Object.isFrozen(CONFIG_FIELD_MAP)).toBe(true)
    for (const row of CONFIG_FIELD_MAP) {
      expect(Object.isFrozen(row)).toBe(true)
      expect(Object.isFrozen(row.global)).toBe(true)
      expect(Object.isFrozen(row.repo)).toBe(true)
    }
    const list = CONFIG_FIELD_MAP as unknown as ConfigFieldRow[]
    expect(() => list.push({ global: ['x'], repo: ['x'], how: 'fill' })).toThrow(TypeError)
    const first = CONFIG_FIELD_MAP[0] as unknown as { how: string; global: string[] }
    expect(() => {
      first.how = 'join'
    }).toThrow(TypeError)
    expect(() => first.global.push('x')).toThrow(TypeError)
    expect(CONFIG_FIELD_MAP).toHaveLength(EXPECTED.length)
  })
})

describe('item 11: the two fixtures together', () => {
  const repo = parseRepoConfig(HOMEREEL_TEXT)
  const global = parseGlobalConfig(GLOBAL_TEXT)

  it('parses both fixtures with no warnings', () => {
    expect(repo.warnings).toEqual([])
    expect(global.warnings).toEqual([])
  })

  it('keeps every Homereel value, fills only person and joins the never lists', () => {
    const { config } = mergeConfig(global.config, repo.input)
    expect(config).toEqual({
      ...repo.config,
      person: 'Son',
      never: [
        'write to the production database from a task run',
        'change the deploy workflow in a task PR',
        'push to the default branch',
        'publish to npm',
      ],
    })
  })

  it('keeps the Homereel notify, approvers, limits and models whole', () => {
    const { config } = mergeConfig(global.config, repo.input)
    expect(config.notify).toEqual({
      channel: 'ntfy',
      server: 'https://ntfy.sh',
      topic: 'homereel-runs',
    })
    expect(config.approvers).toEqual(['son-nguyen-301'])
    expect(config.limits).toEqual({
      daily: 20,
      review_rounds: 3,
      stale_lock_minutes: 90,
      max_new_issues: 3,
    })
    expect(config.models).toEqual(repo.config.models)
    expect(config.models?.effort).toEqual({ small: 'low', feature: 'medium', full: 'high' })
  })

  it('gives source global only to what Homereel leaves out', () => {
    const { sources } = mergeConfig(global.config, repo.input)
    const fromGlobal = Object.keys(sources).filter((key) => sources[key] === 'global')
    expect(fromGlobal.sort()).toEqual(['never[2]', 'never[3]', 'person'])
    expect(Object.values(sources)).not.toContain('default')
    expect(sourcesUnder(sources, 'never')).toEqual({
      'never[0]': 'repo',
      'never[1]': 'repo',
      'never[2]': 'global',
      'never[3]': 'global',
    })
  })

  it('leaves the global-only keys out of the merged config', () => {
    const { config } = mergeConfig(global.config, repo.input)
    const data = config as Data
    for (const key of ['version', 'github', 'agents', 'defaults']) {
      expect(Object.prototype.hasOwnProperty.call(data, key)).toBe(false)
    }
  })
})
