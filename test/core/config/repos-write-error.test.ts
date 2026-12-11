// HL-208: cases the builder added after the test spec review (round 1) and
// the code review (round 1). A write that fails gives one "cannot write it"
// line (design.md, "Errors"): a dangling symlink reads as no file, then the
// write fails with ENOENT, even as root. A text the yaml library cannot build
// gives a ConfigError too. A CRLF file stays CRLF. An add after an end comment
// that yaml folds into the last entry loses no comment line.
//
// No test reads the real home folder. Each call passes `home` and `userHome`
// inside a fresh temp folder that is removed after the test.
import { mkdir, mkdtemp, readFile, readlink, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ConfigError } from '../../../src/core/index.js'
import { addRepo, listRepos, removeRepo } from '../../../src/core/config/repos.js'

const folders: string[] = []

afterEach(async () => {
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

const now = (): Date => new Date('2026-12-11T10:00:00Z')

/** A fresh home with repos.yaml holding `text`. */
async function withFile(text: string): Promise<{ file: string; home: string; user: string }> {
  const root = await mkdtemp(join(tmpdir(), 'hl-208-'))
  folders.push(root)
  const user = join(root, 'user')
  const home = join(user, '.hydraloop')
  await mkdir(home, { recursive: true })
  const file = join(home, 'repos.yaml')
  await writeFile(file, text, 'utf8')
  return { file, home, user }
}

const ENTRY = (name: string): string =>
  `- repo: a/${name}\n  path: /code/${name}\n  trigger: local\n  added: 2026-12-11\n`

describe('a text the yaml library cannot build', () => {
  it('throws a ConfigError and leaves the file as it was', async () => {
    const text =
      '- &x\n  repo: a/one\n  path: /code/one\n  trigger: local\n  added: 2026-12-11\n' +
      '- repo: a/two\n  path: /code/two\n  trigger: local\n  added: 2026-12-11\n  note: *x\n'
    const { file, home, user } = await withFile(text)
    const err: unknown = await removeRepo('a/one', { home, userHome: user }).catch(
      (caught: unknown) => caught,
    )
    expect(err).toBeInstanceOf(ConfigError)
    expect((err as ConfigError).code).toBe('CONFIG_INVALID')
    const lines = (err as ConfigError).lines
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/^~\/\.hydraloop\/repos\.yaml: \S/)
    expect(lines[0]).not.toContain('\n')
    expect(await readFile(file, 'utf8')).toBe(text)
  })
})

describe('line endings', () => {
  it('keeps a CRLF file CRLF on an add and a remove', async () => {
    const text = ('# my repos\n' + ENTRY('one')).replace(/\n/g, '\r\n')
    const { file, home, user } = await withFile(text)
    const options = { home, userHome: user, now }
    await addRepo({ repo: 'a/two', path: '/code/two', trigger: 'local' }, options)
    let written = await readFile(file, 'utf8')
    expect(written).toContain('\r\n')
    expect(written.replace(/\r\n/g, '')).not.toContain('\n')
    expect(written).toBe(('# my repos\n' + ENTRY('one') + ENTRY('two')).replace(/\n/g, '\r\n'))
    await removeRepo('a/one', options)
    written = await readFile(file, 'utf8')
    expect(written).toBe(('# my repos\n' + ENTRY('two')).replace(/\n/g, '\r\n'))
    const list = await listRepos(options)
    expect(list.repos.map((entry) => entry.repo)).toEqual(['a/two'])
  })

  it('keeps an LF file LF', async () => {
    const { file, home, user } = await withFile(ENTRY('one'))
    await addRepo(
      { repo: 'a/two', path: '/code/two', trigger: 'local' },
      { home, userHome: user, now },
    )
    expect(await readFile(file, 'utf8')).not.toContain('\r')
  })
})

describe('an add after an end comment folded into the last entry', () => {
  it('keeps every comment line, in order, and the entries read back', async () => {
    const text = ENTRY('one') + '  # note one\n\n# end of file\n'
    const { file, home, user } = await withFile(text)
    const options = { home, userHome: user, now }
    await addRepo({ repo: 'a/two', path: '/code/two', trigger: 'local' }, options)
    const written = await readFile(file, 'utf8')
    const note = written.indexOf('# note one')
    const end = written.indexOf('# end of file')
    expect(note).toBeGreaterThan(written.indexOf('repo: a/one'))
    expect(end).toBeGreaterThan(note)
    expect(written.indexOf('repo: a/two')).toBeGreaterThan(-1)
    const list = await listRepos(options)
    expect(list.repos.map((entry) => entry.repo)).toEqual(['a/one', 'a/two'])
  })
})

describe('addRepo when the write fails', () => {
  it.skipIf(process.platform === 'win32')(
    'throws "cannot write it (ENOENT)" for a symlink to a folder that does not exist',
    async () => {
      const root = await mkdtemp(join(tmpdir(), 'hl-208-'))
      folders.push(root)
      const user = join(root, 'user')
      const home = join(user, '.hydraloop')
      await mkdir(home, { recursive: true })
      const file = join(home, 'repos.yaml')
      const target = join(root, 'missing', 'repos.yaml')
      await symlink(target, file)
      const options = { home, userHome: user, now: () => new Date('2026-12-11T10:00:00Z') }

      // The read sees no file.
      await expect(listRepos(options)).resolves.toEqual({ repos: [], warnings: [], path: file })

      const err: unknown = await addRepo(
        { repo: 'son/one', path: '/code/one', trigger: 'local' },
        options,
      ).catch((caught: unknown) => caught)
      expect(err).toBeInstanceOf(ConfigError)
      expect((err as ConfigError).code).toBe('CONFIG_INVALID')
      expect((err as ConfigError).lines).toEqual([
        '~/.hydraloop/repos.yaml: cannot write it (ENOENT)',
      ])
      // The symlink is left as it was.
      expect(await readlink(file)).toBe(target)
    },
  )
})
