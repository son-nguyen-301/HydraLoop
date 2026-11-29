// Acceptance tests for HL-203 items 3, 4 and 5: hydraloop config check, run
// through runCli and defaultRegistry(deps) with a fake CliIo.
// The cases come from .hydraloop/specs/HL-203/spec.md.
//
// No test reads process.env, the real home folder or ~/.hydraloop. Every run
// passes its own env, and the folder through deps.cwd (vitest workers cannot
// chdir). Each test makes a fresh temp folder and removes it after.
import { copyFile, mkdir, mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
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

// The repo file's warnings for homereelWithUnknownKeys, in file order.
const REPO_WARNINGS = [
  unknown('hydraloop.yaml', 'notify.sound'),
  unknown('hydraloop.yaml', 'colour'),
]

// A good global file with two unknown keys.
const GLOBAL_WITH_UNKNOWN_KEYS = 'version: 1\nshoe: 3\nperson:\n  name: Son\n  hat: red\n'

// A global file that breaks the global schema: daily_limit must be 1 or more.
const BAD_GLOBAL = 'defaults:\n  daily_limit: -1\n'

const folders: string[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

interface Place {
  /** The repo folder. */
  repo: string
  /** An empty HydraLoop home, for HYDRALOOP_HOME. */
  home: string
  /** The stand-in for the user's home folder. */
  user: string
}

async function freshPlace(): Promise<Place> {
  const root = await mkdtemp(join(tmpdir(), 'hl-203-check-'))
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

/** A local run whose HydraLoop home is the place's home folder. */
const localEnv = (place: Place): Env => ({ HYDRALOOP_LOCAL: 'true', HYDRALOOP_HOME: place.home })

/** A cloud run. HYDRALOOP_HOME is set too, so a read of the global file would find one. */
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

/** What loadConfig gives for the same folder and env. */
function expected(place: Place, env: Env): Promise<LoadedConfig> {
  return loadConfig(place.repo, { env, userHome: place.user, log: () => {} })
}

/** The ConfigError lines loadConfig throws for the same folder and env. */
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

/** A value as it comes back from one JSON line. */
const viaJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value))

interface CheckJson {
  ok: unknown
  text: unknown
  data: {
    config: unknown
    sources: unknown
    warnings: unknown
    notes: unknown
    run: unknown
    files: { repo: unknown; global: unknown }
  }
}

function oneJsonLine(out: string): CheckJson {
  expect(out.endsWith('\n')).toBe(true)
  const body = out.slice(0, -1)
  expect(body).not.toContain('\n')
  return JSON.parse(body) as CheckJson
}

describe('item 3: config check on a good config', () => {
  it('prints exactly ok for the Homereel file on a local run with no global file', async () => {
    const place = await freshPlace()
    await withRepoFile(place, HOMEREEL)

    const ran = await run(['config', 'check'], place, localEnv(place))

    expect(ran).toEqual({ code: 0, out: 'ok\n', err: '' })
  })

  it('prints one warning line per warning, in order, for a file with unknown keys', async () => {
    const place = await freshPlace()
    await withRepoFile(place, await homereelWithUnknownKeys())

    const ran = await run(['config', 'check'], place, localEnv(place))

    expect(ran.code).toBe(0)
    expect(ran.err).toBe('')
    expect(ran.out).toBe(`ok\n${REPO_WARNINGS.map((line) => `warning: ${line}\n`).join('')}`)
  })

  it('prints the note line on a cloud run, and writes nothing to process.stderr', async () => {
    const place = await freshPlace()
    await withRepoFile(place, HOMEREEL)
    // A global file with unknown keys: a cloud run must not show its warnings.
    await withGlobalFile(place, GLOBAL_WITH_UNKNOWN_KEYS)
    const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

    const ran = await run(['config', 'check'], place, cloudEnv(place))

    expect(write).not.toHaveBeenCalled()
    expect(ran).toEqual({ code: 0, out: `ok\nnote: ${CLOUD_LINE}\n`, err: '' })
  })

  it('puts the note before the warnings on a cloud run', async () => {
    const place = await freshPlace()
    await withRepoFile(place, await homereelWithUnknownKeys())
    const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

    const ran = await run(['config', 'check'], place, cloudEnv(place))

    expect(write).not.toHaveBeenCalled()
    expect(ran.code).toBe(0)
    expect(ran.err).toBe('')
    expect(ran.out).toBe(
      `ok\nnote: ${CLOUD_LINE}\n${REPO_WARNINGS.map((line) => `warning: ${line}\n`).join('')}`,
    )
  })

  it('puts the global warnings after the repo ones on a local run with a global file', async () => {
    const place = await freshPlace()
    await withRepoFile(place, await homereelWithUnknownKeys())
    const globalFile = await withGlobalFile(place, GLOBAL_WITH_UNKNOWN_KEYS)
    const env = localEnv(place)
    const want = await expected(place, env)

    const ran = await run(['config', 'check'], place, env)

    // The loader's own order, checked here so the test does not lean on it alone.
    expect(want.warnings).toEqual([
      ...REPO_WARNINGS,
      unknown(globalFile, 'shoe'),
      unknown(globalFile, 'person.hat'),
    ])
    expect(ran.code).toBe(0)
    expect(ran.err).toBe('')
    expect(ran.out).toBe(`ok\n${want.warnings.map((line) => `warning: ${line}\n`).join('')}`)
  })

  it('reads the global file from deps.userHome when HYDRALOOP_HOME is not set', async () => {
    const place = await freshPlace()
    await withRepoFile(place, HOMEREEL)
    await mkdir(join(place.user, '.hydraloop'))
    await writeFile(join(place.user, '.hydraloop', 'config.yaml'), 'shoe: 3\n')
    const env: Env = { HYDRALOOP_LOCAL: 'true' }

    const ran = await run(['config', 'check'], place, env)

    expect(ran.code).toBe(0)
    expect(ran.err).toBe('')
    expect(ran.out).toBe(`ok\nwarning: ${unknown('~/.hydraloop/config.yaml', 'shoe')}\n`)
  })

  it('reads the global file from deps.home when it is given', async () => {
    const place = await freshPlace()
    await withRepoFile(place, HOMEREEL)
    const globalFile = await withGlobalFile(place, 'shoe: 3\n')
    const env: Env = { HYDRALOOP_LOCAL: 'true' }
    const io = fakeIo()
    const registry = defaultRegistry({
      cwd: () => place.repo,
      env,
      home: place.home,
      userHome: place.user,
    })

    const code = await runCli(['config', 'check'], { registry, version: '9.9.9', io })

    expect(code).toBe(0)
    expect(io.err).toBe('')
    expect(io.out).toBe(`ok\nwarning: ${unknown(globalFile, 'shoe')}\n`)
  })
})

describe('item 4: config check on a bad config', () => {
  it('broken.yaml exits 20 with the error lines joined on one stderr line', async () => {
    const place = await freshPlace()
    await withRepoFile(place, BROKEN)
    const env = localEnv(place)
    const lines = await expectedLines(place, env)
    expect(lines.length).toBeGreaterThan(1)

    const ran = await run(['config', 'check'], place, env)

    expect(ran.code).toBe(20)
    expect(ran.out).toBe('')
    expect(ran.err).toBe(`hydraloop: CONFIG_INVALID: ${lines.join('; ')}\n`)
  })

  it('broken.yaml gives the same line on a cloud run', async () => {
    const place = await freshPlace()
    await withRepoFile(place, BROKEN)
    const env = cloudEnv(place)
    const lines = await expectedLines(place, env)
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

    const ran = await run(['config', 'check'], place, env)

    expect(ran.code).toBe(20)
    expect(ran.out).toBe('')
    expect(ran.err).toBe(`hydraloop: CONFIG_INVALID: ${lines.join('; ')}\n`)
  })

  for (const argv of [
    ['config', 'check', '--json'],
    ['--json', 'config', 'check'],
  ]) {
    it(`${argv.join(' ')} on broken.yaml prints the D-009 JSON line on stderr`, async () => {
      const place = await freshPlace()
      await withRepoFile(place, BROKEN)
      const env = localEnv(place)
      const lines = await expectedLines(place, env)

      const ran = await run(argv, place, env)

      expect(ran.code).toBe(20)
      expect(ran.out).toBe('')
      expect(ran.err.endsWith('\n')).toBe(true)
      expect(ran.err.slice(0, -1)).not.toContain('\n')
      expect(JSON.parse(ran.err) as unknown).toEqual({
        ok: false,
        text: lines.join('; '),
        data: { code: 'CONFIG_INVALID', exitCode: 20 },
      })
    })
  }

  it('a folder with no hydraloop.yaml exits 20 with the not found line', async () => {
    const place = await freshPlace()

    const ran = await run(['config', 'check'], place, localEnv(place))

    expect(ran.code).toBe(20)
    expect(ran.out).toBe('')
    expect(ran.err).toBe(
      `hydraloop: CONFIG_INVALID: hydraloop.yaml: not found in ${resolve(place.repo)}\n`,
    )
  })

  it('a bad global file on a local run exits 20 with its error line', async () => {
    const place = await freshPlace()
    await withRepoFile(place, HOMEREEL)
    await withGlobalFile(place, BAD_GLOBAL)
    const env = localEnv(place)
    const lines = await expectedLines(place, env)

    const ran = await run(['config', 'check'], place, env)

    expect(ran.code).toBe(20)
    expect(ran.out).toBe('')
    expect(ran.err).toBe(`hydraloop: CONFIG_INVALID: ${lines.join('; ')}\n`)
    expect(ran.err).toContain(join(place.home, 'config.yaml'))
  })

  it('a bad global file on a cloud run is not read, so the check is ok', async () => {
    const place = await freshPlace()
    await withRepoFile(place, HOMEREEL)
    await withGlobalFile(place, BAD_GLOBAL)
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

    const ran = await run(['config', 'check'], place, cloudEnv(place))

    expect(ran).toEqual({ code: 0, out: `ok\nnote: ${CLOUD_LINE}\n`, err: '' })
  })
})

describe('item 5: config check --json', () => {
  interface Case {
    name: string
    repo: () => Promise<URL | string>
    global: string | null
    cloud: boolean
  }

  const cases: Case[] = [
    {
      name: 'the Homereel file, local, no global file',
      repo: () => Promise.resolve(HOMEREEL),
      global: null,
      cloud: false,
    },
    {
      name: 'unknown keys, local, a global file with unknown keys',
      repo: homereelWithUnknownKeys,
      global: GLOBAL_WITH_UNKNOWN_KEYS,
      cloud: false,
    },
    {
      name: 'the Homereel file, local, the good global fixture',
      repo: () => Promise.resolve(HOMEREEL),
      global: 'fixture',
      cloud: false,
    },
    {
      name: 'unknown keys, cloud, a global file that is not read',
      repo: homereelWithUnknownKeys,
      global: GLOBAL_WITH_UNKNOWN_KEYS,
      cloud: true,
    },
  ]

  for (const c of cases) {
    it(`prints one JSON line with the loadConfig data: ${c.name}`, async () => {
      const place = await freshPlace()
      await withRepoFile(place, await c.repo())
      let globalFile: string | null = null
      if (c.global === 'fixture') {
        globalFile = join(place.home, 'config.yaml')
        await copyFile(new URL('global.yaml', FIXTURES), globalFile)
      } else if (c.global !== null) {
        globalFile = await withGlobalFile(place, c.global)
      }
      const env = c.cloud ? cloudEnv(place) : localEnv(place)
      const want = await expected(place, env)
      const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

      const plain = await run(['config', 'check'], place, env)
      const ran = await run(['config', 'check', '--json'], place, env)

      expect(write).not.toHaveBeenCalled()
      expect(plain.code).toBe(0)
      expect(ran.code).toBe(0)
      expect(ran.err).toBe('')
      const body = oneJsonLine(ran.out)
      expect(body.ok).toBe(true)
      expect(body.text).toBe(plain.out.slice(0, -1))
      expect(body.data.config).toEqual(viaJson(want.config))
      expect(body.data.sources).toEqual(viaJson(want.sources))
      expect(body.data.warnings).toEqual(want.warnings)
      expect(body.data.notes).toEqual(want.lines)
      expect(body.data.run).toEqual(viaJson(want.run))
      expect(body.data.files).toEqual({
        repo: join(resolve(place.repo), 'hydraloop.yaml'),
        global: c.cloud ? null : globalFile,
      })
    })
  }

  it('gives run cloud true with its reason, and the cloud line as a note', async () => {
    const place = await freshPlace()
    await withRepoFile(place, HOMEREEL)
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

    const ran = await run(['--json', 'config', 'check'], place, cloudEnv(place))

    expect(ran.code).toBe(0)
    const body = oneJsonLine(ran.out)
    expect(body.data.run).toEqual({ cloud: true, reason: 'CLAUDE_CODE_REMOTE' })
    expect(body.data.notes).toEqual([CLOUD_LINE])
    expect(body.data.files.global).toBeNull()
    expect(body.text).toBe(`ok\nnote: ${CLOUD_LINE}`)
  })

  it('gives run cloud false with reason HYDRALOOP_LOCAL, and no notes, on a local run', async () => {
    const place = await freshPlace()
    await withRepoFile(place, HOMEREEL)

    const ran = await run(['config', 'check', '--json'], place, localEnv(place))

    expect(ran.code).toBe(0)
    const body = oneJsonLine(ran.out)
    expect(body.data.run).toEqual({ cloud: false, reason: 'HYDRALOOP_LOCAL' })
    expect(body.data.notes).toEqual([])
    expect(body.data.warnings).toEqual([])
    expect(body.text).toBe('ok')
  })

  it('shows a global value in config and marks its source global', async () => {
    const place = await freshPlace()
    // A repo file without limits, so daily comes from the global file.
    await withRepoFile(place, 'repo: son/app\nowner: son\nid: AP\n')
    await withGlobalFile(place, 'defaults:\n  daily_limit: 7\n')
    const env = localEnv(place)
    const want = await expected(place, env)

    const ran = await run(['config', 'check', '--json'], place, env)

    expect(ran.code).toBe(0)
    const body = oneJsonLine(ran.out)
    expect(body.data.config).toEqual(viaJson(want.config))
    expect(body.data.sources).toEqual(viaJson(want.sources))
    expect((body.data.config as { limits?: { daily?: unknown } }).limits?.daily).toBe(7)
    expect(Object.values(body.data.sources as Record<string, unknown>)).toContain('global')
  })
})
