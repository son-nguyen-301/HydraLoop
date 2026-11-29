// Acceptance tests for HL-203 item 6: hydraloop config show, run through
// runCli and defaultRegistry(deps) with a fake CliIo.
// The cases come from .hydraloop/specs/HL-203/spec.md.
//
// No test reads process.env, the real home folder or ~/.hydraloop. Every run
// passes its own env, and the folder through deps.cwd (vitest workers cannot
// chdir). Each test makes a fresh temp folder and removes it after.
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parse } from 'yaml'
import { defaultRegistry } from '../../src/cli/commands.js'
import { runCli } from '../../src/cli/run.js'
import type { CliIo } from '../../src/cli/run.js'
import { loadConfig } from '../../src/core/config/index.js'
import type { LoadedConfig } from '../../src/core/config/index.js'
import { ConfigError } from '../../src/core/config/issue-lines.js'
import type { Env } from '../../src/core/env.js'

const FIXTURES = new URL('../fixtures/config/', import.meta.url)
const HOMEREEL = new URL('homereel.yaml', FIXTURES)
const BROKEN = new URL('broken.yaml', FIXTURES)

const CLOUD_LINE =
  'cloud run (CLAUDE_CODE_REMOTE=true): only hydraloop.yaml is read; the global config is skipped'

const unknown = (file: string, path: string): string =>
  `${file}: unknown key ${path}; it is kept but not used`

// The Homereel file with two unknown keys: one inside the notify block, one at the top.
async function homereelWithUnknownKeys(): Promise<string> {
  const text = await readFile(HOMEREEL, 'utf8')
  const withSound = text.replace(
    '  topic: homereel-runs\n',
    '  topic: homereel-runs\n  sound: loud\n',
  )
  if (withSound === text) {
    throw new Error('the Homereel fixture has no notify topic line')
  }
  return `${withSound}colour: blue\n`
}

const REPO_WARNINGS = [
  unknown('hydraloop.yaml', 'notify.sound'),
  unknown('hydraloop.yaml', 'colour'),
]

const GLOBAL_WITH_UNKNOWN_KEYS = 'version: 1\nshoe: 3\nperson:\n  name: Son\n  hat: red\n'

const BAD_GLOBAL = 'defaults:\n  daily_limit: -1\n'

const folders: string[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

interface Place {
  repo: string
  home: string
  user: string
}

async function freshPlace(): Promise<Place> {
  const root = await mkdtemp(join(tmpdir(), 'hl-203-show-'))
  folders.push(root)
  const place = { repo: join(root, 'repo'), home: join(root, 'home'), user: join(root, 'user') }
  await Promise.all([mkdir(place.repo), mkdir(place.home), mkdir(place.user)])
  return place
}

async function withRepoFile(place: Place, from: URL | string): Promise<void> {
  const file = join(place.repo, 'hydraloop.yaml')
  if (typeof from === 'string') {
    await writeFile(file, from)
  } else {
    await copyFile(from, file)
  }
}

async function withGlobalFile(place: Place, text: string): Promise<string> {
  const file = join(place.home, 'config.yaml')
  await writeFile(file, text)
  return file
}

const localEnv = (place: Place): Env => ({ HYDRALOOP_LOCAL: 'true', HYDRALOOP_HOME: place.home })

const cloudEnv = (place: Place): Env => ({ CLAUDE_CODE_REMOTE: 'true', HYDRALOOP_HOME: place.home })

interface FakeIo extends CliIo {
  out: string
  err: string
}

function fakeIo(): FakeIo {
  const io: FakeIo = {
    out: '',
    err: '',
    stdout(text: string) {
      io.out += text
    },
    stderr(text: string) {
      io.err += text
    },
  }
  return io
}

interface Ran {
  code: number
  out: string
  err: string
}

async function run(argv: string[], place: Place, env: Env): Promise<Ran> {
  const io = fakeIo()
  const registry = defaultRegistry({ cwd: () => place.repo, env, userHome: place.user })
  const code = await runCli(argv, { registry, version: '9.9.9', io })
  return { code, out: io.out, err: io.err }
}

function expected(place: Place, env: Env): Promise<LoadedConfig> {
  return loadConfig(place.repo, { env, userHome: place.user, log: () => {} })
}

async function expectedLines(place: Place, env: Env): Promise<readonly string[]> {
  try {
    await expected(place, env)
  } catch (err) {
    if (err instanceof ConfigError) {
      return err.lines
    }
    throw err
  }
  throw new Error('loadConfig did not throw')
}

function oneJsonLine(out: string): { ok: unknown; text: unknown; data: unknown } {
  expect(out.endsWith('\n')).toBe(true)
  const body = out.slice(0, -1)
  expect(body).not.toContain('\n')
  return JSON.parse(body) as { ok: unknown; text: unknown; data: unknown }
}

/** The comment lines config show should print first. */
const comments = (want: LoadedConfig): string =>
  [
    ...want.lines.map((line) => `# note: ${line}\n`),
    ...want.warnings.map((line) => `# warning: ${line}\n`),
  ].join('')

describe('item 6: config show', () => {
  it('prints YAML that parses back to the merged config, for the Homereel file', async () => {
    const place = await freshPlace()
    await withRepoFile(place, HOMEREEL)
    const env = localEnv(place)
    const want = await expected(place, env)

    const ran = await run(['config', 'show'], place, env)

    expect(ran.code).toBe(0)
    expect(ran.err).toBe('')
    expect(ran.out).not.toMatch(/^#/m)
    expect(parse(ran.out) as unknown).toEqual(want.config)
    expect((parse(ran.out) as { repo?: unknown }).repo).toBe('son-nguyen-301/homereel')
  })

  it('prints the warnings as # warning: lines, repo first, then the global ones', async () => {
    const place = await freshPlace()
    await withRepoFile(place, await homereelWithUnknownKeys())
    const globalFile = await withGlobalFile(place, GLOBAL_WITH_UNKNOWN_KEYS)
    const env = localEnv(place)
    const want = await expected(place, env)
    expect(want.warnings).toEqual([
      ...REPO_WARNINGS,
      unknown(globalFile, 'shoe'),
      unknown(globalFile, 'person.hat'),
    ])

    const ran = await run(['config', 'show'], place, env)

    expect(ran.code).toBe(0)
    expect(ran.err).toBe('')
    const head = comments(want)
    expect(ran.out.startsWith(head)).toBe(true)
    expect(ran.out.slice(head.length)).not.toMatch(/^#/m)
    expect(parse(ran.out) as unknown).toEqual(want.config)
  })

  it('prints the cloud note as a # note: line, and writes nothing to process.stderr', async () => {
    const place = await freshPlace()
    await withRepoFile(place, await homereelWithUnknownKeys())
    await withGlobalFile(place, GLOBAL_WITH_UNKNOWN_KEYS)
    const env = cloudEnv(place)
    const want = await expected(place, env)
    const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

    const ran = await run(['config', 'show'], place, env)

    expect(write).not.toHaveBeenCalled()
    expect(ran.code).toBe(0)
    expect(ran.err).toBe('')
    const head = `# note: ${CLOUD_LINE}\n${REPO_WARNINGS.map((line) => `# warning: ${line}\n`).join('')}`
    expect(comments(want)).toBe(head)
    expect(ran.out.startsWith(head)).toBe(true)
    expect(ran.out.slice(head.length)).not.toMatch(/^#/m)
    expect(parse(ran.out) as unknown).toEqual(want.config)
  })

  it('shows a value from the global file in the YAML', async () => {
    const place = await freshPlace()
    await withRepoFile(place, 'repo: son/app\nowner: son\nid: AP\n')
    await withGlobalFile(place, 'defaults:\n  daily_limit: 7\n')
    const env = localEnv(place)
    const want = await expected(place, env)

    const ran = await run(['config', 'show'], place, env)

    expect(ran.code).toBe(0)
    expect(ran.err).toBe('')
    const shown = parse(ran.out) as { limits?: { daily?: unknown } }
    expect(shown).toEqual(want.config)
    expect(shown.limits?.daily).toBe(7)
  })
})

describe('item 6: config show --json', () => {
  const cases = [
    { name: 'the Homereel file, local, no global file', unknownKeys: false, cloud: false },
    { name: 'unknown keys, local, a global file', unknownKeys: true, cloud: false },
    { name: 'unknown keys, cloud', unknownKeys: true, cloud: true },
  ]

  for (const c of cases) {
    it(`gives the same data as config check --json: ${c.name}`, async () => {
      const place = await freshPlace()
      await withRepoFile(place, c.unknownKeys ? await homereelWithUnknownKeys() : HOMEREEL)
      if (c.unknownKeys) {
        await withGlobalFile(place, GLOBAL_WITH_UNKNOWN_KEYS)
      }
      const env = c.cloud ? cloudEnv(place) : localEnv(place)
      const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

      const plain = await run(['config', 'show'], place, env)
      const show = await run(['config', 'show', '--json'], place, env)
      const check = await run(['config', 'check', '--json'], place, env)

      expect(write).not.toHaveBeenCalled()
      expect(show.code).toBe(0)
      expect(show.err).toBe('')
      expect(check.code).toBe(0)
      const showBody = oneJsonLine(show.out)
      const checkBody = oneJsonLine(check.out)
      expect(showBody.ok).toBe(true)
      expect(showBody.text).toBe(plain.out.slice(0, -1))
      expect(showBody.data).toEqual(checkBody.data)
      expect(showBody.data).toMatchObject({
        files: { repo: join(resolve(place.repo), 'hydraloop.yaml') },
      })
    })
  }
})

describe('item 6: config show on a bad config', () => {
  it('broken.yaml exits 20 with the same stderr line as config check', async () => {
    const place = await freshPlace()
    await withRepoFile(place, BROKEN)
    const env = localEnv(place)
    const lines = await expectedLines(place, env)

    const show = await run(['config', 'show'], place, env)
    const check = await run(['config', 'check'], place, env)

    expect(show.code).toBe(20)
    expect(show.out).toBe('')
    expect(show.err).toBe(`hydraloop: CONFIG_INVALID: ${lines.join('; ')}\n`)
    expect(show.err).toBe(check.err)
  })

  it('broken.yaml with --json prints the D-009 JSON line on stderr', async () => {
    const place = await freshPlace()
    await withRepoFile(place, BROKEN)
    const env = localEnv(place)
    const lines = await expectedLines(place, env)

    const ran = await run(['config', 'show', '--json'], place, env)

    expect(ran.code).toBe(20)
    expect(ran.out).toBe('')
    expect(JSON.parse(ran.err) as unknown).toEqual({
      ok: false,
      text: lines.join('; '),
      data: { code: 'CONFIG_INVALID', exitCode: 20 },
    })
  })

  it('a folder with no hydraloop.yaml exits 20 with the not found line', async () => {
    const place = await freshPlace()

    const ran = await run(['config', 'show'], place, localEnv(place))

    expect(ran.code).toBe(20)
    expect(ran.out).toBe('')
    expect(ran.err).toBe(
      `hydraloop: CONFIG_INVALID: hydraloop.yaml: not found in ${resolve(place.repo)}\n`,
    )
  })

  it('a bad global file on a local run exits 20 with the same line as config check', async () => {
    const place = await freshPlace()
    await withRepoFile(place, HOMEREEL)
    await withGlobalFile(place, BAD_GLOBAL)
    const env = localEnv(place)
    const lines = await expectedLines(place, env)

    const show = await run(['config', 'show'], place, env)
    const check = await run(['config', 'check'], place, env)

    expect(show.code).toBe(20)
    expect(show.out).toBe('')
    expect(show.err).toBe(`hydraloop: CONFIG_INVALID: ${lines.join('; ')}\n`)
    expect(show.err).toBe(check.err)
  })
})
