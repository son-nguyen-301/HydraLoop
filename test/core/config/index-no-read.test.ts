// Acceptance test for HL-207 item 2: a cloud run never opens the global file.
// node:fs and node:fs/promises are wrapped: each read call is recorded and then
// goes to the real function. A cloud run must record no path in the home
// folders. The same call on a local run must record <home>/config.yaml, which
// proves the wrapper sees the loader's reads.
//
// No test reads process.env, the real home folder or ~/.hydraloop. Every
// loadConfig call passes `env`, `userHome` in a fresh temp folder and a `log`
// callback that collects lines.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadConfig } from '../../../src/core/config/index.js'
import type { Env, LoadConfigOptions, LoadedConfig } from '../../../src/core/index.js'

interface Read {
  fn: string
  path: string
}

const reads = vi.hoisted((): Read[] => [])

// The calls that can open, read or look at a file. Hoisted, since the mocks run before the imports.
const { PROMISE_READS, SYNC_READS } = vi.hoisted(() => ({
  PROMISE_READS: ['readFile', 'open', 'stat', 'lstat', 'access', 'readdir', 'opendir'],
  SYNC_READS: [
    'readFileSync',
    'openSync',
    'statSync',
    'lstatSync',
    'accessSync',
    'existsSync',
    'readdirSync',
    'opendirSync',
    'createReadStream',
    'readFile',
    'open',
    'stat',
    'lstat',
    'access',
    'exists',
    'readdir',
  ],
}))

/** A copy of the module with each named call wrapped. Every other export is the real one. */
const wrap = vi.hoisted(
  () =>
    (
      real: Record<string, unknown>,
      names: readonly string[],
      prefix: string,
    ): Record<string, unknown> => {
      const out: Record<string, unknown> = { ...real }
      for (const name of names) {
        const fn = real[name]
        if (typeof fn !== 'function') continue
        out[name] = (...args: unknown[]): unknown => {
          const at = args[0]
          const path =
            at instanceof URL ? at.href : at instanceof Buffer ? at.toString() : String(at)
          reads.push({ fn: `${prefix}${name}`, path })
          return (fn as (...a: unknown[]) => unknown)(...args)
        }
      }
      return out
    },
)

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<Record<string, unknown>>()
  const wrapped = wrap(real, PROMISE_READS, 'fs/promises.')
  return { ...wrapped, default: wrapped }
})

vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<Record<string, unknown>>()
  const wrapped = wrap(real, SYNC_READS, 'fs.')
  return { ...wrapped, default: wrapped }
})

const BASE = 'repo: son/app\nowner: son\nid: AP\n'
const GLOBAL = 'person:\n  name: Son\ndefaults:\n  daily_limit: 7\n'
const SIGNALS = ['CLAUDE_CODE_REMOTE', 'GITHUB_ACTIONS'] as const

const folders: string[] = []

afterEach(async () => {
  reads.length = 0
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

interface Place {
  repo: string
  user: string
  home: string
  other: string
}

/** A fresh place with base as hydraloop.yaml, and a valid global file in the default home and in other. */
async function freshPlace(): Promise<Place> {
  const root = await mkdtemp(join(tmpdir(), 'hl-207-'))
  folders.push(root)
  const place: Place = {
    repo: join(root, 'repo'),
    user: join(root, 'user'),
    home: join(root, 'user', '.hydraloop'),
    other: join(root, 'other'),
  }
  await mkdir(place.repo)
  await mkdir(place.home, { recursive: true })
  await mkdir(place.other)
  await writeFile(join(place.repo, 'hydraloop.yaml'), BASE, 'utf8')
  await writeFile(join(place.home, 'config.yaml'), GLOBAL, 'utf8')
  await writeFile(join(place.other, 'config.yaml'), GLOBAL, 'utf8')
  return place
}

/** Runs loadConfig and returns the result with the reads made during the call. */
async function readsOf(
  place: Place,
  env: Env,
  extra: Omit<LoadConfigOptions, 'env' | 'log'> = {},
): Promise<{ result: LoadedConfig; paths: string[]; got: string[] }> {
  const got: string[] = []
  reads.length = 0
  const result = await loadConfig(place.repo, {
    env,
    userHome: place.user,
    ...extra,
    log: (line) => void got.push(line),
  })
  const paths = reads.map((read) =>
    read.path.startsWith('file:') ? fileURLToPath(read.path) : resolve(read.path),
  )
  reads.length = 0
  return { result, paths, got }
}

/** True when path is folder or inside it. */
const inside = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(folder + sep)

describe('item 2: a cloud run never opens the global file', () => {
  describe.each(SIGNALS)('%s=true', (name) => {
    it('reads hydraloop.yaml and nothing in the default home', async () => {
      const place = await freshPlace()
      const { result, paths } = await readsOf(place, { [name]: 'true' })
      expect(result.global).toBeNull()
      expect(paths).toContain(join(place.repo, 'hydraloop.yaml'))
      expect(paths.filter((path) => inside(path, place.user))).toEqual([])
    })

    it('reads nothing at HYDRALOOP_HOME or the home option', async () => {
      const place = await freshPlace()
      const byEnv = await readsOf(place, { [name]: 'true', HYDRALOOP_HOME: place.other })
      const byOption = await readsOf(place, { [name]: 'true' }, { home: place.other })
      for (const { result, paths } of [byEnv, byOption]) {
        expect(result.global).toBeNull()
        expect(paths).toContain(join(place.repo, 'hydraloop.yaml'))
        expect(
          paths.filter((path) => inside(path, place.other) || inside(path, place.user)),
        ).toEqual([])
      }
    })
  })

  it("a local run reads <home>/config.yaml, so the wrapper sees the loader's reads", async () => {
    const place = await freshPlace()
    const { result, paths, got } = await readsOf(place, {})
    expect(result.config.person).toBe('Son')
    expect(paths).toContain(join(place.repo, 'hydraloop.yaml'))
    expect(paths).toContain(join(place.home, 'config.yaml'))
    expect(got).toEqual([])
  })

  it('a local run reads HYDRALOOP_HOME and the home option', async () => {
    const place = await freshPlace()
    expect((await readsOf(place, { HYDRALOOP_HOME: place.other })).paths).toContain(
      join(place.other, 'config.yaml'),
    )
    expect((await readsOf(place, {}, { home: place.other })).paths).toContain(
      join(place.other, 'config.yaml'),
    )
  })

  it('a forced local run reads <home>/config.yaml', async () => {
    const place = await freshPlace()
    const { paths } = await readsOf(place, { CLAUDE_CODE_REMOTE: 'true', HYDRALOOP_LOCAL: 'true' })
    expect(paths).toContain(join(place.home, 'config.yaml'))
  })
})
