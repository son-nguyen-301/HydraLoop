// Acceptance tests for HL-208 items 1 to 7 and 12: read ~/.hydraloop/repos.yaml,
// and the issue's proof. Items 8 to 11 (add, remove, how a write lands) are in
// repos-write.test.ts. The cases and lines come from
// .hydraloop/specs/HL-208/spec.md and design.md.
//
// No test reads the real home folder. Every call passes `home` or HYDRALOOP_HOME,
// and `userHome`, inside a fresh temp folder that is removed after the test. No
// call leans on process.env or os.homedir().
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseDocument } from 'yaml'
import * as core from '../../../src/core/index.js'
import { ConfigError, HydraError } from '../../../src/core/index.js'
import type {
  NewRepoEntry as CoreNewRepoEntry,
  RepoEntry as CoreRepoEntry,
  RepoList as CoreRepoList,
  ReposOptions as CoreReposOptions,
} from '../../../src/core/index.js'
import {
  REPOS_FILE,
  addRepo,
  listRepos,
  removeRepo,
  reposFilePath,
} from '../../../src/core/config/repos.js'
import type {
  NewRepoEntry,
  RepoEntry,
  RepoList,
  ReposOptions,
} from '../../../src/core/config/repos.js'

// The label when the home folder is <userHome>/.hydraloop.
const LABEL = '~/.hydraloop/repos.yaml'

const NOW = new Date('2026-12-11T10:00:00Z')
const now = (): Date => NOW

const folders: string[] = []

afterEach(async () => {
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

interface Place {
  /** The temp folder that holds everything. */
  root: string
  /** The stand-in for the user's home folder: <root>/user. */
  user: string
  /** The default HydraLoop home: <root>/user/.hydraloop. Not made yet. */
  home: string
  /** <home>/repos.yaml. */
  file: string
}

async function freshPlace(): Promise<Place> {
  const root = await mkdtemp(join(tmpdir(), 'hl-208-'))
  folders.push(root)
  const user = join(root, 'user')
  await mkdir(user)
  const home = join(user, '.hydraloop')
  return { root, user, home, file: join(home, 'repos.yaml') }
}

/** The options for the place's default home, with an empty env and a fixed now. */
function opts(place: Place, extra: ReposOptions = {}): ReposOptions {
  return { home: place.home, env: {}, userHome: place.user, now, ...extra }
}

/** Writes `text` as <home>/repos.yaml, making the home folder first. */
async function writeRepos(home: string, text: string): Promise<void> {
  await mkdir(home, { recursive: true })
  await writeFile(join(home, 'repos.yaml'), text, 'utf8')
}

/** A fresh place whose default home holds `text` as repos.yaml. */
async function placeWith(text: string): Promise<Place> {
  const place = await freshPlace()
  await writeRepos(place.home, text)
  return place
}

async function exists(file: string): Promise<boolean> {
  return stat(file).then(
    () => true,
    () => false,
  )
}

/** One entry in block form. */
function entry(repo: string, path = `/home/son/code/${repo}`, extra = ''): string {
  return `- repo: ${repo}\n  path: ${path}\n  trigger: local\n  added: 2026-12-01\n${extra}`
}

function listed(repo: string, path = `/home/son/code/${repo}`): RepoEntry {
  return { repo, path, trigger: 'local', added: '2026-12-01' }
}

/** One entry with one value given as a JSON string (a valid YAML double-quoted scalar). */
function entryWith(key: 'repo' | 'path' | 'trigger' | 'added', value: string): string {
  const values: Record<string, string> = {
    repo: 'son/app',
    path: '/home/son/code/app',
    trigger: 'local',
    added: '2026-12-01',
    [key]: JSON.stringify(value),
  }
  return `- repo: ${values.repo}\n  path: ${values.path}\n  trigger: ${values.trigger}\n  added: ${values.added}\n`
}

/** The ConfigError a call throws. Checks the parts every bad file shares. */
async function rejection(promise: Promise<unknown>): Promise<ConfigError> {
  const err = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  expect(err).toBeInstanceOf(ConfigError)
  const error = err as ConfigError
  expect(error).toBeInstanceOf(HydraError)
  expect(error.code).toBe('CONFIG_INVALID')
  expect(error.exitCode).toBe(20)
  expect(error.lines.length).toBeGreaterThan(0)
  expect(error.message).toBe(error.lines.join('; '))
  for (const line of error.lines) expect(line).not.toMatch(/[\r\n]/)
  return error
}

/** The lines listRepos throws for a file that holds `text`. */
async function linesOf(text: string): Promise<readonly string[]> {
  const place = await placeWith(text)
  return (await rejection(listRepos(opts(place)))).lines
}

/** A YAML syntax line: the place, then one plain line of yaml's words, with no code frame. */
function expectSyntaxLine(line: string, label: string, row: number, column: number): void {
  const head = `${label}: line ${row}, column ${column}: `
  expect(line.startsWith(head)).toBe(true)
  const words = line.slice(head.length)
  expect(words.trim().length).toBeGreaterThan(0)
  expect(words).not.toMatch(/[\r\n^]/)
  expect(words).not.toMatch(/ at line \d+, column \d+/)
}

const unknown = (label: string, path: string): string =>
  `${label}: unknown key ${path}; it is kept but not used`

const TRIGGER_LINE = 'must be one of: claude-routine, github-actions, local'
const PATH_LINE = 'must be an absolute path'
const DATE_LINE = 'must be a date such as 2026-12-11'

describe("item 1: the issue's proof", () => {
  it('add two repos, remove one, and both comments stay', async () => {
    const text =
      '# Repos set up with hydraloop init.\n' +
      entry('son-nguyen-301/HydraLoop') +
      '# The test bed; keep it last.\n' +
      entry('son-nguyen-301/sandbox')
    const p = await placeWith(text)
    const o = opts(p)
    await addRepo({ repo: 'son/one', path: '/home/son/code/one', trigger: 'local' }, o)
    await addRepo({ repo: 'son/two', path: '/home/son/code/two', trigger: 'github-actions' }, o)
    expect(await removeRepo('son-nguyen-301/HydraLoop', o)).toBe(true)

    const written = await readFile(p.file, 'utf8')
    const header = written.indexOf('# Repos set up with hydraloop init.')
    const bed = written.indexOf('# The test bed; keep it last.')
    expect(header).toBeGreaterThanOrEqual(0)
    expect(bed).toBeGreaterThan(header)
    expect(written.indexOf('repo: son-nguyen-301/sandbox')).toBeGreaterThan(bed)
    expect(written).not.toContain('son-nguyen-301/HydraLoop')

    const result = await listRepos(o)
    expect(result.repos).toEqual([
      listed('son-nguyen-301/sandbox'),
      { repo: 'son/one', path: '/home/son/code/one', trigger: 'local', added: '2026-12-11' },
      {
        repo: 'son/two',
        path: '/home/son/code/two',
        trigger: 'github-actions',
        added: '2026-12-11',
      },
    ])
    expect(result.warnings).toEqual([])
  })

  it('add two repos, remove a new one, and the header and the entry comment stay in place', async () => {
    const text =
      '# Repos set up with hydraloop init.\n\n' +
      entry('son/first') +
      '# The main repo.\n' +
      entry('son/main')
    const p = await placeWith(text)
    const o = opts(p)
    await addRepo({ repo: 'son/one', path: '/home/son/code/one', trigger: 'local' }, o)
    await addRepo({ repo: 'son/two', path: '/home/son/code/two', trigger: 'local' }, o)
    expect(await removeRepo('son/one', o)).toBe(true)

    const written = await readFile(p.file, 'utf8')
    const header = written.indexOf('# Repos set up with hydraloop init.')
    const main = written.indexOf('# The main repo.')
    expect(header).toBe(0)
    expect(written.indexOf('repo: son/first')).toBeGreaterThan(header)
    expect(main).toBeGreaterThan(written.indexOf('repo: son/first'))
    expect(written.indexOf('repo: son/main')).toBeGreaterThan(main)
    expect(written).not.toContain('son/one')

    const result = await listRepos(o)
    expect(result.repos.map((r) => r.repo)).toEqual(['son/first', 'son/main', 'son/two'])
  })
})

describe('item 2: read', () => {
  it('gives each entry with exactly the four keys, in file order, and the path', async () => {
    const text =
      '# Repos.\n' +
      '- repo: son-nguyen-301/HydraLoop\n  path: /home/son/code/HydraLoop\n  trigger: claude-routine\n  added: 2026-12-11\n' +
      '- added: 2026-11-30\n  trigger: github-actions\n  path: "/srv/work/b"\n  repo: \'acme/b\'\n' +
      '- {repo: acme/c, path: /c, trigger: local, added: 2024-02-29}\n'
    const p = await placeWith(text)
    const result = await listRepos(opts(p))
    expect(result).toStrictEqual({
      repos: [
        {
          repo: 'son-nguyen-301/HydraLoop',
          path: '/home/son/code/HydraLoop',
          trigger: 'claude-routine',
          added: '2026-12-11',
        },
        { repo: 'acme/b', path: '/srv/work/b', trigger: 'github-actions', added: '2026-11-30' },
        { repo: 'acme/c', path: '/c', trigger: 'local', added: '2024-02-29' },
      ],
      warnings: [],
      path: join(p.home, 'repos.yaml'),
    })
    for (const repo of result.repos) {
      expect(Object.keys(repo)).toEqual(['repo', 'path', 'trigger', 'added'])
    }
    expect(isAbsolute(result.path)).toBe(true)
  })

  it('a flow list reads the same as a block list', async () => {
    const p = await placeWith(
      '[{repo: a/b, path: /x, trigger: local, added: 2026-12-01}, {repo: c/d, path: /y, trigger: local, added: 2026-12-02}]\n',
    )
    const result = await listRepos(opts(p))
    expect(result.repos).toEqual([
      { repo: 'a/b', path: '/x', trigger: 'local', added: '2026-12-01' },
      { repo: 'c/d', path: '/y', trigger: 'local', added: '2026-12-02' },
    ])
  })

  it('reading does not change the file', async () => {
    const text = '# Repos.\n' + entry('a/b') + '\n# End.\n'
    const p = await placeWith(text)
    const before = await readFile(p.file)
    await listRepos(opts(p))
    expect(await readFile(p.file)).toEqual(before)
  })

  it('no file in the home folder: no repos, no warnings, and no file made', async () => {
    const p = await freshPlace()
    await mkdir(p.home)
    expect(await listRepos(opts(p))).toStrictEqual({ repos: [], warnings: [], path: p.file })
    expect(await exists(p.file)).toBe(false)
  })

  it('no home folder: no repos, no warnings, and no folder made', async () => {
    const p = await freshPlace()
    expect(await listRepos(opts(p))).toStrictEqual({ repos: [], warnings: [], path: p.file })
    expect(await exists(p.home)).toBe(false)
  })

  it('no HYDRALOOP_HOME folder and no <userHome>/.hydraloop: no repos, nothing made', async () => {
    const p = await freshPlace()
    const home = join(p.root, 'no-such-folder')
    const result = await listRepos({ env: { HYDRALOOP_HOME: home }, userHome: p.user, now })
    expect(result).toStrictEqual({ repos: [], warnings: [], path: join(home, 'repos.yaml') })
    expect(await exists(home)).toBe(false)
    expect(await listRepos({ env: {}, userHome: p.user, now })).toStrictEqual({
      repos: [],
      warnings: [],
      path: p.file,
    })
    expect(await exists(p.home)).toBe(false)
  })

  const EMPTIES: readonly [string, string][] = [
    ['an empty file', ''],
    ['a file of blank lines', '\n  \n\n'],
    ['a file of only comments', '# No repos yet.\n# - repo: a/b\n'],
    ['an empty list', '[]\n'],
    ['an empty list with comments', '# Repos.\n[] # none yet\n'],
    ['a ~ root', '~\n'],
    ['a null root', 'null\n'],
    ['a ~ root with a comment', '# Repos.\n~ # none yet\n'],
  ]

  for (const [name, text] of EMPTIES) {
    it(`${name}: no repos, no warnings, and the file is unchanged`, async () => {
      const p = await placeWith(text)
      const before = await readFile(p.file)
      expect(await listRepos(opts(p))).toStrictEqual({ repos: [], warnings: [], path: p.file })
      expect(await readFile(p.file)).toEqual(before)
    })
  }

  it('REPOS_FILE is repos.yaml', () => {
    expect(REPOS_FILE).toBe('repos.yaml')
  })
})

describe('item 3: the home folder', () => {
  it('options.home wins over HYDRALOOP_HOME', async () => {
    const p = await freshPlace()
    const fromEnv = join(p.root, 'env')
    const fromOption = join(p.root, 'option')
    await writeRepos(fromEnv, entry('env/repo'))
    await writeRepos(fromOption, entry('option/repo'))
    const o: ReposOptions = {
      home: fromOption,
      env: { HYDRALOOP_HOME: fromEnv },
      userHome: p.user,
      now,
    }
    const result = await listRepos(o)
    expect(result.repos).toEqual([listed('option/repo')])
    expect(result.path).toBe(join(fromOption, 'repos.yaml'))
    expect(reposFilePath(o)).toBe(join(fromOption, 'repos.yaml'))
  })

  it('options.home is trimmed', async () => {
    const p = await freshPlace()
    const home = join(p.root, 'option')
    await writeRepos(home, entry('option/repo'))
    const o: ReposOptions = { home: `  ${home}\t`, env: {}, userHome: p.user, now }
    const result = await listRepos(o)
    expect(result.repos).toEqual([listed('option/repo')])
    expect(result.path).toBe(join(home, 'repos.yaml'))
    expect(reposFilePath(o)).toBe(join(home, 'repos.yaml'))
  })

  it('a relative options.home gives an absolute path', async () => {
    const p = await freshPlace()
    const home = join(p.root, 'rel')
    await writeRepos(home, entry('rel/repo'))
    const o: ReposOptions = { home: relative(process.cwd(), home), env: {}, userHome: p.user }
    const result = await listRepos(o)
    expect(result.repos).toEqual([listed('rel/repo')])
    expect(result.path).toBe(join(home, 'repos.yaml'))
    expect(reposFilePath(o)).toBe(join(home, 'repos.yaml'))
  })

  it('a blank options.home falls back to HYDRALOOP_HOME', async () => {
    const p = await freshPlace()
    const fromEnv = join(p.root, 'env')
    await writeRepos(fromEnv, entry('env/repo'))
    for (const home of ['', '   ', '\t\n']) {
      const o: ReposOptions = { home, env: { HYDRALOOP_HOME: fromEnv }, userHome: p.user }
      const result = await listRepos(o)
      expect(result.repos).toEqual([listed('env/repo')])
      expect(result.path).toBe(join(fromEnv, 'repos.yaml'))
      expect(reposFilePath(o)).toBe(join(fromEnv, 'repos.yaml'))
    }
  })

  it('a blank options.home with no HYDRALOOP_HOME falls back to <userHome>/.hydraloop', async () => {
    const p = await placeWith(entry('user/repo'))
    const o: ReposOptions = { home: '  ', env: {}, userHome: p.user }
    expect((await listRepos(o)).repos).toEqual([listed('user/repo')])
    expect(reposFilePath(o)).toBe(p.file)
  })

  it('HYDRALOOP_HOME is used when set, and trimmed', async () => {
    const p = await freshPlace()
    const fromEnv = join(p.root, 'env')
    await writeRepos(fromEnv, entry('env/repo'))
    await writeRepos(p.home, entry('user/repo'))
    for (const value of [fromEnv, `  ${fromEnv}  `]) {
      const o: ReposOptions = { env: { HYDRALOOP_HOME: value }, userHome: p.user }
      const result = await listRepos(o)
      expect(result.repos).toEqual([listed('env/repo')])
      expect(result.path).toBe(join(fromEnv, 'repos.yaml'))
      expect(reposFilePath(o)).toBe(join(fromEnv, 'repos.yaml'))
    }
  })

  it('a blank or missing HYDRALOOP_HOME falls back to <userHome>/.hydraloop', async () => {
    const p = await placeWith(entry('user/repo'))
    const envs: Readonly<Record<string, string | undefined>>[] = [
      {},
      { HYDRALOOP_HOME: undefined },
      { HYDRALOOP_HOME: '' },
      { HYDRALOOP_HOME: '   ' },
      { OTHER: join(p.root, 'x') },
    ]
    for (const env of envs) {
      const o: ReposOptions = { env, userHome: p.user }
      const result = await listRepos(o)
      expect(result.repos).toEqual([listed('user/repo')])
      expect(result.path).toBe(p.file)
      expect(reposFilePath(o)).toBe(p.file)
    }
  })

  it('addRepo and removeRepo use the same home rule', async () => {
    const p = await freshPlace()
    const fromEnv = join(p.root, 'env')
    const o: ReposOptions = { env: { HYDRALOOP_HOME: fromEnv }, userHome: p.user, now }
    await addRepo({ repo: 'env/repo', path: '/x', trigger: 'local' }, o)
    expect(await exists(join(fromEnv, 'repos.yaml'))).toBe(true)
    expect(await exists(p.home)).toBe(false)
    expect(await removeRepo('env/repo', o)).toBe(true)
    expect((await listRepos(o)).repos).toEqual([])
    expect(await exists(p.home)).toBe(false)
  })

  it('reposFilePath reads nothing and makes nothing', async () => {
    const p = await freshPlace()
    // A folder named repos.yaml would make any read throw EISDIR.
    const broken = join(p.root, 'broken')
    await mkdir(join(broken, 'repos.yaml'), { recursive: true })
    expect(reposFilePath({ home: broken, env: {}, userHome: p.user })).toBe(
      join(broken, 'repos.yaml'),
    )
    expect(reposFilePath({ env: {}, userHome: p.user })).toBe(p.file)
    expect(await exists(p.home)).toBe(false)
  })
})

describe('item 4: a bad file', () => {
  it('a YAML syntax error names its line and column', async () => {
    const lines = await linesOf('- repo: a/b\n  repo: a/c\n  path: /x\n')
    expect(lines).toHaveLength(1)
    expectSyntaxLine(lines[0], LABEL, 2, 3)
  })

  it('a bad indent names its line and column, and gives no schema lines', async () => {
    const lines = await linesOf('- repo: a/b\n   path: /x\n  trigger: local\n')
    expect(lines.length).toBeGreaterThan(0)
    expectSyntaxLine(lines[0], LABEL, 1, 9)
    for (const line of lines)
      expect(line).toMatch(/^~\/\.hydraloop\/repos\.yaml: line \d+, column \d+: /)
  })

  it('more than one document gives the plain line', async () => {
    expect(await linesOf(entry('a/b') + '---\n' + entry('c/d'))).toEqual([
      `${LABEL}: line 5, column 1: the file holds more than one document; keep one`,
    ])
  })

  it('a root that is a map is not a list', async () => {
    expect(await linesOf('repo: a/b\npath: /x\n')).toEqual([
      `${LABEL}: must be a list of repos, not a map of keys`,
    ])
  })

  it('a root that is text, a number or true is not a list', async () => {
    expect(await linesOf('hello\n')).toEqual([`${LABEL}: must be a list of repos, not text`])
    expect(await linesOf('5\n')).toEqual([`${LABEL}: must be a list of repos, not a number`])
    expect(await linesOf('true\n')).toEqual([
      `${LABEL}: must be a list of repos, not true or false`,
    ])
  })

  it('a null item', async () => {
    expect(await linesOf('-\n')).toEqual([`${LABEL}: [0] is empty; give it keys`])
    expect(await linesOf(entry('a/b') + '- ~\n')).toEqual([`${LABEL}: [1] is empty; give it keys`])
  })

  it('an item that is text', async () => {
    expect(await linesOf('- son/app\n')).toEqual([`${LABEL}: [0] must be a map of keys, not text`])
  })

  it('a missing key', async () => {
    expect(await linesOf('- repo: a/b\n  path: /x\n  trigger: local\n')).toEqual([
      `${LABEL}: [0].added is required`,
    ])
    expect(
      await linesOf(entry('a/b') + '- path: /y\n  trigger: local\n  added: 2026-12-01\n'),
    ).toEqual([`${LABEL}: [1].repo is required`])
  })

  it('a value toJS cannot build (too many aliases) gives one line', async () => {
    let text = 'a: &a [x, x, x, x, x, x, x, x, x, x]\n'
    for (const name of ['b', 'c', 'd', 'e', 'f']) {
      const prev = String.fromCharCode(name.charCodeAt(0) - 1)
      text += `${name}: &${name} [${Array(10).fill(`*${prev}`).join(', ')}]\n`
    }
    const list = `- ${text.split('\n').join('\n  ')}\n`
    // The same text through yaml alone: it parses with no error, and toJS throws.
    const doc = parseDocument(list, { logLevel: 'error' })
    expect(doc.errors).toEqual([])
    let thrown: unknown
    try {
      doc.toJS({ logLevel: 'error' })
    } catch (err) {
      thrown = err
    }
    expect(thrown).toBeInstanceOf(Error)
    const first = ((thrown as Error).message.split(/\r?\n/, 1)[0] ?? '').trim()
    expect(await linesOf(list)).toEqual([`${LABEL}: ${first}`])
  })

  it('a bad value for each key', async () => {
    expect(await linesOf(entryWith('repo', 'son'))).toEqual([
      `${LABEL}: [0].repo must be owner/name`,
    ])
    expect(await linesOf(entryWith('path', 'code/app'))).toEqual([
      `${LABEL}: [0].path ${PATH_LINE}`,
    ])
    expect(await linesOf(entryWith('trigger', 'cron'))).toEqual([
      `${LABEL}: [0].trigger ${TRIGGER_LINE}`,
    ])
    expect(await linesOf(entryWith('added', 'yesterday'))).toEqual([
      `${LABEL}: [0].added ${DATE_LINE}`,
    ])
  })

  it('a bad value in a later item names its index, one line per problem, in file order', async () => {
    const text =
      entry('a/b') +
      '- repo: c/d\n  path: rel\n  trigger: Local\n  added: 2026-12-01\n' +
      '- repo: e\n  path: /e\n  trigger: local\n'
    expect(await linesOf(text)).toEqual([
      `${LABEL}: [1].path ${PATH_LINE}`,
      `${LABEL}: [1].trigger ${TRIGGER_LINE}`,
      `${LABEL}: [2].repo must be owner/name`,
      `${LABEL}: [2].added is required`,
    ])
  })

  it('the file is shown in full when it is outside userHome', async () => {
    const p = await freshPlace()
    const home = join(p.root, 'outside')
    await writeRepos(home, entryWith('trigger', 'cron'))
    const error = await rejection(listRepos({ home, env: {}, userHome: p.user }))
    expect(error.lines).toEqual([`${join(home, 'repos.yaml')}: [0].trigger ${TRIGGER_LINE}`])
  })

  it('the file is shown with ~ for a home folder elsewhere inside userHome', async () => {
    const p = await freshPlace()
    const home = join(p.user, 'config', 'hl')
    await writeRepos(home, entryWith('trigger', 'cron'))
    const error = await rejection(listRepos({ home, env: {}, userHome: p.user }))
    expect(error.lines).toEqual([`~/config/hl/repos.yaml: [0].trigger ${TRIGGER_LINE}`])
  })

  it('the same-repo check runs only when every item passes', async () => {
    const text =
      entry('a/b') +
      entry('A/B') +
      '- repo: c/d\n  path: /c\n  trigger: cron\n  added: 2026-12-01\n'
    expect(await linesOf(text)).toEqual([`${LABEL}: [2].trigger ${TRIGGER_LINE}`])
  })
})

describe('item 5: value rules', () => {
  const MESSAGES = {
    repo: 'must be owner/name',
    path: PATH_LINE,
    added: DATE_LINE,
  } as const
  const VALID = { repo: 'son/app', path: '/home/son/code/app', added: '2026-12-01' } as const
  const KEYS = ['repo', 'path', 'added'] as const

  for (const key of KEYS) {
    it(`${key}: an empty value, only spaces, spaces at the ends and two lines each give one line`, async () => {
      for (const value of [
        '',
        '   ',
        ` ${VALID[key]}`,
        `${VALID[key]} `,
        ` ${VALID[key]} `,
        `${VALID[key]}\nx`,
        `x\n${VALID[key]}`,
      ]) {
        expect(await linesOf(entryWith(key, value))).toEqual([
          `${LABEL}: [0].${key} ${MESSAGES[key]}`,
        ])
      }
    })

    it(`${key}: a null value gives the empty line`, async () => {
      const text = entry('son/app').replace(new RegExp(`^(- | {2})${key}: .*$`, 'm'), `$1${key}:`)
      expect(await linesOf(text)).toEqual([`${LABEL}: [0].${key} is empty; give it text`])
    })
  }

  it('trigger: a null value gives the empty line', async () => {
    const text = entry('son/app').replace(/^ {2}trigger: .*$/m, '  trigger: ~')
    expect(await linesOf(text)).toEqual([`${LABEL}: [0].trigger is empty; give it text`])
  })

  it('repo: a part made only of dots is rejected', async () => {
    for (const repo of ['../app', './app', '.../app', 'son/..', 'son/.', '../..']) {
      expect(await linesOf(entryWith('repo', repo))).toEqual([
        `${LABEL}: [0].repo must be owner/name`,
      ])
    }
  })

  it('repo: other shapes that are not owner/name are rejected', async () => {
    for (const repo of ['son', 'son/app/x', 'son app/x', '/app', 'son/', 'son/app!']) {
      expect(await linesOf(entryWith('repo', repo))).toEqual([
        `${LABEL}: [0].repo must be owner/name`,
      ])
    }
  })

  it('repo: dots, dashes and underscores inside a part pass', async () => {
    for (const repo of ['son/.github', 'son.n/my_app-2', 'a-b/c.d', '_x/y.']) {
      const p = await placeWith(entryWith('repo', repo))
      expect((await listRepos(opts(p))).repos[0]?.repo).toBe(repo)
    }
  })

  it('path: relative or starting with ~ is rejected', async () => {
    for (const path of ['code/app', './app', '../app', 'app', '~', '~/code/app', '~son/app']) {
      expect(await linesOf(entryWith('path', path))).toEqual([`${LABEL}: [0].path ${PATH_LINE}`])
    }
  })

  it('path: an absolute path with spaces inside passes as written', async () => {
    const path = '/home/son/my code/app'
    const p = await placeWith(entryWith('path', path))
    expect((await listRepos(opts(p))).repos[0]?.path).toBe(path)
  })

  it('added: a date that is not real is rejected', async () => {
    for (const added of [
      '2026-02-30',
      '2026-13-01',
      '2026-02-29',
      '2026-00-10',
      '2026-12-00',
      '2026-12-32',
      '2026-04-31',
    ]) {
      expect(await linesOf(entryWith('added', added))).toEqual([`${LABEL}: [0].added ${DATE_LINE}`])
    }
  })

  it('added: a value that is not YYYY-MM-DD is rejected', async () => {
    for (const added of [
      '2026-1-5',
      '2026-12-1',
      '26-12-11',
      '2026/12/11',
      '2026-12-11T00:00:00Z',
      '20261211',
      'today',
    ]) {
      expect(await linesOf(entryWith('added', added))).toEqual([`${LABEL}: [0].added ${DATE_LINE}`])
    }
  })

  it('added: a leap day passes', async () => {
    const p = await placeWith(entryWith('added', '2024-02-29'))
    expect((await listRepos(opts(p))).repos[0]?.added).toBe('2024-02-29')
  })

  it('added: a number gives the wrong-type line', async () => {
    const text = entry('son/app').replace('added: 2026-12-01', 'added: 20261211')
    expect(await linesOf(text)).toEqual([`${LABEL}: [0].added must be text, not a number`])
  })

  it('repo: a number gives the wrong-type line', async () => {
    const text = entry('son/app').replace('repo: son/app', 'repo: 5')
    expect(await linesOf(text)).toEqual([`${LABEL}: [0].repo must be text, not a number`])
  })

  it('an unquoted date is read as text, also under a %YAML 1.1 line', async () => {
    for (const head of ['', '%YAML 1.1\n---\n']) {
      const p = await placeWith(
        `${head}- repo: son/app\n  path: /x\n  trigger: local\n  added: 2026-12-11\n`,
      )
      const result = await listRepos(opts(p))
      expect(result.repos).toStrictEqual([
        { repo: 'son/app', path: '/x', trigger: 'local', added: '2026-12-11' },
      ])
      expect(typeof result.repos[0]?.added).toBe('string')
    }
  })

  it('each trigger passes', async () => {
    for (const trigger of ['claude-routine', 'github-actions', 'local']) {
      const p = await placeWith(entryWith('trigger', trigger))
      expect((await listRepos(opts(p))).repos[0]?.trigger).toBe(trigger)
    }
  })
})

describe('item 6: unknown keys', () => {
  const TEXT =
    '- repo: a/b\n  path: /a\n  note: the main one\n  trigger: local\n  added: 2026-12-01\n' +
    '- repo: c/d\n  path: /c\n  trigger: local\n  added: 2026-12-01\n' +
    '- repo: e/f\n  path: /e\n  trigger: local\n  added: 2026-12-01\n  extra: 1\n  owner: son\n'

  it('each unknown key gives one warning, in file order, and is not in the result', async () => {
    const p = await placeWith(TEXT)
    const result = await listRepos(opts(p))
    expect(result.warnings).toEqual([
      unknown(LABEL, '[0].note'),
      unknown(LABEL, '[2].extra'),
      unknown(LABEL, '[2].owner'),
    ])
    expect(result.repos).toStrictEqual([
      { repo: 'a/b', path: '/a', trigger: 'local', added: '2026-12-01' },
      { repo: 'c/d', path: '/c', trigger: 'local', added: '2026-12-01' },
      { repo: 'e/f', path: '/e', trigger: 'local', added: '2026-12-01' },
    ])
  })

  it('an odd unknown key is in brackets', async () => {
    const p = await placeWith(
      '- repo: a/b\n  path: /a\n  trigger: local\n  added: 2026-12-01\n  "x y": 1\n',
    )
    expect((await listRepos(opts(p))).warnings).toEqual([unknown(LABEL, '[0]["x y"]')])
  })

  it('an unknown key is kept in the file after an add', async () => {
    const p = await placeWith(TEXT)
    await addRepo({ repo: 'g/h', path: '/g', trigger: 'local' }, opts(p))
    const written = await readFile(p.file, 'utf8')
    expect(written).toContain('note: the main one')
    expect(written).toContain('extra: 1')
    expect(written).toContain('owner: son')
    const result = await listRepos(opts(p))
    expect(result.warnings).toEqual([
      unknown(LABEL, '[0].note'),
      unknown(LABEL, '[2].extra'),
      unknown(LABEL, '[2].owner'),
    ])
    expect(result.repos.map((r) => r.repo)).toEqual(['a/b', 'c/d', 'e/f', 'g/h'])
  })

  it('an unknown key is kept in the file after a remove', async () => {
    const p = await placeWith(TEXT)
    expect(await removeRepo('c/d', opts(p))).toBe(true)
    const written = await readFile(p.file, 'utf8')
    expect(written).toContain('note: the main one')
    expect(written).toContain('extra: 1')
    expect(written).toContain('owner: son')
    expect((await listRepos(opts(p))).warnings).toEqual([
      unknown(LABEL, '[0].note'),
      unknown(LABEL, '[1].extra'),
      unknown(LABEL, '[1].owner'),
    ])
  })

  it('a YAML warning comes before the unknown keys', async () => {
    const p = await placeWith(
      '- repo: !foo a/b\n  path: /a\n  trigger: local\n  added: 2026-12-01\n  note: x\n',
    )
    const result = await listRepos(opts(p))
    expect(result.repos).toEqual([
      { repo: 'a/b', path: '/a', trigger: 'local', added: '2026-12-01' },
    ])
    expect(result.warnings).toHaveLength(2)
    expectSyntaxLine(result.warnings[0], LABEL, 1, 9)
    expect(result.warnings[0]).toContain('!foo')
    expect(result.warnings[1]).toBe(unknown(LABEL, '[0].note'))
  })
})

describe('item 7: the same repo twice', () => {
  it('a repo listed twice with only case different throws', async () => {
    expect(await linesOf(entry('son/app') + entry('Son/App'))).toEqual([
      `${LABEL}: [1].repo is the same repo as [0].repo`,
    ])
  })

  it('a repo listed twice as written throws', async () => {
    expect(await linesOf(entry('x/y') + entry('son/app') + entry('son/app'))).toEqual([
      `${LABEL}: [2].repo is the same repo as [1].repo`,
    ])
  })

  it('one line per later copy, each naming the first', async () => {
    expect(
      await linesOf(entry('son/app') + entry('x/y') + entry('SON/app') + entry('son/APP')),
    ).toEqual([
      `${LABEL}: [2].repo is the same repo as [0].repo`,
      `${LABEL}: [3].repo is the same repo as [0].repo`,
    ])
  })

  it('the Kelvin sign is not k: it fails the repo rule, not the same-repo check', async () => {
    expect(await linesOf(entry('kate/app') + entry('\u212Aate/app'))).toEqual([
      `${LABEL}: [1].repo must be owner/name`,
    ])
  })

  it('a dotted capital I is not i', async () => {
    expect(await linesOf(entry('ivy/app') + entry('\u0130vy/app'))).toEqual([
      `${LABEL}: [1].repo must be owner/name`,
    ])
  })

  it('names that differ in more than case are different repos', async () => {
    const p = await placeWith(entry('son/app') + entry('son/app2') + entry('son2/app'))
    expect((await listRepos(opts(p))).repos.map((r) => r.repo)).toEqual([
      'son/app',
      'son/app2',
      'son2/app',
    ])
  })
})

describe('item 12: core exports', () => {
  it('exports the repos API from the core', () => {
    expect(core.REPOS_FILE).toBe('repos.yaml')
    expect(core.reposFilePath).toBe(reposFilePath)
    expect(core.listRepos).toBe(listRepos)
    expect(core.addRepo).toBe(addRepo)
    expect(core.removeRepo).toBe(removeRepo)
  })

  it('does not export the value kinds or the YAML helpers', () => {
    for (const name of ['repoName', 'absolutePath', 'isoDate', 'yamlLine', 'shownPath']) {
      expect(core).not.toHaveProperty(name)
    }
  })

  it('exports the types', async () => {
    const p = await freshPlace()
    const options: CoreReposOptions = { home: p.home, env: {}, userHome: p.user, now }
    const fresh: CoreNewRepoEntry = { repo: 'son/app', path: '/x', trigger: 'local' }
    const written: CoreRepoEntry = await core.addRepo(fresh, options)
    const list: CoreRepoList = await core.listRepos(options)
    expect(list.repos).toEqual([written])
    // The core types and the module types are the same.
    const same: NewRepoEntry = fresh
    const back: RepoList = list
    expect(same).toBe(fresh)
    expect(back).toBe(list)
  })
})
