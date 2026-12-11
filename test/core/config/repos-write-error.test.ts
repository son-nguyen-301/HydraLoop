// HL-208: a write that fails gives one "cannot write it" line (design.md,
// "Errors"). Added by the builder after the test spec review: a dangling
// symlink reads as no file, then the write fails with ENOENT, even as root.
//
// No test reads the real home folder. Each call passes `home` and `userHome`
// inside a fresh temp folder that is removed after the test.
import { mkdir, mkdtemp, readlink, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ConfigError } from '../../../src/core/index.js'
import { addRepo, listRepos } from '../../../src/core/config/repos.js'

const folders: string[] = []

afterEach(async () => {
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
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
