// Acceptance tests for HL-208 items 8 to 11: add to and remove from
// ~/.hydraloop/repos.yaml, and how a write lands on disk. Items 1 to 7 and 12
// are in repos.test.ts. The cases and lines come from
// .hydraloop/specs/HL-208/spec.md and design.md.
//
// No test reads the real home folder. Every call passes `home` and `userHome`
// inside a fresh temp folder that is removed after the test. No call leans on
// process.env or os.homedir().
//
// A write may redraw indentation and the space before an inline comment
// (design.md, "Writing"). So the comment checks look for each comment line and
// its place next to the entries, not for the whole file byte for byte. A
// refused call must write nothing, so those checks compare the bytes.
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import { ConfigError, HydraError } from '../../../src/core/index.js'
import { addRepo, listRepos, removeRepo } from '../../../src/core/config/repos.js'
import type { NewRepoEntry, RepoEntry, ReposOptions } from '../../../src/core/config/repos.js'

// The label when the home folder is <userHome>/.hydraloop.
const LABEL = '~/.hydraloop/repos.yaml'

const NOW = new Date('2026-12-11T10:00:00Z')
const TODAY = '2026-12-11'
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

/** A fresh place whose default home holds `text` as repos.yaml. */
async function placeWith(text: string): Promise<Place> {
  const place = await freshPlace()
  await mkdir(place.home, { recursive: true })
  await writeFile(place.file, text, 'utf8')
  return place
}

async function exists(file: string): Promise<boolean> {
  return stat(file).then(
    () => true,
    () => false,
  )
}

const text = (file: string): Promise<string> => readFile(file, 'utf8')

/** One entry in block form. */
function entry(repo: string, extra = ''): string {
  return `- repo: ${repo}\n  path: /home/son/code/${repo}\n  trigger: local\n  added: 2026-12-01\n${extra}`
}

function fresh(repo: string, extra: Partial<NewRepoEntry> = {}): NewRepoEntry {
  return { repo, path: `/home/son/code/${repo}`, trigger: 'local', ...extra }
}

/** The ConfigError a call throws. Checks the parts every refusal shares. */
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

/** Each needle is in the text, and each one after the one before it. */
function expectInOrder(haystack: string, needles: readonly string[]): void {
  let from = -1
  for (const needle of needles) {
    const at = haystack.indexOf(needle, from + 1)
    expect(at, `"${needle}" after index ${from} in:\n${haystack}`).toBeGreaterThan(from)
    from = at
  }
}

/** The number of times a needle is in the text. */
function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1
}

async function reposAt(place: Place): Promise<string[]> {
  return (await listRepos(opts(place))).repos.map((r) => r.repo)
}

const TRIGGER_LINE = 'must be one of: claude-routine, github-actions, local'

describe('item 8: add', () => {
  it('makes the home folder and the file, and returns the entry', async () => {
    const p = await freshPlace()
    const added = await addRepo(fresh('son/app'), opts(p))
    expect(added).toStrictEqual({
      repo: 'son/app',
      path: '/home/son/code/son/app',
      trigger: 'local',
      added: TODAY,
    })
    expect(await exists(p.file)).toBe(true)
    expect(parseYaml(await text(p.file))).toEqual([added])
    expect((await listRepos(opts(p))).repos).toEqual([added])
  })

  it('makes a nested home folder', async () => {
    const p = await freshPlace()
    const home = join(p.root, 'a', 'b', 'c')
    await addRepo(fresh('son/app'), { home, env: {}, userHome: p.user, now })
    expect(await exists(join(home, 'repos.yaml'))).toBe(true)
  })

  it('writes a block entry with the keys in the order repo, path, trigger, added', async () => {
    const p = await freshPlace()
    await addRepo(
      { added: '2026-11-30', trigger: 'claude-routine', path: '/x/app', repo: 'son/app' },
      opts(p),
    )
    const written = await text(p.file)
    expect(written).toMatch(/^- repo: son\/app$/m)
    expect(written).not.toContain('{')
    expectInOrder(written, [
      'repo: son/app',
      'path: /x/app',
      'trigger: claude-routine',
      'added: 2026-11-30',
    ])
    const data = parseYaml(written) as Record<string, unknown>[]
    expect(Object.keys(data[0] ?? {})).toEqual(['repo', 'path', 'trigger', 'added'])
  })

  it('appends after the entries already there, in order', async () => {
    const p = await placeWith(entry('a/one') + entry('a/two'))
    await addRepo(fresh('a/three'), opts(p))
    await addRepo(fresh('a/four'), opts(p))
    expect(await reposAt(p)).toEqual(['a/one', 'a/two', 'a/three', 'a/four'])
    expectInOrder(await text(p.file), [
      'repo: a/one',
      'repo: a/two',
      'repo: a/three',
      'repo: a/four',
    ])
  })

  it('added left out is the UTC date of now', async () => {
    const cases: readonly [string, string][] = [
      ['2026-12-11T10:00:00Z', '2026-12-11'],
      // Late in the evening west of UTC: already the next day in UTC.
      ['2026-12-11T23:30:00-05:00', '2026-12-12'],
      // Just after midnight east of UTC: still the day before in UTC.
      ['2026-12-11T00:30:00+02:00', '2026-12-10'],
      ['2024-02-29T12:00:00Z', '2024-02-29'],
    ]
    for (const [time, day] of cases) {
      const p = await freshPlace()
      const at = new Date(time)
      const added = await addRepo(fresh('son/app'), opts(p, { now: () => at }))
      expect(added.added).toBe(day)
      expect((await listRepos(opts(p))).repos[0]?.added).toBe(day)
    }
  })

  it('added given is kept as given, and an added of undefined is today', async () => {
    const p = await freshPlace()
    expect((await addRepo(fresh('son/a', { added: '2025-01-31' }), opts(p))).added).toBe(
      '2025-01-31',
    )
    expect((await addRepo(fresh('son/b', { added: undefined }), opts(p))).added).toBe(TODAY)
    expect((await listRepos(opts(p))).repos.map((r) => r.added)).toEqual(['2025-01-31', TODAY])
  })

  it('writes only the four keys', async () => {
    const p = await freshPlace()
    const extra = {
      repo: 'son/app',
      path: '/x',
      trigger: 'local' as const,
      note: 'not kept',
      id: 7,
    }
    const added = await addRepo(extra, opts(p))
    expect(added).toStrictEqual({ repo: 'son/app', path: '/x', trigger: 'local', added: TODAY })
    const written = await text(p.file)
    expect(written).not.toContain('note')
    expect(written).not.toContain('not kept')
    expect(written).not.toContain('id:')
    expect((await listRepos(opts(p))).warnings).toEqual([])
  })

  it('adds to an empty file', async () => {
    const p = await placeWith('')
    await addRepo(fresh('son/app'), opts(p))
    expect(await reposAt(p)).toEqual(['son/app'])
    expect(await text(p.file)).toMatch(/^- repo: son\/app$/m)
  })

  it('adds to a file of only comments and keeps them, above the entry', async () => {
    const p = await placeWith('# Repos set up with hydraloop init.\n# One per line.\n')
    await addRepo(fresh('son/app'), opts(p))
    const written = await text(p.file)
    expectInOrder(written, [
      '# Repos set up with hydraloop init.',
      '# One per line.',
      '- repo: son/app',
    ])
    expect(await reposAt(p)).toEqual(['son/app'])
  })

  it('adds to [] and writes a block list', async () => {
    const p = await placeWith('[]\n')
    await addRepo(fresh('son/app'), opts(p))
    const written = await text(p.file)
    expect(written).toMatch(/^- repo: son\/app$/m)
    expect(written).not.toContain('[')
    expect(await reposAt(p)).toEqual(['son/app'])
  })

  it('adds to [] under a comment and keeps the comment', async () => {
    const p = await placeWith('# Repos.\n[]\n')
    await addRepo(fresh('son/app'), opts(p))
    const written = await text(p.file)
    expectInOrder(written, ['# Repos.', '- repo: son/app'])
    expect(written).not.toContain('[')
    expect(await reposAt(p)).toEqual(['son/app'])
  })

  it('adds to a ~ or null root', async () => {
    for (const root of ['~\n', 'null\n']) {
      const p = await placeWith(root)
      await addRepo(fresh('son/app'), opts(p))
      expect(await reposAt(p)).toEqual(['son/app'])
      expect(await text(p.file)).toMatch(/^- repo: son\/app$/m)
    }
  })

  it('adds to a ~ root with comments and keeps them at the top', async () => {
    const p = await placeWith('# Repos.\n~ # none yet\n')
    await addRepo(fresh('son/app'), opts(p))
    const written = await text(p.file)
    expectInOrder(written, ['# Repos.', '# none yet', 'repo: son/app'])
    expect(await reposAt(p)).toEqual(['son/app'])
  })

  it('keeps a flow list with items flow', async () => {
    const p = await placeWith('[{repo: a/b, path: /x, trigger: local, added: 2026-12-01}]\n')
    await addRepo(fresh('son/app'), opts(p))
    const written = await text(p.file)
    expect(written.trimStart().startsWith('[')).toBe(true)
    expect(written).not.toMatch(/^\s*- /m)
    expectInOrder(written, ['repo: a/b', 'repo: son/app'])
    expect(await reposAt(p)).toEqual(['a/b', 'son/app'])
  })

  it('earlier entries keep their comments, key order, quoting and blank lines', async () => {
    const before =
      '# Repos set up with hydraloop init.\n' +
      '\n' +
      '# The main repo.\n' +
      "- path: '/home/son/code/main'\n" +
      '  repo: "son/main"\n' +
      '  added: 2026-11-01\n' +
      '  trigger: claude-routine # set by hand\n' +
      '\n' +
      '# The side repo.\n' +
      '- repo: son/side\n' +
      '  # Moved in December.\n' +
      '  path: /srv/side\n' +
      '  trigger: local\n' +
      '  added: 2026-12-01\n'
    const p = await placeWith(before)
    await addRepo(fresh('son/new'), opts(p))
    const written = await text(p.file)
    expectInOrder(written, [
      '# Repos set up with hydraloop init.\n\n# The main repo.\n',
      "path: '/home/son/code/main'\n",
      'repo: "son/main"\n',
      'added: 2026-11-01\n',
      'trigger: claude-routine',
      '# set by hand\n',
      '\n\n# The side repo.\n',
      'repo: son/side\n',
      '# Moved in December.\n',
      'path: /srv/side\n',
      'repo: son/new\n',
    ])
    expect(written).toMatch(/trigger: claude-routine +# set by hand\n/)
    // The comment lines and the blank lines stay as they were, at most re-indented.
    const norm = (s: string): string => s.replace(/^ +/gm, '').replace(/ +#/g, ' #')
    expect(norm(written).startsWith(norm(before))).toBe(true)
    const data = parseYaml(written) as Record<string, unknown>[]
    expect(Object.keys(data[0] ?? {})).toEqual(['path', 'repo', 'added', 'trigger'])
    expect(await reposAt(p)).toEqual(['son/main', 'son/side', 'son/new'])
  })

  it('a long path is not wrapped', async () => {
    // Spaces give yaml a place to fold a line; the write must not fold it.
    const long = '/home/son/' + 'a long folder name with spaces/'.repeat(7) + 'app'
    expect(long.length).toBeGreaterThan(200)
    const p = await placeWith(
      `# ${'A long comment that must stay on one line. '.repeat(5)}\n` +
        `- repo: son/old\n  path: ${long}-old\n  trigger: local\n  added: 2026-12-01\n`,
    )
    await addRepo(fresh('son/app', { path: long }), opts(p))
    const written = await text(p.file)
    expect(written).toMatch(new RegExp(`^ *path: ${long}\\n`, 'm'))
    expect(written).toMatch(new RegExp(`^ *path: ${long}-old\\n`, 'm'))
    expect(written).toContain(
      `# ${'A long comment that must stay on one line. '.repeat(5).trimEnd()}`,
    )
    expect((await listRepos(opts(p))).repos.map((r) => r.path)).toEqual([`${long}-old`, long])
  })
})

describe('item 9: add refused', () => {
  it('a repo already listed throws, and the file is unchanged', async () => {
    const p = await placeWith('# Repos.\n' + entry('x/y') + entry('son/app'))
    const before = await readFile(p.file)
    const error = await rejection(addRepo(fresh('son/app'), opts(p)))
    expect(error.lines).toEqual([
      `${LABEL}: son/app is already listed at [1] as son/app; remove it first`,
    ])
    expect(await readFile(p.file)).toEqual(before)
  })

  it('a repo listed with other case throws, naming both spellings', async () => {
    const p = await placeWith(entry('Son/App'))
    const before = await readFile(p.file)
    const error = await rejection(addRepo(fresh('son/APP'), opts(p)))
    expect(error.lines).toEqual([
      `${LABEL}: son/APP is already listed at [0] as Son/App; remove it first`,
    ])
    expect(await readFile(p.file)).toEqual(before)
  })

  it('a bad new entry throws one line per bad key and writes nothing', async () => {
    const cases: readonly [NewRepoEntry, string][] = [
      [fresh('son'), 'repo must be owner/name'],
      [fresh('../app'), 'repo must be owner/name'],
      [fresh('\u212Aate/app'), 'repo must be owner/name'],
      [fresh('son/app', { path: 'code/app' }), 'path must be an absolute path'],
      [fresh('son/app', { path: '~/code/app' }), 'path must be an absolute path'],
      [fresh('son/app', { path: ' /x ' }), 'path must be an absolute path'],
      [fresh('son/app', { path: '' }), 'path must be an absolute path'],
      [fresh('son/app', { added: '2026-02-30' }), 'added must be a date such as 2026-12-11'],
      [fresh('son/app', { added: '2026-1-5' }), 'added must be a date such as 2026-12-11'],
      [fresh('son/app', { added: '' }), 'added must be a date such as 2026-12-11'],
      [
        { repo: 'son/app', path: '/x', trigger: 'cron' } as unknown as NewRepoEntry,
        `trigger ${TRIGGER_LINE}`,
      ],
    ]
    for (const [bad, phrase] of cases) {
      const p = await freshPlace()
      const error = await rejection(addRepo(bad, opts(p)))
      expect(error.lines).toEqual([`${LABEL} (new entry): ${phrase}`])
      expect(await exists(p.home)).toBe(false)
    }
  })

  it('a new entry with several bad keys gives a line each, in key order', async () => {
    const p = await freshPlace()
    const bad = {
      repo: 'son',
      path: 'rel',
      trigger: 'cron',
      added: '2026-13-01',
    } as unknown as NewRepoEntry
    const error = await rejection(addRepo(bad, opts(p)))
    expect(error.lines).toEqual([
      `${LABEL} (new entry): repo must be owner/name`,
      `${LABEL} (new entry): path must be an absolute path`,
      `${LABEL} (new entry): trigger ${TRIGGER_LINE}`,
      `${LABEL} (new entry): added must be a date such as 2026-12-11`,
    ])
  })

  it('a new entry with a missing key says it is required', async () => {
    const p = await freshPlace()
    const bad = { path: '/x', trigger: 'local' } as unknown as NewRepoEntry
    const error = await rejection(addRepo(bad, opts(p)))
    expect(error.lines).toEqual([`${LABEL} (new entry): repo is required`])
    expect(await exists(p.home)).toBe(false)
  })

  it('a bad new entry leaves a file already there unchanged', async () => {
    const p = await placeWith('# Repos.\n' + entry('x/y'))
    const before = await readFile(p.file)
    const error = await rejection(addRepo(fresh('son/app', { path: 'rel' }), opts(p)))
    expect(error.lines).toEqual([`${LABEL} (new entry): path must be an absolute path`])
    expect(await readFile(p.file)).toEqual(before)
  })

  it('a bad file throws its own lines and is unchanged', async () => {
    const files: readonly [string, string[]][] = [
      [
        '- repo: x/y\n  path: /y\n  trigger: cron\n  added: 2026-12-01\n',
        [`${LABEL}: [0].trigger ${TRIGGER_LINE}`],
      ],
      [entry('x/y') + entry('X/Y'), [`${LABEL}: [1].repo is the same repo as [0].repo`]],
      ['repo: x/y\n', [`${LABEL}: must be a list of repos, not a map of keys`]],
    ]
    for (const [bad, lines] of files) {
      const p = await placeWith(bad)
      const before = await readFile(p.file)
      const error = await rejection(addRepo(fresh('son/app'), opts(p)))
      expect(error.lines).toEqual(lines)
      expect(await readFile(p.file)).toEqual(before)
    }
  })

  it('a YAML syntax error throws and the file is unchanged', async () => {
    const p = await placeWith('- repo: a/b\n  repo: a/c\n')
    const before = await readFile(p.file)
    const error = await rejection(addRepo(fresh('son/app'), opts(p)))
    expect(error.lines).toHaveLength(1)
    expect(error.lines[0]?.startsWith(`${LABEL}: line 2, column 3: `)).toBe(true)
    expect(await readFile(p.file)).toEqual(before)
  })
})

describe('item 10: remove', () => {
  it('removes the entry and returns true', async () => {
    const p = await placeWith(entry('a/one') + entry('a/two') + entry('a/three'))
    expect(await removeRepo('a/two', opts(p))).toBe(true)
    expect(await reposAt(p)).toEqual(['a/one', 'a/three'])
    expect(await text(p.file)).not.toContain('a/two')
  })

  it('matches any case of A-Z', async () => {
    const p = await placeWith(entry('Son/App') + entry('x/y'))
    expect(await removeRepo('sON/aPP', opts(p))).toBe(true)
    expect(await reposAt(p)).toEqual(['x/y'])
  })

  it('keeps the comment block above the entry and the comment lines after it, on the next entry', async () => {
    const p = await placeWith(
      '# Header.\n\n' +
        entry('a/one') +
        '# About two.\n# Second line about two.\n' +
        entry('a/two', '  # two: an end note\n') +
        '# About three.\n' +
        entry('a/three'),
    )
    expect(await removeRepo('a/two', opts(p))).toBe(true)
    const written = await text(p.file)
    expectInOrder(written, [
      '# Header.',
      'repo: a/one',
      '# About two.',
      '# Second line about two.',
      '# two: an end note',
      '# About three.',
      'repo: a/three',
    ])
    expect(written).not.toContain('a/two')
    expect(await reposAt(p)).toEqual(['a/one', 'a/three'])
  })

  it('removing the first entry keeps the header right above it', async () => {
    const p = await placeWith(
      '# Repos set up with hydraloop init.\n' + entry('a/one') + entry('a/two'),
    )
    expect(await removeRepo('a/one', opts(p))).toBe(true)
    const written = await text(p.file)
    expectInOrder(written, ['# Repos set up with hydraloop init.', 'repo: a/two'])
    expect(await reposAt(p)).toEqual(['a/two'])
  })

  it('an indented end comment, then a column-0 comment about the next entry: both stay', async () => {
    const p = await placeWith(
      entry('a/one', '  # one: an end note\n\n# About two.\n') + entry('a/two'),
    )
    expect(await removeRepo('a/one', opts(p))).toBe(true)
    const written = await text(p.file)
    expectInOrder(written, ['# one: an end note', '# About two.', 'repo: a/two'])
    expect(await reposAt(p)).toEqual(['a/two'])
  })

  it('an indented end comment, then a column-0 end-of-file comment: both stay, at the end', async () => {
    const p = await placeWith(
      entry('a/one') + entry('a/two', '  # two: an end note\n\n# End of list.\n'),
    )
    expect(await removeRepo('a/two', opts(p))).toBe(true)
    const written = await text(p.file)
    expectInOrder(written, ['repo: a/one', '# two: an end note', '# End of list.'])
    expect(written).not.toContain('a/two')
    expect(await reposAt(p)).toEqual(['a/one'])
  })

  it('the last of several: its comments go to the end, before the end comment', async () => {
    const p = await placeWith(entry('a/one') + '# About two.\n' + entry('a/two') + '\n# End.\n')
    expect(await removeRepo('a/two', opts(p))).toBe(true)
    const written = await text(p.file)
    expectInOrder(written, ['repo: a/one', '# About two.', '# End.'])
    expect(await reposAt(p)).toEqual(['a/one'])
  })

  it('removing an entry that is not last keeps the end comment at the end', async () => {
    const p = await placeWith(entry('a/one') + entry('a/two') + '\n# End.\n')
    expect(await removeRepo('a/one', opts(p))).toBe(true)
    const written = await text(p.file)
    expectInOrder(written, ['repo: a/two', '# End.'])
    expect(await reposAt(p)).toEqual(['a/two'])
  })

  it('comments inside the removed entry go with it', async () => {
    const p = await placeWith(
      entry('a/one') +
        '- repo: a/two # inline about the repo\n' +
        '  path: /two # inline about the path\n' +
        '  # between the keys\n' +
        '  trigger: local\n' +
        '  added: 2026-12-01\n' +
        entry('a/three'),
    )
    expect(await removeRepo('a/two', opts(p))).toBe(true)
    const written = await text(p.file)
    expect(written).not.toContain('inline about the repo')
    expect(written).not.toContain('inline about the path')
    expect(written).not.toContain('between the keys')
    expect(await reposAt(p)).toEqual(['a/one', 'a/three'])
  })

  it('every comment line stays once, not twice', async () => {
    const p = await placeWith(
      '# Header.\n' +
        entry('a/one', '  # one: an end note\n\n# About two.\n') +
        entry('a/two') +
        '\n# End.\n',
    )
    expect(await removeRepo('a/one', opts(p))).toBe(true)
    const written = await text(p.file)
    for (const line of ['# Header.', '# one: an end note', '# About two.', '# End.']) {
      expect(count(written, line)).toBe(1)
    }
    expectInOrder(written, [
      '# Header.',
      '# one: an end note',
      '# About two.',
      'repo: a/two',
      '# End.',
    ])
  })

  it('a repo not listed returns false and leaves the file unchanged', async () => {
    const p = await placeWith('# Repos.\n' + entry('a/one') + '\n# End.\n')
    const before = await readFile(p.file)
    expect(await removeRepo('a/two', opts(p))).toBe(false)
    expect(await readFile(p.file)).toEqual(before)
  })

  it('an empty file or an empty list returns false and is unchanged', async () => {
    for (const empty of ['', '# Only a comment.\n', '[]\n', '~\n']) {
      const p = await placeWith(empty)
      const before = await readFile(p.file)
      expect(await removeRepo('a/one', opts(p))).toBe(false)
      expect(await readFile(p.file)).toEqual(before)
    }
  })

  it('no file returns false and makes nothing', async () => {
    const p = await freshPlace()
    expect(await removeRepo('a/one', opts(p))).toBe(false)
    expect(await exists(p.home)).toBe(false)
    await mkdir(p.home)
    expect(await removeRepo('a/one', opts(p))).toBe(false)
    expect(await exists(p.file)).toBe(false)
  })

  it('removing the only entry leaves the header above an empty list', async () => {
    const p = await placeWith('# Repos set up with hydraloop init.\n' + entry('a/one'))
    expect(await removeRepo('a/one', opts(p))).toBe(true)
    const written = await text(p.file)
    expectInOrder(written, ['# Repos set up with hydraloop init.', '[]'])
    expect(written).not.toContain('a/one')
    expect(parseYaml(written)).toEqual([])
    expect(await listRepos(opts(p))).toStrictEqual({ repos: [], warnings: [], path: p.file })
  })

  it('removing the only entry keeps a header with a blank line and the entry comments, above []', async () => {
    const p = await placeWith(
      '# Header.\n\n# About one.\n' + entry('a/one', '  # one: an end note\n'),
    )
    expect(await removeRepo('a/one', opts(p))).toBe(true)
    const written = await text(p.file)
    expectInOrder(written, ['# Header.', '# About one.', '# one: an end note', '[]'])
    expect((await listRepos(opts(p))).repos).toEqual([])
  })

  it('a removed repo can be added again', async () => {
    const p = await placeWith(entry('a/one') + entry('a/two'))
    expect(await removeRepo('A/ONE', opts(p))).toBe(true)
    await addRepo(fresh('a/one'), opts(p))
    expect(await reposAt(p)).toEqual(['a/two', 'a/one'])
  })

  it('a bad repo throws the remove line, with or without a file', async () => {
    for (const repo of ['son', '', '  ', ' a/one ', '../app', 'a/one\nb', '\u212Aate/app']) {
      const none = await freshPlace()
      const error = await rejection(removeRepo(repo, opts(none)))
      expect(error.lines).toEqual([`${LABEL} (remove): repo must be owner/name`])
      expect(await exists(none.home)).toBe(false)

      const p = await placeWith(entry('a/one'))
      const before = await readFile(p.file)
      const again = await rejection(removeRepo(repo, opts(p)))
      expect(again.lines).toEqual([`${LABEL} (remove): repo must be owner/name`])
      expect(await readFile(p.file)).toEqual(before)
    }
  })

  it('the Kelvin sign does not remove a k repo', async () => {
    const p = await placeWith(entry('kate/app'))
    await rejection(removeRepo('\u212Aate/app', opts(p)))
    expect(await reposAt(p)).toEqual(['kate/app'])
  })

  it('a bad file throws its own lines and is unchanged', async () => {
    const p = await placeWith(entry('a/one') + entry('A/One'))
    const before = await readFile(p.file)
    const error = await rejection(removeRepo('a/one', opts(p)))
    expect(error.lines).toEqual([`${LABEL}: [1].repo is the same repo as [0].repo`])
    expect(await readFile(p.file)).toEqual(before)
  })
})

describe('item 11: how a write lands', () => {
  it.skipIf(process.platform === 'win32')('an add and a remove keep the file mode', async () => {
    const p = await placeWith(entry('a/one'))
    await chmod(p.file, 0o600)
    await addRepo(fresh('a/two'), opts(p))
    expect((await stat(p.file)).mode & 0o777).toBe(0o600)
    expect(await removeRepo('a/one', opts(p))).toBe(true)
    expect((await stat(p.file)).mode & 0o777).toBe(0o600)

    await chmod(p.file, 0o640)
    await addRepo(fresh('a/three'), opts(p))
    expect((await stat(p.file)).mode & 0o777).toBe(0o640)
    expect(await reposAt(p)).toEqual(['a/two', 'a/three'])
  })

  it('a symlinked repos.yaml stays a symlink, and the target changes', async () => {
    const p = await freshPlace()
    const target = join(p.root, 'dotfiles', 'repos.yaml')
    await mkdir(join(p.root, 'dotfiles'))
    await writeFile(target, '# Kept in dotfiles.\n' + entry('a/one'), 'utf8')
    await mkdir(p.home)
    await symlink(target, p.file, 'file')

    await addRepo(fresh('a/two'), opts(p))
    expect((await lstat(p.file)).isSymbolicLink()).toBe(true)
    expectInOrder(await text(target), ['# Kept in dotfiles.', 'repo: a/one', 'repo: a/two'])

    expect(await removeRepo('a/one', opts(p))).toBe(true)
    expect((await lstat(p.file)).isSymbolicLink()).toBe(true)
    const after = await text(target)
    expect(after).not.toContain('a/one')
    expectInOrder(after, ['# Kept in dotfiles.', 'repo: a/two'])
    expect(await reposAt(p)).toEqual(['a/two'])
  })

  it('a folder named repos.yaml: each call throws cannot read it (EISDIR)', async () => {
    const p = await freshPlace()
    await mkdir(p.file, { recursive: true })
    const line = `${LABEL}: cannot read it (EISDIR)`
    expect((await rejection(listRepos(opts(p)))).lines).toEqual([line])
    expect((await rejection(addRepo(fresh('a/one'), opts(p)))).lines).toEqual([line])
    expect((await rejection(removeRepo('a/one', opts(p)))).lines).toEqual([line])
    expect((await stat(p.file)).isDirectory()).toBe(true)
  })

  it('a home folder that is a file: cannot read it (ENOTDIR), not an empty list', async () => {
    const p = await freshPlace()
    await writeFile(p.home, 'not a folder\n', 'utf8')
    const line = `${LABEL}: cannot read it (ENOTDIR)`
    expect((await rejection(listRepos(opts(p)))).lines).toEqual([line])
    expect((await rejection(removeRepo('a/one', opts(p)))).lines).toEqual([line])
    expect(await text(p.home)).toBe('not a folder\n')
  })
})

// RepoEntry is the type addRepo returns.
const typed: (entry: NewRepoEntry, options?: ReposOptions) => Promise<RepoEntry> = addRepo
void typed
