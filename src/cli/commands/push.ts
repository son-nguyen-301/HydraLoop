// The push command: hydraloop push pushes one task branch to origin with -u, and refuses before
// git runs when the push would break a never-rule. Agents with no hooks use it as their one push.
//
// Before git push it scans the lines the branch adds over origin/<base> and refuses when one
// holds what looks like a real token (HL-216).
//
// It guards against mistakes; it is not a sandbox. It does not see where origin points, the
// default branch on GitHub when base is not set, or git config that changes a push. The scan
// does not see lines already on origin/<base>, binary files, a token added and removed again on
// the branch, commit messages, or a stale origin/<base>.
// It compares trees, not the merge base, so a token line that main deleted after the branch was
// cut is refused until the branch is rebased. The rules are in .hydraloop/specs/HL-215/spec.md and
// .hydraloop/specs/HL-216/spec.md.
import { execFile } from 'node:child_process'
import { loadConfig, type LoadConfigOptions } from '../../core/config/index.js'
import type { RepoConfig } from '../../core/config/schema.js'
import { HydraError } from '../../core/errors.js'
import { checkCommand, type CheckContext } from '../../core/never/check.js'
import { addedLines, diffHeaderLines, scanSecrets } from '../../core/never/secrets.js'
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

/** The empty tree, by object format: what a branch with no origin/<base> is compared with. */
const EMPTY_TREE_SHA1 = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'
const EMPTY_TREE_SHA256 = '6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321'

/** A header line with each of git's C escapes (`\303`, `\t`, `\"`) made a space, so a quoted name
 * scans like the name itself: an escape never sits right before a token. */
function unescape(text: string): string {
  return text.replace(/\\(?:[0-7]{1,3}|.)/g, ' ')
}

/** Refuses when the lines the branch adds over origin/<base> hold what looks like a real token. */
async function scanBranch(git: GitRun, dir: string, branch: string, base: string): Promise<void> {
  const ref = `refs/heads/${branch}`
  const local = await git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], dir)
  if (local.code !== 0) {
    // No local branch: git push fails on the full refspec, so there is nothing to scan.
    return
  }
  const remote = `refs/remotes/${REMOTE}/${base}`
  let from = remote
  const found = await git(['rev-parse', '--verify', '--quiet', `${remote}^{commit}`], dir)
  if (found.code !== 0) {
    const format = await git(['rev-parse', '--show-object-format'], dir)
    from =
      format.code === 0 && format.stdout.trim() === 'sha256' ? EMPTY_TREE_SHA256 : EMPTY_TREE_SHA1
  }
  const diff = await git(
    [
      '-c',
      'core.quotePath=true',
      'diff',
      '--no-color',
      '--no-ext-diff',
      '--no-textconv',
      '--no-relative',
      '-M',
      '-U0',
      '--src-prefix=a/',
      '--dst-prefix=b/',
      from,
      ref,
      '--',
    ],
    dir,
  )
  if (diff.code !== 0) {
    throw refuse(`cannot read the diff of ${branch} for the token scan.`)
  }
  // File names first: a name that looks like a token refuses, and is never printed.
  const headers = diffHeaderLines(diff.stdout)
  const named = scanSecrets([
    { path: '', lines: headers.map((text, index) => ({ line: index + 1, text: unescape(text) })) },
  ])[0]
  if (named !== undefined) {
    throw new HydraError(
      'USAGE',
      `push refused (real-token): a file name in the diff holds what looks like a real token (${named.kind}).`,
    )
  }
  const findings = scanSecrets(addedLines(diff.stdout))
  const first = findings[0]
  if (first === undefined) {
    return
  }
  const more = findings.length > 1 ? ` ${findings.length - 1} more found.` : ''
  throw new HydraError(
    'USAGE',
    `push refused (real-token): ${first.path} line ${first.line} holds what looks like a real token (${first.kind}).${more}`,
  )
}

/** The default runner: git with no shell, no prompt for a password, and no replace refs. */
const realGit: GitRun = (args, cwd) =>
  new Promise((resolve, reject) => {
    execFile(
      'git',
      [...args],
      {
        cwd,
        // No replace refs: the scan must read the objects git push sends.
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_NO_REPLACE_OBJECTS: '1' },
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

      await scanBranch(git, dir, branch, base ?? 'main')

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
