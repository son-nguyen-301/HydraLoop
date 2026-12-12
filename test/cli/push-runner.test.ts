// Tests for the default git runner of hydraloop push when git cannot start or does not finish.
// Added in review round 2 of HL-215. Each test puts a stub folder first on PATH, so no real git
// and no network are used, and passes --branch, so the only git call is the push.
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { defaultRegistry } from '../../src/cli/commands.js'
import { runCli } from '../../src/cli/run.js'

const folders: string[] = []
const savedPath = process.env.PATH

afterEach(async () => {
  if (savedPath === undefined) {
    delete process.env.PATH
  } else {
    process.env.PATH = savedPath
  }
  await Promise.all(folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'hl215-runner-'))
  folders.push(dir)
  return dir
}

async function runPush(): Promise<{ code: number; out: string; err: string }> {
  const repo = await tempDir()
  await writeFile(join(repo, 'hydraloop.yaml'), 'repo: acme/widgets\nowner: acme\nid: HL\n')
  let out = ''
  let err = ''
  const code = await runCli(['push', '--branch', 'hl/1-a'], {
    registry: defaultRegistry({ cwd: () => repo, env: { CLAUDE_CODE_REMOTE: 'true' } }),
    version: '1',
    io: {
      stdout: (text) => {
        out += text
      },
      stderr: (text) => {
        err += text
      },
    },
  })
  return { code, out, err }
}

describe('the default runner when git does not run', () => {
  it('no git on PATH gives exit 22 and one line with the error code', async () => {
    process.env.PATH = await tempDir()
    const ran = await runPush()
    expect(ran.code).toBe(22)
    expect(ran.out).toBe('')
    expect(ran.err).toBe('hydraloop: INTERNAL: git failed to run: ENOENT\n')
  })

  it('a git killed by a signal gives exit 22, the signal, and none of its stderr', async () => {
    const bin = await tempDir()
    await writeFile(
      join(bin, 'git'),
      '#!/bin/sh\necho "fatal: unable to access https://x-access-token:SECRET123@github.com/a/b.git/" >&2\nkill -9 $$\n',
    )
    await chmod(join(bin, 'git'), 0o755)
    process.env.PATH = `${bin}:/bin:/usr/bin`
    const ran = await runPush()
    expect(ran.code).toBe(22)
    expect(ran.out).toBe('')
    expect(ran.err).toBe('hydraloop: INTERNAL: git failed to run: killed by SIGKILL\n')
    expect(ran.err).not.toContain('SECRET123')
  })
})
