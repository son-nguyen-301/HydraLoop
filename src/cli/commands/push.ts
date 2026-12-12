// The push command: hydraloop push pushes one task branch to origin with -u, and refuses before
// git runs when the push would break a never-rule. Agents with no hooks use it as their one push.
//
// It guards against mistakes; it is not a sandbox. It does not see where origin points, the
// default branch on GitHub when base is not set, git config that changes a push, or a token in
// the diff (HL-216). The rules are in .hydraloop/specs/HL-215/spec.md.
import { execFile } from 'node:child_process'
import { loadConfig, type LoadConfigOptions } from '../../core/config/index.js'
import type { RepoConfig } from '../../core/config/schema.js'
import { HydraError } from '../../core/errors.js'
import { checkCommand, type CheckContext } from '../../core/never/check.js'
import type { Command } from '../registry.js'
import type { ConfigDeps } from './config.js'

/** What one git call gave. */
export interface GitResult {
  code: number
  stdout: string
  stderr: string
}

/** Runs git with these args in cwd, with no shell. Resolves for any exit code; rejects only when git cannot start or does not finish. */
export type GitRun = (args: readonly string[], cwd: string) => Promise<GitResult>

/** What the push command reads. Each one defaults to the real process. */
export interface PushDeps extends ConfigDeps {
  /** Default: git through execFile. */
  git?: GitRun
  /** Default: a setTimeout promise. */
  sleep?: (ms: number) => Promise<void>
}

/** The waits before tries 2, 3, 4 and 5, in ms (D-053). */
const RETRY_WAITS_MS: readonly number[] = [2000, 4000, 8000, 16000]

/** Phrases git and curl write on a network error. Matched in lower case. */
const NETWORK_PHRASES: readonly string[] = [
  'could not resolve host',
  'failed to connect',
  'connection timed out',
  'operation timed out',
  'connection reset',
  'connection refused',
  'the remote end hung up unexpectedly',
  'rpc failed',
  'early eof',
  'unexpected disconnect',
  'gnutls_handshake',
  'ssl_error_syscall',
  'the requested url returned error: 502',
  'the requested url returned error: 503',
  'the requested url returned error: 504',
]

const PLAIN_PART = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

const REMOTE = 'origin'

/** The default runner: git with no shell, and no prompt for a password. */
const realGit: GitRun = (args, cwd) =>
  new Promise((resolve, reject) => {
    execFile(
      'git',
      [...args],
      {
        cwd,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
        encoding: 'utf8',
        maxBuffer: 10 * 1024 * 1024,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        if (error === null) {
          resolve({ code: 0, stdout, stderr })
          return
        }
        if (typeof error.code === 'number') {
          resolve({ code: error.code, stdout, stderr })
          return
        }
        // error.message holds git's stderr, which may hold a credential, so the reason is only
        // the signal or the error code.
        const reason =
          typeof error.signal === 'string'
            ? `killed by ${error.signal}`
            : typeof error.code === 'string'
              ? error.code
              : 'unknown error'
        reject(new Error(`git failed to run: ${reason}`))
      },
    )
  })

const realSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

/** True when git's stderr says the network failed. */
function isNetworkError(stderr: string): boolean {
  const text = stderr.toLowerCase()
  return NETWORK_PHRASES.some((phrase) => text.includes(phrase))
}

/** The last stderr line that is not blank, with URL credentials masked; `no output` when none. */
function lastLine(stderr: string): string {
  const lines = stderr
    .split(/\r?\n|\r/)
    .map((line) => line.trim())
    .filter((line) => line !== '')
  const last = lines[lines.length - 1]
  return last === undefined ? 'no output' : last.replace(/:\/\/[^/\s]*@/g, '://***@')
}

/** True when the name after the prefix is one plain part git takes as a branch name. */
function isPlainPart(part: string): boolean {
  return (
    PLAIN_PART.test(part) && !part.includes('..') && !part.endsWith('.') && !part.endsWith('.lock')
  )
}

function refuse(reason: string): HydraError {
  return new HydraError('USAGE', `push refused: ${reason}`)
}

/** The base branch from config, when it names one. `default-branch` means GitHub's, which is not read. */
function baseBranch(config: RepoConfig): string | undefined {
  const base = config.base
  return typeof base === 'string' && base !== 'default-branch' ? base : undefined
}

async function load(deps: PushDeps, dir: string): Promise<RepoConfig> {
  // The log lines are dropped; config check shows them.
  const options: LoadConfigOptions = { env: deps.env ?? process.env, log: () => {} }
  if (deps.home !== undefined) {
    options.home = deps.home
  }
  if (deps.userHome !== undefined) {
    options.userHome = deps.userHome
  }
  return (await loadConfig(dir, options)).config
}

/** The push command. */
export function pushCommand(deps: PushDeps = {}): Command {
  return {
    name: 'push',
    summary: 'push the task branch to origin',
    options: [
      { flags: '--branch <name>', description: 'the branch to push (default: the current branch)' },
    ],
    handler: async (ctx) => {
      const git = deps.git ?? realGit
      const sleep = deps.sleep ?? realSleep
      const dir = deps.cwd ? deps.cwd() : process.cwd()
      const config = await load(deps, dir)

      const prefix = config.branch ?? config.id.toLowerCase()
      const base = baseBranch(config)
      const protectedBranches = new Set(['main'])
      if (base !== undefined) {
        protectedBranches.add(base)
      }

      let branch: string
      let current: string | undefined
      const given = ctx.options.branch
      if (typeof given === 'string') {
        branch = given
      } else {
        const head = await git(['symbolic-ref', '--quiet', '--short', 'HEAD'], dir)
        if (head.code !== 0) {
          throw refuse('no branch is checked out; pass --branch.')
        }
        branch = head.stdout.trim()
        current = branch
      }

      if (protectedBranches.has(branch)) {
        throw refuse('the branch is main or the default branch.')
      }
      if (!branch.startsWith(`${prefix}/`)) {
        throw refuse(`the branch does not start with ${prefix}/.`)
      }
      if (!isPlainPart(branch.slice(prefix.length + 1))) {
        throw refuse(
          `the branch name after ${prefix}/ must be one part of letters, digits, dots, dashes and underscores.`,
        )
      }

      const ref = `refs/heads/${branch}`
      // The full refspec pushes only the local branch, never a tag of the same name.
      const args = ['push', '-u', REMOTE, `${ref}:${ref}`]
      const checkCtx: { -readonly [K in keyof CheckContext]: CheckContext[K] } = {
        repo: config.repo,
      }
      if (base !== undefined) {
        checkCtx.defaultBranch = base
      }
      if (current !== undefined) {
        checkCtx.currentBranch = current
      }
      const checked = checkCommand(`git ${args.join(' ')}`, checkCtx)
      if (!checked.ok) {
        throw new HydraError('USAGE', `push refused (${checked.rule}): ${checked.reason}`)
      }

      let tries = 0
      for (;;) {
        tries += 1
        const pushed = await git(args, dir)
        if (pushed.code === 0) {
          break
        }
        const wait = RETRY_WAITS_MS[tries - 1]
        if (wait === undefined || !isNetworkError(pushed.stderr)) {
          const word = tries === 1 ? 'try' : 'tries'
          throw new HydraError(
            'GITHUB_ERROR',
            `git push failed after ${tries} ${word} (exit ${pushed.code}): ${lastLine(pushed.stderr)}`,
          )
        }
        await sleep(wait)
      }

      return {
        ok: true,
        text: `pushed ${branch} to ${REMOTE}`,
        data: { branch, remote: REMOTE, args, tries },
      }
    },
  }
}
